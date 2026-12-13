-- Add financial_change_log entry for record_loan_repayment
-- Creates LOAN_REPAYMENT + LOAN_REPAYMENT transaction
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.record_loan_repayment(p_loan_receivable_id uuid, p_amount_cents bigint, p_payment_date date, p_destination_account_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := app.current_user_id(); v_loan public.loan_receivables%rowtype; v_paid bigint; v_remaining bigint;
  v_account_type public.account_type; v_transaction_id uuid;
  v_transaction public.transactions;
  v_repayment public.loan_repayments;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticação obrigatória.'; end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991 then raise exception using errcode = '23514', message = 'O valor recebido deve ser positivo e seguro em centavos.'; end if;
  if p_payment_date is null then raise exception using errcode = '23514', message = 'Informe a data da devolução.'; end if;
  select l.* into v_loan from public.loan_receivables l where l.user_id = v_user_id and l.id = p_loan_receivable_id for update;
  if not found then raise exception using errcode = '23503', message = 'Empréstimo não encontrado para este usuário.'; end if;
  select a.account_type into v_account_type from public.accounts a where a.user_id = v_user_id and a.id = p_destination_account_id and a.is_active and a.archived_at is null and a.account_type in ('CHECKING', 'DIGITAL', 'CASH') for share;
  if v_account_type is null then raise exception using errcode = '23514', message = 'Selecione uma conta líquida ativa do usuário.'; end if;
  select coalesce(sum(r.amount_cents), 0)::bigint into v_paid from public.loan_repayments r where r.user_id = v_user_id and r.loan_receivable_id = v_loan.id and r.cancelled_at is null;
  v_remaining := v_loan.original_amount_cents - v_paid;
  if p_amount_cents > v_remaining then raise exception using errcode = '23514', message = 'A devolução não pode ultrapassar o saldo restante.'; end if;
  perform pg_catalog.set_config('app.loan_rpc', 'on', true);
  insert into public.transactions(user_id, transaction_type, transaction_date, description, amount_cents, destination_account_id)
    values (v_user_id, 'LOAN_REPAYMENT', p_payment_date, 'Devolução de empréstimo: ' || v_loan.person_name, p_amount_cents, p_destination_account_id) returning * into v_transaction;
  insert into public.loan_repayments(user_id, loan_receivable_id, transaction_id, payment_date, amount_cents)
    values (v_user_id, v_loan.id, v_transaction.id, p_payment_date, p_amount_cents) returning * into v_repayment;
  update public.loan_receivables l set status = case when v_paid + p_amount_cents = l.original_amount_cents then 'PAID'::public.loan_status else 'PARTIALLY_PAID'::public.loan_status end where l.user_id = v_user_id and l.id = v_loan.id;

  -- Log LOAN_REPAYMENT creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'LOAN_REPAYMENT', v_repayment.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('repayment', to_jsonb(v_repayment), 'transaction', to_jsonb(v_transaction), 'loan_id', v_loan.id),
    null
  );

  return v_transaction.id;
end;
$function$;

COMMIT;