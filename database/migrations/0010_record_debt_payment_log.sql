-- Add financial_change_log entry for record_debt_payment
-- Creates DEBT_PAYMENT + DEBT_PAYMENT transaction
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.record_debt_payment(p_debt_id uuid, p_amount_cents bigint, p_payment_date date, p_source_account_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := app.current_user_id(); v_debt public.debts%rowtype; v_paid bigint; v_remaining bigint;
  v_account_type public.account_type; v_transaction_id uuid; v_payment_id uuid;
  v_transaction public.transactions;
  v_payment public.debt_payments;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticação obrigatória.'; end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991 then raise exception using errcode = '23514', message = 'O valor do pagamento deve ser positivo e seguro em centavos.'; end if;
  if p_payment_date is null then raise exception using errcode = '23514', message = 'Informe a data do pagamento.'; end if;
  select d.* into v_debt from public.debts d where d.user_id = v_user_id and d.id = p_debt_id for update;
  if not found then raise exception using errcode = '23503', message = 'Dívida não encontrada para este usuário.'; end if;
  select a.account_type into v_account_type from public.accounts a where a.user_id = v_user_id and a.id = p_source_account_id and a.is_active and a.archived_at is null and a.account_type in ('CHECKING', 'DIGITAL', 'CASH') for share;
  if v_account_type is null then raise exception using errcode = '23514', message = 'Selecione uma conta líquida ativa do usuário.'; end if;
  select coalesce(sum(p.amount_cents), 0)::bigint into v_paid from public.debt_payments p where p.user_id = v_user_id and p.debt_id = v_debt.id and p.cancelled_at is null;
  v_remaining := v_debt.original_amount_cents - v_paid;
  if p_amount_cents > v_remaining then raise exception using errcode = '23514', message = 'O pagamento não pode ultrapassar o saldo restante.'; end if;
  perform pg_catalog.set_config('app.debt_rpc', 'on', true);
  insert into public.transactions(user_id, transaction_type, transaction_date, description, amount_cents, source_account_id)
    values (v_user_id, 'DEBT_PAYMENT', p_payment_date, 'Pagamento de dívida: ' || v_debt.creditor_name, p_amount_cents, p_source_account_id) returning * into v_transaction;
  insert into public.debt_payments(user_id, debt_id, transaction_id, payment_date, amount_cents)
    values (v_user_id, v_debt.id, v_transaction.id, p_payment_date, p_amount_cents) returning * into v_payment;
  update public.debts d set status = case when v_paid + p_amount_cents = d.original_amount_cents then 'PAID'::public.debt_status else 'PARTIALLY_PAID'::public.debt_status end where d.user_id = v_user_id and d.id = v_debt.id;

  -- Log DEBT_PAYMENT creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'DEBT_PAYMENT', v_payment.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('payment', to_jsonb(v_payment), 'transaction', to_jsonb(v_transaction), 'debt_id', v_debt.id),
    null
  );

  return v_payment.id;
end;
$function$;

COMMIT;