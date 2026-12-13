-- Add financial_change_log entry for confirm_recurring_income_occurrence
-- Creates RECURRING_INCOME_RECEIPT (INCOME transaction) + updates occurrence
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.confirm_recurring_income_occurrence(p_occurrence_id uuid, p_amount_cents bigint, p_received_date date, p_destination_account_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := app.current_user_id();
  v_occurrence public.recurring_income_occurrences%rowtype;
  v_income public.recurring_incomes%rowtype;
  v_transaction_id uuid;
  v_transaction public.transactions;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991 then
    raise exception using errcode = '22023', message = 'O valor recebido deve ser positivo e seguro em centavos.';
  end if;
  if p_received_date is null then
    raise exception using errcode = '22023', message = 'Informe a data do recebimento.';
  end if;

  select o.* into v_occurrence
  from public.recurring_income_occurrences o
  where o.id = p_occurrence_id and o.user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Previsão não encontrada para este usuário.';
  end if;
  if v_occurrence.status <> 'EXPECTED'
     or v_occurrence.received_transaction_id is not null
     or v_occurrence.received_at is not null then
    raise exception using errcode = 'P0001', message = 'Esta previsão já foi recebida ou não pode ser confirmada.';
  end if;

  select i.* into v_income
  from public.recurring_incomes i
  where i.id = v_occurrence.recurring_income_id and i.user_id = v_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'Configuração da previsão não encontrada para este usuário.';
  end if;

  perform 1
  from public.accounts a
  where a.id = p_destination_account_id
    and a.user_id = v_user_id
    and a.is_active
    and a.archived_at is null
  for share;
  if not found then
    raise exception using errcode = 'P0001', message = 'A conta de destino não pertence ao usuário ou não está ativa.';
  end if;

  insert into public.transactions (
    user_id, transaction_type, transaction_date, description, amount_cents,
    destination_account_id, income_source_id
  ) values (
    v_user_id, 'INCOME', p_received_date, v_income.name, p_amount_cents,
    p_destination_account_id, v_occurrence.income_source_id
  ) returning * into v_transaction;

  update public.recurring_income_occurrences o
  set status = 'RECEIVED',
      received_transaction_id = v_transaction.id,
      received_at = p_received_date
  where o.id = v_occurrence.id
    and o.user_id = v_user_id
    and o.status = 'EXPECTED'
    and o.received_transaction_id is null;

  if not found then
    raise exception using errcode = 'P0001', message = 'A previsão deixou de estar disponível para confirmação.';
  end if;

  -- Log RECURRING_INCOME_RECEIPT creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'RECURRING_INCOME_RECEIPT', v_transaction.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object(
      'transaction', to_jsonb(v_transaction),
      'occurrence_id', v_occurrence.id,
      'recurring_income_id', v_income.id,
      'amount_cents', p_amount_cents,
      'received_date', p_received_date
    ),
    null
  );

  return v_transaction.id;
end;
$function$;

COMMIT;