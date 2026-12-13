-- Add financial_change_log entries for create_loan_receivable
-- Creates LOAN + LOAN_DISBURSEMENT (transaction)
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.create_loan_receivable(p_person_name text, p_description text, p_original_amount_cents bigint, p_loan_date date, p_expected_payment_date date, p_source_account_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := app.current_user_id();
  v_transaction_id uuid;
  v_loan_id uuid;
  v_transaction public.transactions;
  v_loan public.loan_receivables;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticação obrigatória.'; end if;
  if p_person_name is null or btrim(p_person_name) = '' then raise exception using errcode = '23514', message = 'Informe a pessoa.'; end if;
  if p_description is null or btrim(p_description) = '' then raise exception using errcode = '23514', message = 'Informe a descrição do empréstimo.'; end if;
  if p_original_amount_cents is null or p_original_amount_cents not between 1 and 9007199254740991 then
    raise exception using errcode = '23514', message = 'O valor deve ser positivo e seguro em centavos.';
  end if;
  if p_loan_date is null then raise exception using errcode = '23514', message = 'Informe a data do empréstimo.'; end if;
  perform 1 from public.accounts a where a.user_id = v_user_id and a.id = p_source_account_id
    and a.is_active and a.archived_at is null and a.account_type in ('CHECKING', 'DIGITAL', 'CASH') for share;
  if not found then raise exception using errcode = '23514', message = 'Selecione uma conta líquida ativa do usuário.'; end if;

  perform pg_catalog.set_config('app.loan_rpc', 'on', true);
  insert into public.transactions (user_id, transaction_type, transaction_date, description, amount_cents, source_account_id)
  values (v_user_id, 'LOAN_DISBURSEMENT', p_loan_date, btrim(p_description), p_original_amount_cents, p_source_account_id)
  returning * into v_transaction;

  insert into public.loan_receivables (user_id, person_name, description, loan_date, original_amount_cents, expected_payment_date, disbursement_transaction_id)
  values (v_user_id, btrim(p_person_name), btrim(p_description), p_loan_date, p_original_amount_cents, p_expected_payment_date, v_transaction.id)
  returning * into v_loan;

  -- Log LOAN creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'LOAN', v_loan.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('loan', to_jsonb(v_loan), 'disbursement_transaction_id', v_transaction.id),
    null
  );

  -- Log LOAN_DISBURSEMENT transaction creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'LOAN_DISBURSEMENT', v_transaction.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('transaction', to_jsonb(v_transaction), 'loan_id', v_loan.id),
    null
  );

  return v_loan.id;
end;
$function$;

COMMIT;