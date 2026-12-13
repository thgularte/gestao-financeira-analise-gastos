-- Add financial_change_log entry for pay_card_statement
-- Creates CARD_PAYMENT transaction
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.pay_card_statement(p_statement_id uuid, p_source_account_id uuid, p_amount_cents bigint, p_payment_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := app.current_user_id();
  v_statement public.card_statements%rowtype;
  v_account_id uuid;
  v_total_cents bigint;
  v_paid_cents bigint;
  v_pending_cents bigint;
  v_civil_date date;
  v_timezone text;
  v_next_status public.statement_status;
  v_transaction_id uuid;
  v_payment_id uuid;
  v_transaction public.transactions;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception using errcode = '22023', message = 'O pagamento deve ser positivo em centavos.';
  end if;
  if p_payment_date is null then
    raise exception using errcode = '22023', message = 'Informe uma data de pagamento válida.';
  end if;

  select s.* into v_statement
  from public.card_statements s
  join public.cards c on c.user_id = s.user_id and c.id = s.card_id
  where s.id = p_statement_id and s.user_id = v_user_id
  for update of s;
  if not found then
    raise exception using errcode = 'P0001', message = 'Fatura não encontrada.';
  end if;
  if v_statement.status = 'PAID' then
    raise exception using errcode = 'P0001', message = 'Fatura paga não pode receber pagamentos.';
  end if;

  select a.id into v_account_id
  from public.accounts a
  where a.id = p_source_account_id and a.user_id = v_user_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'Conta de origem não encontrada para este usuário.';
  end if;

  select coalesce(sum(i.amount_cents), 0) into v_total_cents
  from public.credit_installments i
  where i.user_id = v_user_id and i.statement_id = v_statement.id;
  select coalesce(sum(p.amount_cents), 0) into v_paid_cents
  from public.card_statement_payments p
  where p.user_id = v_user_id and p.statement_id = v_statement.id;
  v_pending_cents := v_total_cents - v_paid_cents;
  if p_amount_cents > v_pending_cents then
    raise exception using errcode = 'P0001', message = 'O pagamento excede o saldo pendente da fatura.';
  end if;

  insert into public.transactions (
    user_id, transaction_type, transaction_date, description, amount_cents,
    source_account_id
  ) values (
    v_user_id, 'CARD_PAYMENT', p_payment_date,
    'Pagamento de fatura de cartão', p_amount_cents, v_account_id
  ) returning * into v_transaction;

  insert into public.card_statement_payments (
    user_id, statement_id, transaction_id, payment_date, amount_cents
  ) values (
    v_user_id, v_statement.id, v_transaction.id, p_payment_date, p_amount_cents
  ) returning id into v_payment_id;

  v_paid_cents := v_paid_cents + p_amount_cents;
  select pr.timezone into v_timezone from public.profiles pr where pr.user_id = v_user_id;
  if v_timezone is null then
    raise exception using errcode = 'P0001', message = 'O timezone do usuário não está configurado.';
  end if;
  v_civil_date := (statement_timestamp() at time zone v_timezone)::date;

  if v_statement.status = 'OPEN' and v_civil_date <= v_statement.closing_date then
    v_next_status := 'OPEN';
  elsif v_paid_cents >= v_total_cents then
    v_next_status := 'PAID';
  else
    v_next_status := 'CLOSED';
  end if;

  update public.card_statements set status = v_next_status
  where id = v_statement.id;

  -- Log CARD_PAYMENT creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'CARD_PAYMENT', v_transaction.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object(
      'transaction', to_jsonb(v_transaction),
      'payment_id', v_payment_id,
      'statement_id', v_statement.id,
      'amount_cents', p_amount_cents,
      'pending_amount_cents', v_pending_cents - p_amount_cents,
      'status', v_next_status
    ),
    null
  );

  return jsonb_build_object(
    'payment_id', v_payment_id,
    'transaction_id', v_transaction.id,
    'statement_id', v_statement.id,
    'amount_cents', p_amount_cents,
    'pending_amount_cents', v_pending_cents - p_amount_cents,
    'status', v_next_status
  );
end;
$function$;

COMMIT;