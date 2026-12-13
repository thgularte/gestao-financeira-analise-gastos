-- Add financial_change_log entry for create_expense_with_reserve_use
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.create_expense_with_reserve_use(p_transaction_date date, p_description text, p_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_payment_method payment_method, p_source_account_id uuid, p_notes text, p_reserve_id uuid, p_reserve_use_cents bigint)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_user_id uuid := app.current_user_id();
  v_reserve_id uuid;
  v_reserve_balance_cents bigint;
  v_transaction public.transactions;
  v_movement_id uuid;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'É necessário estar autenticado.';
  end if;
  if p_reserve_id is null or p_reserve_use_cents is null or p_reserve_use_cents <= 0 then
    raise exception using errcode = '22023', message = 'Informe uma reserva e um valor positivo para utilizar.';
  end if;
  if p_amount_cents <= 0 or p_reserve_use_cents > p_amount_cents then
    raise exception using errcode = '22023', message = 'O valor utilizado deve ser positivo e não pode exceder a despesa.';
  end if;

  select r.id into v_reserve_id
  from public.reserves r
  where r.id = p_reserve_id and r.user_id = v_user_id and r.is_active
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Reserva ativa não encontrada para este usuário.';
  end if;

  select coalesce(sum(case when m.movement_type = 'ADD' then m.amount_cents else -m.amount_cents end), 0)::bigint
    into v_reserve_balance_cents
  from public.reserve_movements m
  where m.user_id = v_user_id and m.reserve_id = v_reserve_id;
  if p_reserve_use_cents > v_reserve_balance_cents then
    raise exception using errcode = 'P0001', message = 'O valor utilizado excede o saldo atual da reserva.';
  end if;

  insert into public.transactions (
    user_id, transaction_type, transaction_date, description, amount_cents,
    category_id, is_essential, payment_method, source_account_id, notes
  ) values (
    v_user_id, 'EXPENSE', p_transaction_date, btrim(p_description), p_amount_cents,
    p_category_id, p_is_essential, p_payment_method, p_source_account_id, nullif(btrim(p_notes), '')
  ) returning * into v_transaction;

  insert into public.reserve_movements (
    user_id, reserve_id, movement_type, amount_cents, movement_date, related_transaction_id
  ) values (
    v_user_id, v_reserve_id, 'USE', p_reserve_use_cents, p_transaction_date, v_transaction.id
  ) returning id into v_movement_id;

  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'EXPENSE', v_transaction.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object(
      'transaction', to_jsonb(v_transaction),
      'reserve_movement_id', v_movement_id,
      'reserve_id', v_reserve_id,
      'reserve_use_cents', p_reserve_use_cents
    ),
    null
  );

  return v_transaction;
end;
$function$;

COMMIT;