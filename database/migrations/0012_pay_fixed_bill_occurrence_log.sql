-- Add financial_change_log entry for pay_fixed_bill_occurrence
-- Creates FIXED_BILL_PAYMENT (EXPENSE transaction) + updates occurrence
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.pay_fixed_bill_occurrence(p_occurrence_id uuid, p_amount_cents bigint, p_payment_date date, p_source_account_id uuid, p_payment_method payment_method, p_is_essential boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid := app.current_user_id();
  v_occurrence public.fixed_bill_occurrences%rowtype;
  v_bill public.fixed_bills%rowtype;
  v_transaction_id uuid;
  v_transaction public.transactions;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991 then
    raise exception using errcode = '22023', message = 'Payment amount must be a positive safe integer in cents.';
  end if;
  if p_payment_date is null or p_source_account_id is null or p_payment_method is null or p_is_essential is null then
    raise exception using errcode = '22023', message = 'Payment date, account, method, and essentiality are required.';
  end if;
  if p_payment_method not in ('PIX', 'DEBIT', 'BOLETO', 'CASH', 'OTHER') then
    raise exception using errcode = '22023', message = 'Credit card payment must use the card purchase flow.';
  end if;

  select * into v_occurrence
  from public.fixed_bill_occurrences o
  where o.id = p_occurrence_id and o.user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Occurrence not found.';
  end if;
  if v_occurrence.status <> 'PENDING' then
    raise exception using errcode = '23514', message = 'Only pending occurrences can be paid.';
  end if;

  select * into v_bill
  from public.fixed_bills b
  where b.id = v_occurrence.fixed_bill_id and b.user_id = v_user_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'Recurring bill not found.';
  end if;

  perform 1 from public.accounts a
  where a.id = p_source_account_id and a.user_id = v_user_id and a.is_active;
  if not found then
    raise exception using errcode = '23503', message = 'An active account belonging to the current user is required.';
  end if;

  insert into public.transactions (
    user_id, transaction_type, transaction_date, description, amount_cents,
    category_id, is_essential, payment_method, source_account_id
  ) values (
    v_user_id, 'EXPENSE', p_payment_date, v_bill.name, p_amount_cents,
    v_bill.category_id, p_is_essential, p_payment_method, p_source_account_id
  ) returning * into v_transaction;

  update public.fixed_bill_occurrences
  set actual_amount_cents = p_amount_cents,
      payment_transaction_id = v_transaction.id,
      paid_at = p_payment_date,
      status = 'PAID'
  where id = v_occurrence.id and user_id = v_user_id;

  -- Log FIXED_BILL_PAYMENT creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'FIXED_BILL_PAYMENT', v_transaction.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object(
      'transaction', to_jsonb(v_transaction),
      'occurrence_id', v_occurrence.id,
      'fixed_bill_id', v_bill.id,
      'amount_cents', p_amount_cents,
      'payment_date', p_payment_date,
      'payment_method', p_payment_method,
      'is_essential', p_is_essential
    ),
    null
  );

  return v_transaction.id;
end;
$function$;

COMMIT;