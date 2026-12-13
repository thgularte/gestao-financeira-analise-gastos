-- Add financial_change_log entry for delete_account_if_unused
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.delete_account_if_unused(p_account_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := app.current_user_id();
  v_account public.accounts%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;

  select * into v_account from public.accounts
  where id = p_account_id and user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Conta não encontrada.';
  end if;
  if v_account.initial_balance_cents <> 0 then
    raise exception using errcode = 'P0001', message = 'A conta possui saldo inicial. Ela não pode ser excluída.';
  end if;
  if exists (
    select 1 from public.transactions t
    where t.user_id = v_user_id
      and (t.source_account_id = p_account_id or t.destination_account_id = p_account_id)
  ) then
    raise exception using errcode = 'P0001', message = 'A conta possui movimentações e não pode ser excluída. Arquive-a quando houver uma regra segura para o saldo.';
  end if;
  if exists (select 1 from public.investments i where i.user_id = v_user_id and i.account_id = p_account_id)
     or exists (select 1 from public.recurring_incomes r where r.user_id = v_user_id and r.destination_account_id = p_account_id) then
    raise exception using errcode = 'P0001', message = 'A conta está vinculada a um cadastro financeiro e não pode ser excluída.';
  end if;

  -- Log ACCOUNT deletion before removing
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'ACCOUNT', p_account_id, 'DELETE',
    to_jsonb(v_account),
    '{}'::jsonb,
    null
  );

  delete from public.accounts where id = p_account_id and user_id = v_user_id;
end;
$function$;

COMMIT;