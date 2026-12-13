--
-- PostgreSQL database dump
--

\restrict lDRGYKaxef8dQbZUxYE8dcFaVfGMdOP6hydtyhJ05AtMS7z9oWb7cdkm1HWu3zY

-- Dumped from database version 18.3
-- Dumped by pg_dump version 18.3

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: account_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_type AS ENUM (
    'CHECKING',
    'DIGITAL',
    'CASH',
    'INVESTMENT'
);


--
-- Name: bill_occurrence_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.bill_occurrence_status AS ENUM (
    'PENDING',
    'PAID',
    'CANCELLED'
);


--
-- Name: debt_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.debt_status AS ENUM (
    'OPEN',
    'PARTIALLY_PAID',
    'PAID',
    'CANCELLED'
);


--
-- Name: loan_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.loan_status AS ENUM (
    'OPEN',
    'PARTIALLY_PAID',
    'PAID'
);


--
-- Name: payment_method; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_method AS ENUM (
    'PIX',
    'DEBIT',
    'BOLETO',
    'CASH',
    'CREDIT_CARD',
    'OTHER'
);


--
-- Name: recurring_income_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.recurring_income_status AS ENUM (
    'EXPECTED',
    'RECEIVED',
    'MISSED',
    'CANCELLED'
);


--
-- Name: reserve_movement_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.reserve_movement_type AS ENUM (
    'ADD',
    'USE',
    'RELEASE'
);


--
-- Name: statement_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.statement_status AS ENUM (
    'OPEN',
    'CLOSED',
    'PAID'
);


--
-- Name: transaction_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.transaction_type AS ENUM (
    'INCOME',
    'EXPENSE',
    'TRANSFER',
    'CARD_PAYMENT',
    'INVESTMENT_TRANSFER',
    'LOAN_DISBURSEMENT',
    'LOAN_REPAYMENT',
    'DEBT_PAYMENT'
);


--
-- Name: add_reserve_funds(uuid, bigint, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.add_reserve_funds(p_reserve_id uuid, p_amount_cents bigint, p_movement_date date, p_notes text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_reserve_id uuid;
  v_movement_id uuid;
  v_movement public.reserve_movements;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception using errcode = '22023', message = 'O aporte deve ser positivo em centavos.';
  end if;
  if p_movement_date is null then
    raise exception using errcode = '22023', message = 'Informe uma data civil válida.';
  end if;

  select r.id into v_reserve_id
  from public.reserves r
  where r.id = p_reserve_id and r.user_id = v_user_id and r.is_active
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Reserva ativa não encontrada para este usuário.';
  end if;

  insert into public.reserve_movements (
    user_id, reserve_id, movement_type, amount_cents, movement_date, notes
  ) values (
    v_user_id, v_reserve_id, 'ADD', p_amount_cents, p_movement_date, nullif(btrim(p_notes), '')
  ) returning * into v_movement;

  -- Log RESERVE_MOVEMENT (ADD) creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'RESERVE_MOVEMENT', v_movement.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('movement', to_jsonb(v_movement), 'movement_type', 'ADD'),
    null
  );

  return jsonb_build_object(
    'movement_id', v_movement.id,
    'reserve_id', v_reserve_id,
    'movement_type', 'ADD',
    'amount_cents', p_amount_cents,
    'movement_date', p_movement_date
  );
end;
$$;


--
-- Name: archive_reserve(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.archive_reserve(p_reserve_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_user_id uuid := app.current_user_id();
  v_reserve public.reserves%rowtype;
  v_balance bigint;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION USING errcode = '42501', message = 'Autenticação necessária.';
  END IF;

  SELECT * INTO v_reserve
  FROM public.reserves
  WHERE id = p_reserve_id AND user_id = v_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING errcode = 'P0001', message = 'Reserva não encontrada.';
  END IF;
  IF NOT v_reserve.is_active THEN
    RAISE EXCEPTION USING errcode = 'P0001', message = 'A reserva já está arquivada.';
  END IF;

  SELECT coalesce(sum(CASE WHEN movement_type = 'ADD' THEN amount_cents ELSE -amount_cents END), 0)
  INTO v_balance
  FROM public.reserve_movements
  WHERE user_id = v_user_id
    AND reserve_id = p_reserve_id
    AND cancelled_at IS NULL;
  IF v_balance <> 0 THEN
    RAISE EXCEPTION USING errcode = 'P0001', message = 'Libere todo o saldo antes de arquivar a reserva.';
  END IF;

  UPDATE public.reserves
  SET is_active = false, archived_at = pg_catalog.statement_timestamp()
  WHERE id = p_reserve_id AND user_id = v_user_id;
END;
$$;


--
-- Name: bootstrap_financial_month(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bootstrap_financial_month(p_period_month date) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_last_month date;
  v_month date;
  v_initialized integer := 0;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then
    raise exception using errcode = '22023', message = 'The period must be the first day of a valid month.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user_id::text, 98123));

  select max(m.period_month) into v_last_month
  from public.financial_months m
  where m.user_id = v_user_id;

  if v_last_month is null then
    v_month := p_period_month;
  else
    v_month := (v_last_month + interval '1 month')::date;
  end if;

  while v_month <= p_period_month loop
    perform public.generate_fixed_bill_occurrences(v_month);
    perform public.generate_budget_periods(v_month);
    perform public.generate_recurring_income_occurrences(v_month);

    insert into public.financial_months (user_id, period_month)
    values (v_user_id, v_month)
    on conflict (user_id, period_month) do nothing;

    v_initialized := v_initialized + 1;
    v_month := (v_month + interval '1 month')::date;
  end loop;

  return v_initialized;
end;
$$;


--
-- Name: cancel_credit_purchase(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_credit_purchase(p_purchase_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_before public.credit_purchases%rowtype;
  v_after public.credit_purchases%rowtype;
  v_old_installments jsonb;
begin
  if v_user_id is null then raise exception using errcode='42501',message='Autenticação necessária.'; end if;
  select * into v_before from public.credit_purchases where id=p_purchase_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001',message='card_purchase_not_found'; end if;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.statement_month,i.installment_number),'[]'::jsonb)
    into v_old_installments from public.credit_installments i where i.user_id=v_user_id and i.credit_purchase_id=p_purchase_id;
  if jsonb_array_length(v_old_installments)=0 then raise exception using errcode='P0001',message='card_purchase_installments_missing'; end if;

  perform s.id from public.card_statements s where s.user_id=v_user_id and exists (
    select 1 from public.credit_installments i where i.user_id=v_user_id and i.credit_purchase_id=p_purchase_id and i.statement_id=s.id
  ) order by s.id for update;
  if exists (select 1 from public.credit_installments i join public.card_statements s on s.user_id=i.user_id and s.id=i.statement_id
    where i.user_id=v_user_id and i.credit_purchase_id=p_purchase_id and s.status in ('CLOSED','PAID')) then
    raise exception using errcode='P0001',message='card_purchase_statement_closed_or_paid';
  end if;
  if exists (
    select 1 from public.credit_installments own_i
    join public.card_statements s on s.user_id=own_i.user_id and s.id=own_i.statement_id
    where own_i.user_id=v_user_id and own_i.credit_purchase_id=p_purchase_id
      and coalesce((select sum(p.amount_cents) from public.card_statement_payments p where p.user_id=v_user_id and p.statement_id=s.id),0) >
          coalesce((select sum(other_i.amount_cents) from public.credit_installments other_i where other_i.user_id=v_user_id and other_i.statement_id=s.id and other_i.credit_purchase_id<>p_purchase_id),0)
  ) then raise exception using errcode='P0001',message='card_purchase_payment_exceeds_new_total'; end if;

  delete from public.credit_installments where user_id=v_user_id and credit_purchase_id=p_purchase_id;
  update public.credit_purchases set cancelled_at=statement_timestamp() where id=p_purchase_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'CREDIT_PURCHASE',p_purchase_id,'CANCEL',jsonb_build_object('purchase',to_jsonb(v_before),'installments',v_old_installments),
      jsonb_build_object('purchase',to_jsonb(v_after),'installments','[]'::jsonb),nullif(btrim(p_reason),''));
  return true;
end; $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    transaction_type public.transaction_type NOT NULL,
    transaction_date date NOT NULL,
    description text NOT NULL,
    amount_cents bigint NOT NULL,
    category_id uuid,
    is_essential boolean,
    payment_method public.payment_method,
    source_account_id uuid,
    destination_account_id uuid,
    notes text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    income_source_id uuid,
    work_project text,
    cancelled_at timestamp with time zone,
    CONSTRAINT transactions_amount_positive CHECK ((amount_cents > 0)),
    CONSTRAINT transactions_description_not_blank CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT transactions_income_fields_by_type CHECK (((transaction_type = 'INCOME'::public.transaction_type) OR ((income_source_id IS NULL) AND (work_project IS NULL)))),
    CONSTRAINT transactions_required_fields_by_type CHECK (
CASE transaction_type
    WHEN 'INCOME'::public.transaction_type THEN ((destination_account_id IS NOT NULL) AND (source_account_id IS NULL))
    WHEN 'EXPENSE'::public.transaction_type THEN ((source_account_id IS NOT NULL) AND (category_id IS NOT NULL) AND (is_essential IS NOT NULL) AND (payment_method IS NOT NULL) AND (payment_method = ANY (ARRAY['PIX'::public.payment_method, 'DEBIT'::public.payment_method, 'BOLETO'::public.payment_method, 'CASH'::public.payment_method, 'OTHER'::public.payment_method])))
    WHEN 'TRANSFER'::public.transaction_type THEN ((source_account_id IS NOT NULL) AND (destination_account_id IS NOT NULL) AND (source_account_id <> destination_account_id))
    WHEN 'CARD_PAYMENT'::public.transaction_type THEN (source_account_id IS NOT NULL)
    WHEN 'INVESTMENT_TRANSFER'::public.transaction_type THEN ((source_account_id IS NOT NULL) AND (destination_account_id IS NOT NULL))
    WHEN 'LOAN_DISBURSEMENT'::public.transaction_type THEN (source_account_id IS NOT NULL)
    WHEN 'LOAN_REPAYMENT'::public.transaction_type THEN (destination_account_id IS NOT NULL)
    WHEN 'DEBT_PAYMENT'::public.transaction_type THEN (source_account_id IS NOT NULL)
    ELSE NULL::boolean
END),
    CONSTRAINT transactions_work_project_not_blank CHECK (((work_project IS NULL) OR (btrim(work_project) <> ''::text)))
);


--
-- Name: cancel_expense(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_expense(p_transaction_id uuid, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_before public.transactions;
  v_after public.transactions;
  v_related jsonb;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  select * into v_before from public.transactions t
  where t.id = p_transaction_id and t.user_id = v_user_id and t.transaction_type = 'EXPENSE'
    and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Despesa não encontrada ou já cancelada.'; end if;
  if exists (select 1 from public.fixed_bill_occurrences o where o.user_id = v_user_id and o.payment_transaction_id = p_transaction_id) then
    raise exception using errcode = 'P0001', message = 'Este lançamento pertence a uma conta recorrente. Use a ação de desfazer pagamento da ocorrência.';
  end if;
  v_related := jsonb_build_object('transaction', to_jsonb(v_before),
    'reserve_uses', coalesce((select jsonb_agg(to_jsonb(m)) from public.reserve_movements m where m.user_id = v_user_id and m.related_transaction_id = p_transaction_id and m.cancelled_at is null), '[]'::jsonb),
    'budget_links', coalesce((select jsonb_agg(to_jsonb(l)) from public.budget_transaction_links l where l.user_id = v_user_id and l.transaction_id = p_transaction_id and l.cancelled_at is null), '[]'::jsonb));
  update public.reserve_movements set cancelled_at = statement_timestamp()
    where user_id = v_user_id and related_transaction_id = p_transaction_id and movement_type = 'USE' and cancelled_at is null;
  update public.budget_transaction_links set cancelled_at = statement_timestamp()
    where user_id = v_user_id and transaction_id = p_transaction_id and cancelled_at is null;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp()
    where id = p_transaction_id and user_id = v_user_id returning * into v_after;
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'EXPENSE', p_transaction_id, 'CANCEL', v_related, jsonb_build_object('transaction', to_jsonb(v_after)), nullif(btrim(p_reason), ''));
  return v_after;
end;
$$;


--
-- Name: cancel_income(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_income(p_transaction_id uuid, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.transactions; v_after public.transactions;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  select * into v_before from public.transactions t where t.id = p_transaction_id and t.user_id = v_user_id and t.transaction_type = 'INCOME' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Receita não encontrada ou já cancelada.'; end if;
  if exists (select 1 from public.recurring_income_occurrences o where o.user_id = v_user_id and o.received_transaction_id = p_transaction_id) then
    raise exception using errcode = 'P0001', message = 'Esta receita pertence a uma previsão recorrente. Use a ação de desfazer recebimento da ocorrência.';
  end if;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp()
    where id = p_transaction_id and user_id = v_user_id returning * into v_after;
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'INCOME', p_transaction_id, 'CANCEL', to_jsonb(v_before), to_jsonb(v_after), nullif(btrim(p_reason), ''));
  return v_after;
end;
$$;


--
-- Name: cancel_investment_movement(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_investment_movement(p_transaction_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_before public.transactions%rowtype;
  v_after public.transactions%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  select * into v_before from public.transactions
    where id=p_transaction_id and user_id=v_user_id and transaction_type='INVESTMENT_TRANSFER' and cancelled_at is null
    for update;
  if not found then raise exception using errcode='P0001', message='Movimento de investimento não encontrado.'; end if;
  update public.transactions set cancelled_at=statement_timestamp()
    where id=p_transaction_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'INVESTMENT_MOVEMENT',p_transaction_id,'CANCEL',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return true;
end; $$;


--
-- Name: cancel_reserve_movement(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_reserve_movement(p_movement_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.reserve_movements%rowtype; v_after public.reserve_movements%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  select * into v_before from public.reserve_movements where id=p_movement_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001', message='Movimento não encontrado.'; end if;
  if v_before.movement_type not in ('ADD','RELEASE') or v_before.related_transaction_id is not null then
    raise exception using errcode='P0001', message='Uso de reserva vinculado à despesa deve ser cancelado junto com a despesa.';
  end if;
  perform 1 from public.reserves where id=v_before.reserve_id and user_id=v_user_id for update;
  update public.reserve_movements set cancelled_at=statement_timestamp() where id=p_movement_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'RESERVE_MOVEMENT',p_movement_id,'CANCEL',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return true;
end; $$;


--
-- Name: cancel_transfer(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cancel_transfer(p_transaction_id uuid, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.transactions; v_after public.transactions;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  select * into v_before from public.transactions t where t.id = p_transaction_id and t.user_id = v_user_id and t.transaction_type = 'TRANSFER' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Transferência não encontrada ou já cancelada.'; end if;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp()
    where id = p_transaction_id and user_id = v_user_id returning * into v_after;
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'TRANSFER', p_transaction_id, 'CANCEL', to_jsonb(v_before), to_jsonb(v_after), nullif(btrim(p_reason), ''));
  return v_after;
end;
$$;


--
-- Name: confirm_recurring_income_occurrence(uuid, bigint, date, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.confirm_recurring_income_occurrence(p_occurrence_id uuid, p_amount_cents bigint, p_received_date date, p_destination_account_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;


--
-- Name: correct_credit_purchase_structure(uuid, uuid, date, bigint, integer, date, integer, jsonb, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.correct_credit_purchase_structure(p_purchase_id uuid, p_card_id uuid, p_purchase_date date, p_total_amount_cents bigint, p_installment_count integer, p_first_statement_month date, p_tracking_start_installment integer, p_installments jsonb, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_before public.credit_purchases%rowtype;
  v_after public.credit_purchases%rowtype;
  v_card public.cards%rowtype;
  v_timezone text;
  v_today date;
  v_month date;
  v_month_text text;
  v_number integer;
  v_count integer;
  v_statement_id uuid;
  v_amount bigint;
  v_expected_amount bigint;
  v_base bigint;
  v_remainder bigint;
  v_index integer := 0;
  v_expected_rows integer;
  v_old_installments jsonb;
  v_new_installments jsonb;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  if p_purchase_date is null or p_first_statement_month is null or extract(day from p_first_statement_month) <> 1
    or p_total_amount_cents is null or p_total_amount_cents not between 1 and 9007199254740991
    or p_installment_count is null or p_installment_count < 1 or p_installment_count::bigint > p_total_amount_cents
    or p_tracking_start_installment is null or p_tracking_start_installment < 1 or p_tracking_start_installment > p_installment_count
    or p_installments is null or jsonb_typeof(p_installments) is distinct from 'array' then
    raise exception using errcode='22023', message='card_purchase_invalid_sequence';
  end if;
  v_expected_rows := p_installment_count - p_tracking_start_installment + 1;
  if jsonb_array_length(p_installments) <> v_expected_rows then
    raise exception using errcode='22023', message='card_purchase_invalid_sequence';
  end if;

  select * into v_before from public.credit_purchases
    where id=p_purchase_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001', message='card_purchase_not_found'; end if;
  if exists (select 1 from public.budget_transaction_links l where l.user_id=v_user_id and l.credit_purchase_id=p_purchase_id and l.cancelled_at is null) then
    raise exception using errcode='P0001', message='card_purchase_budget_linked';
  end if;
  select * into v_card from public.cards c where c.id=p_card_id and c.user_id=v_user_id and c.is_active and c.archived_at is null for share;
  if not found then raise exception using errcode='P0001', message='card_purchase_card_not_available'; end if;
  select p.timezone into v_timezone from public.profiles p where p.user_id=v_user_id;
  if v_timezone is null then raise exception using errcode='P0001', message='card_purchase_timezone_missing'; end if;
  v_today := (statement_timestamp() at time zone v_timezone)::date;

  v_base := p_total_amount_cents / p_installment_count;
  v_remainder := p_total_amount_cents % p_installment_count;
  for v_month_text, v_number, v_count, v_amount in
    select item.value->>'statementMonth', (item.value->>'installmentNumber')::integer,
      (item.value->>'installmentCount')::integer, (item.value->>'amountCents')::bigint
    from jsonb_array_elements(p_installments) with ordinality item(value,ordinal) order by item.ordinal
  loop
    v_index := v_index + 1;
    v_month := v_month_text::date;
    v_number := p_tracking_start_installment + v_index - 1;
    v_expected_amount := v_base + case when v_number <= v_remainder then 1 else 0 end;
    if v_month is null or extract(day from v_month) <> 1 or v_count is distinct from p_installment_count
      or v_amount is distinct from v_expected_amount
      or v_month is distinct from (p_first_statement_month + make_interval(months => v_number - 1))::date then
      raise exception using errcode='22023', message='card_purchase_invalid_sequence';
    end if;
  end loop;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.statement_month,i.installment_number), '[]'::jsonb)
    into v_old_installments from public.credit_installments i
    where i.user_id=v_user_id and i.credit_purchase_id=p_purchase_id;
  if jsonb_array_length(v_old_installments)=0 then raise exception using errcode='P0001', message='card_purchase_installments_missing'; end if;

  -- Create missing target statements atomically; existing statements are never reopened.
  for v_month in
    select distinct (item.value->>'statementMonth')::date
    from jsonb_array_elements(p_installments) item(value) order by 1
  loop
    insert into public.card_statements(user_id,card_id,statement_month,closing_date,due_date,status)
    values(v_user_id,v_card.id,v_month,public.effective_monthly_date(v_month,v_card.closing_day),public.effective_monthly_date(v_month,v_card.due_day),
      case when v_today > public.effective_monthly_date(v_month,v_card.closing_day) then 'CLOSED'::public.statement_status else 'OPEN'::public.statement_status end)
    on conflict (user_id,card_id,statement_month) do nothing;
  end loop;

  -- Lock every current and target statement in a stable order before checking payments.
  perform s.id from public.card_statements s
    where s.user_id=v_user_id and (
      exists (select 1 from public.credit_installments old_i where old_i.user_id=v_user_id and old_i.credit_purchase_id=p_purchase_id and old_i.statement_id=s.id)
      or (s.card_id=v_card.id and s.statement_month in (select (item.value->>'statementMonth')::date from jsonb_array_elements(p_installments) item(value)))
    ) order by s.id for update;

  if exists (
    select 1 from public.card_statements s where s.user_id=v_user_id and (
      exists (select 1 from public.credit_installments old_i where old_i.user_id=v_user_id and old_i.credit_purchase_id=p_purchase_id and old_i.statement_id=s.id)
      or (s.card_id=v_card.id and s.statement_month in (select (item.value->>'statementMonth')::date from jsonb_array_elements(p_installments) item(value)))
    ) and s.status in ('CLOSED','PAID')
  ) then raise exception using errcode='P0001', message='card_purchase_statement_closed_or_paid'; end if;

  if exists (
    select 1 from public.card_statements s
    where s.user_id=v_user_id and (
      exists (select 1 from public.credit_installments old_i where old_i.user_id=v_user_id and old_i.credit_purchase_id=p_purchase_id and old_i.statement_id=s.id)
      or (s.card_id=v_card.id and s.statement_month in (select (item.value->>'statementMonth')::date from jsonb_array_elements(p_installments) item(value)))
    ) and coalesce((select sum(pay.amount_cents) from public.card_statement_payments pay where pay.user_id=v_user_id and pay.statement_id=s.id),0) >
      coalesce((select sum(other_i.amount_cents) from public.credit_installments other_i where other_i.user_id=v_user_id and other_i.statement_id=s.id and other_i.credit_purchase_id<>p_purchase_id),0)
      + coalesce((select sum((item.value->>'amountCents')::bigint) from jsonb_array_elements(p_installments) item(value) where (item.value->>'statementMonth')::date=s.statement_month and s.card_id=v_card.id),0)
  ) then raise exception using errcode='P0001', message='card_purchase_payment_exceeds_new_total'; end if;

  delete from public.credit_installments where user_id=v_user_id and credit_purchase_id=p_purchase_id;
  update public.credit_purchases set card_id=v_card.id,purchase_date=p_purchase_date,total_amount_cents=p_total_amount_cents,
    installment_count=p_installment_count,first_statement_month=p_first_statement_month,tracking_start_installment=p_tracking_start_installment
    where id=p_purchase_id and user_id=v_user_id returning * into v_after;

  for v_month_text, v_number, v_count, v_amount in
    select item.value->>'statementMonth', (item.value->>'installmentNumber')::integer,
      (item.value->>'installmentCount')::integer, (item.value->>'amountCents')::bigint
    from jsonb_array_elements(p_installments) with ordinality item(value,ordinal) order by item.ordinal
  loop
    v_month := v_month_text::date;
    select s.id into v_statement_id from public.card_statements s where s.user_id=v_user_id and s.card_id=v_card.id and s.statement_month=v_month;
    insert into public.credit_installments(user_id,credit_purchase_id,card_id,installment_number,installment_count,amount_cents,statement_month,statement_id)
      values(v_user_id,p_purchase_id,v_card.id,v_number,v_count,v_amount,v_month,v_statement_id);
  end loop;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.statement_month,i.installment_number),'[]'::jsonb)
    into v_new_installments from public.credit_installments i where i.user_id=v_user_id and i.credit_purchase_id=p_purchase_id;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'CREDIT_PURCHASE',p_purchase_id,'UPDATE',jsonb_build_object('purchase',to_jsonb(v_before),'installments',v_old_installments),
      jsonb_build_object('purchase',to_jsonb(v_after),'installments',v_new_installments),nullif(btrim(p_reason),''));
  return p_purchase_id;
end; $$;


--
-- Name: correct_expense(uuid, date, text, bigint, uuid, boolean, public.payment_method, uuid, text, uuid, uuid, bigint, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.correct_expense(p_transaction_id uuid, p_transaction_date date, p_description text, p_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_payment_method public.payment_method, p_source_account_id uuid, p_notes text, p_budget_period_id uuid, p_reserve_id uuid, p_reserve_use_cents bigint, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_before public.transactions;
  v_after public.transactions;
  v_old_use public.reserve_movements;
  v_old_link public.budget_transaction_links;
  v_balance bigint;
  v_related jsonb;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  if p_transaction_date is null or p_description is null or btrim(p_description) = ''
    or p_amount_cents is null or p_amount_cents <= 0
    or p_category_id is null or p_is_essential is null or p_payment_method is null
    or p_payment_method not in ('PIX', 'DEBIT', 'BOLETO', 'CASH', 'OTHER')
    or p_source_account_id is null
    or ((p_reserve_id is null) <> (p_reserve_use_cents is null))
    or (p_reserve_use_cents is not null and (p_reserve_use_cents <= 0 or p_reserve_use_cents > p_amount_cents)) then
    raise exception using errcode = '22023', message = 'Confira os dados da despesa.';
  end if;

  select * into v_before from public.transactions t
  where t.id = p_transaction_id and t.user_id = v_user_id and t.transaction_type = 'EXPENSE'
    and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Despesa não encontrada ou já cancelada.'; end if;

  if exists (select 1 from public.fixed_bill_occurrences o where o.user_id = v_user_id and o.payment_transaction_id = p_transaction_id) then
    raise exception using errcode = 'P0001', message = 'Este lançamento pertence a uma conta recorrente. Use a ação de correção da ocorrência.';
  end if;

  if not exists (select 1 from public.accounts a where a.id = p_source_account_id and a.user_id = v_user_id and a.is_active)
    or not exists (select 1 from public.categories c where c.id = p_category_id and c.user_id = v_user_id and c.is_active) then
    raise exception using errcode = '23503', message = 'Selecione uma conta e categoria ativas deste usuário.';
  end if;

  select * into v_old_use from public.reserve_movements m
  where m.user_id = v_user_id and m.related_transaction_id = p_transaction_id
    and m.movement_type = 'USE' and m.cancelled_at is null for update;
  select * into v_old_link from public.budget_transaction_links l
  where l.user_id = v_user_id and l.transaction_id = p_transaction_id and l.cancelled_at is null for update;

  if v_old_use.id is not null and p_reserve_id is not null and p_reserve_id <> v_old_use.reserve_id then
    perform r.id from public.reserves r
    where r.user_id = v_user_id and r.id in (v_old_use.reserve_id, p_reserve_id)
    order by r.id for update;
  elsif p_reserve_id is not null then
    perform r.id from public.reserves r where r.user_id = v_user_id and r.id = p_reserve_id for update;
  elsif v_old_use.id is not null then
    perform r.id from public.reserves r where r.user_id = v_user_id and r.id = v_old_use.reserve_id for update;
  end if;

  if p_reserve_id is not null then
    if not exists (select 1 from public.reserves r where r.id = p_reserve_id and r.user_id = v_user_id and r.is_active and r.archived_at is null) then
      raise exception using errcode = '23503', message = 'Selecione uma reserva ativa deste usuário.';
    end if;
    select coalesce(sum(case when m.movement_type = 'ADD' then m.amount_cents else -m.amount_cents end), 0)::bigint
      into v_balance
    from public.reserve_movements m where m.user_id = v_user_id and m.reserve_id = p_reserve_id and m.cancelled_at is null
      and (v_old_use.id is null or m.id <> v_old_use.id);
    if p_reserve_use_cents > v_balance then
      raise exception using errcode = 'P0001', message = 'O valor utilizado excede o saldo atual da reserva.';
    end if;
  end if;

  if p_budget_period_id is not null and not exists (
    select 1 from public.budget_periods bp
    join public.budgets b on b.user_id = bp.user_id and b.id = bp.budget_id
    where bp.id = p_budget_period_id and bp.user_id = v_user_id
      and bp.period_month = date_trunc('month', p_transaction_date)::date
      and b.is_active and b.archived_at is null
      and (b.category_id is null or b.category_id = p_category_id)
      and bp.period_month >= date_trunc('month', b.starts_on)::date
      and (b.ends_on is null or bp.period_month <= date_trunc('month', b.ends_on)::date)
  ) then
    raise exception using errcode = '23514', message = 'O período do orçamento não é elegível para esta despesa.';
  end if;

  v_related := jsonb_build_object(
    'transaction', to_jsonb(v_before),
    'reserve_use', case when v_old_use.id is null then null else to_jsonb(v_old_use) end,
    'budget_link', case when v_old_link.id is null then null else to_jsonb(v_old_link) end
  );
  if v_old_use.id is not null then update public.reserve_movements set cancelled_at = statement_timestamp() where id = v_old_use.id; end if;
  if v_old_link.id is not null then update public.budget_transaction_links set cancelled_at = statement_timestamp() where id = v_old_link.id; end if;

  update public.transactions set
    transaction_date = p_transaction_date, description = btrim(p_description), amount_cents = p_amount_cents,
    category_id = p_category_id, is_essential = p_is_essential, payment_method = p_payment_method,
    source_account_id = p_source_account_id, notes = nullif(btrim(p_notes), ''), updated_at = statement_timestamp()
  where id = p_transaction_id and user_id = v_user_id returning * into v_after;

  if p_budget_period_id is not null then
    insert into public.budget_transaction_links (user_id, budget_period_id, transaction_id)
    values (v_user_id, p_budget_period_id, p_transaction_id);
  end if;
  if p_reserve_id is not null then
    insert into public.reserve_movements (user_id, reserve_id, movement_type, amount_cents, movement_date, related_transaction_id)
    values (v_user_id, p_reserve_id, 'USE', p_reserve_use_cents, p_transaction_date, p_transaction_id);
  end if;

  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'EXPENSE', p_transaction_id, 'UPDATE', v_related,
    jsonb_build_object('transaction', to_jsonb(v_after), 'budget_period_id', p_budget_period_id,
      'reserve_id', p_reserve_id, 'reserve_use_cents', p_reserve_use_cents), nullif(btrim(p_reason), ''));
  return v_after;
end;
$$;


--
-- Name: correct_income(uuid, date, text, bigint, uuid, uuid, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.correct_income(p_transaction_id uuid, p_transaction_date date, p_description text, p_amount_cents bigint, p_destination_account_id uuid, p_income_source_id uuid, p_work_project text, p_notes text, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.transactions; v_after public.transactions;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  if p_transaction_date is null or p_description is null or btrim(p_description) = '' or p_amount_cents is null or p_amount_cents <= 0 or p_destination_account_id is null then
    raise exception using errcode = '22023', message = 'Confira os dados da receita.';
  end if;
  select * into v_before from public.transactions t where t.id = p_transaction_id and t.user_id = v_user_id and t.transaction_type = 'INCOME' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Receita não encontrada ou já cancelada.'; end if;
  if exists (select 1 from public.recurring_income_occurrences o where o.user_id = v_user_id and o.received_transaction_id = p_transaction_id) then
    raise exception using errcode = 'P0001', message = 'Esta receita pertence a uma previsão recorrente. Use a ação da ocorrência.';
  end if;
  if not exists (select 1 from public.accounts a where a.id = p_destination_account_id and a.user_id = v_user_id and a.is_active)
    or (p_income_source_id is not null and not exists (select 1 from public.income_sources s where s.id = p_income_source_id and s.user_id = v_user_id and (s.is_active or s.id = v_before.income_source_id))) then
    raise exception using errcode = '23503', message = 'Selecione uma conta ativa e uma fonte deste usuário.';
  end if;
  update public.transactions set transaction_date = p_transaction_date, description = btrim(p_description), amount_cents = p_amount_cents,
    destination_account_id = p_destination_account_id, income_source_id = p_income_source_id,
    work_project = nullif(btrim(p_work_project), ''), notes = nullif(btrim(p_notes), ''), updated_at = statement_timestamp()
  where id = p_transaction_id and user_id = v_user_id returning * into v_after;
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'INCOME', p_transaction_id, 'UPDATE', to_jsonb(v_before), to_jsonb(v_after), nullif(btrim(p_reason), ''));
  return v_after;
end;
$$;


--
-- Name: correct_investment_movement(uuid, date, text, bigint, uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.correct_investment_movement(p_transaction_id uuid, p_transaction_date date, p_description text, p_amount_cents bigint, p_source_account_id uuid, p_destination_account_id uuid, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_before public.transactions%rowtype;
  v_after public.transactions%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  if p_transaction_date is null or nullif(btrim(p_description), '') is null
    or p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991
    or p_source_account_id is null or p_destination_account_id is null
    or p_source_account_id = p_destination_account_id then
    raise exception using errcode='22023', message='Informe data, descrição, valor e contas válidos.';
  end if;
  select * into v_before from public.transactions
    where id=p_transaction_id and user_id=v_user_id and transaction_type='INVESTMENT_TRANSFER' and cancelled_at is null
    for update;
  if not found then raise exception using errcode='P0001', message='Movimento de investimento não encontrado.'; end if;
  update public.transactions set transaction_date=p_transaction_date, description=btrim(p_description), amount_cents=p_amount_cents,
    source_account_id=p_source_account_id, destination_account_id=p_destination_account_id
    where id=p_transaction_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'INVESTMENT_MOVEMENT',p_transaction_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return v_after;
end; $$;


--
-- Name: correct_reserve_movement(uuid, bigint, date, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.correct_reserve_movement(p_movement_id uuid, p_amount_cents bigint, p_movement_date date, p_notes text DEFAULT NULL::text, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.reserve_movements%rowtype; v_after public.reserve_movements%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991 or p_movement_date is null then
    raise exception using errcode='22023', message='Informe valor e data válidos para o movimento.';
  end if;
  select * into v_before from public.reserve_movements where id=p_movement_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001', message='Movimento não encontrado.'; end if;
  if v_before.movement_type not in ('ADD','RELEASE') or v_before.related_transaction_id is not null then
    raise exception using errcode='P0001', message='Uso de reserva vinculado à despesa deve ser corrigido junto com a despesa.';
  end if;
  perform 1 from public.reserves where id=v_before.reserve_id and user_id=v_user_id for update;
  update public.reserve_movements set amount_cents=p_amount_cents, movement_date=p_movement_date, notes=nullif(btrim(p_notes),'')
    where id=p_movement_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'RESERVE_MOVEMENT',p_movement_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return true;
end; $$;


--
-- Name: correct_transfer(uuid, date, text, bigint, uuid, uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.correct_transfer(p_transaction_id uuid, p_transaction_date date, p_description text, p_amount_cents bigint, p_source_account_id uuid, p_destination_account_id uuid, p_reason text DEFAULT NULL::text) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.transactions; v_after public.transactions;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  if p_transaction_date is null or p_description is null or btrim(p_description) = '' or p_amount_cents is null or p_amount_cents <= 0
    or p_source_account_id is null or p_destination_account_id is null or p_source_account_id = p_destination_account_id then
    raise exception using errcode = '22023', message = 'Confira os dados da transferência.';
  end if;
  select * into v_before from public.transactions t where t.id = p_transaction_id and t.user_id = v_user_id and t.transaction_type = 'TRANSFER' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Transferência não encontrada ou já cancelada.'; end if;
  if (select count(*) from public.accounts a where a.user_id = v_user_id and a.id in (p_source_account_id, p_destination_account_id) and a.is_active) <> 2 then
    raise exception using errcode = '23503', message = 'Selecione duas contas ativas deste usuário.';
  end if;
  update public.transactions set transaction_date = p_transaction_date, description = btrim(p_description), amount_cents = p_amount_cents,
    source_account_id = p_source_account_id, destination_account_id = p_destination_account_id, updated_at = statement_timestamp()
  where id = p_transaction_id and user_id = v_user_id returning * into v_after;
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'TRANSFER', p_transaction_id, 'UPDATE', to_jsonb(v_before), to_jsonb(v_after), nullif(btrim(p_reason), ''));
  return v_after;
end;
$$;


--
-- Name: create_credit_purchase(uuid, date, text, bigint, uuid, boolean, integer, date, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_credit_purchase(p_card_id uuid, p_purchase_date date, p_description text, p_total_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_installment_count integer, p_first_statement_month date, p_notes text, p_installments jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_card public.cards%rowtype;
  v_purchase_id uuid;
  v_statement_id uuid;
  v_statement_status public.statement_status;
  v_closing_date date;
  v_due_date date;
  v_current_date date;
  v_timezone text;
  v_index integer := 0;
  v_installment_number integer;
  v_installment_amount bigint;
  v_installment_month date;
  v_installment_sum numeric := 0;
  v_purchase public.credit_purchases;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_purchase_date is null or p_first_statement_month is null
     or extract(day from p_first_statement_month) <> 1 then
    raise exception using errcode = '22023', message = 'Informe datas financeiras válidas e uma competência iniciada no primeiro dia.';
  end if;
  if p_description is null or btrim(p_description) = '' then
    raise exception using errcode = '22023', message = 'Informe a descrição da compra.';
  end if;
  if p_total_amount_cents is null or p_total_amount_cents not between 1 and 9007199254740991 then
    raise exception using errcode = '22023', message = 'O valor total deve ser positivo e seguro em centavos.';
  end if;
  if p_installment_count is null or p_installment_count < 1
     or p_installment_count::bigint > p_total_amount_cents then
    raise exception using errcode = '22023', message = 'A quantidade de parcelas deve ser positiva e não pode exceder o total em centavos.';
  end if;
  if p_is_essential is null then
    raise exception using errcode = '22023', message = 'Informe se a compra é essencial.';
  end if;
  if p_installments is null or jsonb_typeof(p_installments) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'A lista de parcelas não corresponde à compra.';
  end if;
  if jsonb_array_length(p_installments) <> p_installment_count then
    raise exception using errcode = '22023', message = 'A lista de parcelas não corresponde à compra.';
  end if;

  select c.* into v_card
  from public.cards c
  where c.id = p_card_id and c.user_id = v_user_id
    and c.is_active and c.archived_at is null
  for share;
  if not found then
    raise exception using errcode = 'P0001', message = 'Cartão ativo não encontrado para este usuário.';
  end if;

  perform 1 from public.categories c
  where c.id = p_category_id and c.user_id = v_user_id
    and c.is_active and c.archived_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'Categoria ativa não encontrada para este usuário.';
  end if;

  select p.timezone into v_timezone
  from public.profiles p where p.user_id = v_user_id;
  if v_timezone is null then
    raise exception using errcode = 'P0001', message = 'O timezone do usuário não está configurado.';
  end if;
  v_current_date := (statement_timestamp() at time zone v_timezone)::date;

  insert into public.credit_purchases (
    user_id, card_id, purchase_date, description, total_amount_cents,
    category_id, is_essential, installment_count, first_statement_month, notes
  ) values (
    v_user_id, v_card.id, p_purchase_date, btrim(p_description), p_total_amount_cents,
    p_category_id, p_is_essential, p_installment_count, p_first_statement_month,
    nullif(btrim(coalesce(p_notes, '')), '')
  ) returning * into v_purchase;

  for v_installment_number, v_installment_amount, v_installment_month in
    select
      (item.value ->> 'installmentNumber')::integer,
      (item.value ->> 'amountCents')::bigint,
      (item.value ->> 'statementMonth')::date
    from jsonb_array_elements(p_installments) with ordinality as item(value, ordinal)
    order by item.ordinal
  loop
    v_index := v_index + 1;
    if v_installment_number is null or v_installment_number <> v_index
       or v_installment_amount is null or v_installment_amount not between 1 and 9007199254740991
       or v_installment_month is null
       or v_installment_month <> (p_first_statement_month + make_interval(months => v_index - 1))::date then
      raise exception using errcode = '22023', message = 'A sequência, o valor ou a competência das parcelas é inválida.';
    end if;
    v_installment_sum := v_installment_sum + v_installment_amount;
    if v_installment_sum > p_total_amount_cents then
      raise exception using errcode = '22023', message = 'A soma das parcelas excede o valor da compra.';
    end if;

    v_closing_date := public.effective_monthly_date(v_installment_month, v_card.closing_day);
    v_due_date := public.effective_monthly_date(v_installment_month, v_card.due_day);

    insert into public.card_statements (
      user_id, card_id, statement_month, closing_date, due_date, status
    ) values (
      v_user_id, v_card.id, v_installment_month, v_closing_date, v_due_date,
      case when v_current_date > v_closing_date then 'CLOSED'::public.statement_status
           else 'OPEN'::public.statement_status end
    ) on conflict (user_id, card_id, statement_month) do nothing;

    select s.id, s.status, s.closing_date into v_statement_id, v_statement_status, v_closing_date
    from public.card_statements s
    where s.user_id = v_user_id and s.card_id = v_card.id
      and s.statement_month = v_installment_month
    for update;
    if v_current_date > v_closing_date and v_statement_status = 'OPEN' then
      update public.card_statements s set status = 'CLOSED'
      where s.id = v_statement_id;
      v_statement_status := 'CLOSED';
    end if;
    if v_statement_status <> 'OPEN' then
      raise exception using errcode = 'P0001', message = 'Não é possível incluir parcelas em uma fatura já fechada.';
    end if;

    insert into public.credit_installments (
      user_id, credit_purchase_id, card_id, installment_number,
      installment_count, amount_cents, statement_month, statement_id
    ) values (
      v_user_id, v_purchase.id, v_card.id, v_installment_number,
      p_installment_count, v_installment_amount, v_installment_month, v_statement_id
    );
  end loop;

  if v_installment_sum <> p_total_amount_cents then
    raise exception using errcode = '22023', message = 'A soma das parcelas deve ser igual ao valor total da compra.';
  end if;

  -- Log CREDIT_PURCHASE creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'CREDIT_PURCHASE', v_purchase.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object(
      'purchase', to_jsonb(v_purchase),
      'installments', p_installments
    ),
    null
  );

  return v_purchase.id;
end;
$$;


--
-- Name: create_debt(text, text, bigint, date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_debt(p_creditor_name text, p_description text, p_original_amount_cents bigint, p_debt_date date, p_expected_payment_date date) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_debt public.debts;
begin
  if v_user_id is null then raise exception using errcode = '28000', message = 'Autenticação obrigatória.'; end if;
  if p_creditor_name is null or btrim(p_creditor_name) = '' then raise exception using errcode = '23514', message = 'Informe o credor.'; end if;
  if p_description is null or btrim(p_description) = '' then raise exception using errcode = '23514', message = 'Informe a descrição da dívida.'; end if;
  if p_original_amount_cents is null or p_original_amount_cents not between 1 and 9007199254740991 then
    raise exception using errcode = '23514', message = 'O valor deve ser positivo e seguro em centavos.';
  end if;
  if p_debt_date is null then raise exception using errcode = '23514', message = 'Informe a data da dívida.'; end if;
  insert into public.debts (user_id, creditor_name, description, debt_date, original_amount_cents, expected_payment_date, status)
  values (v_user_id, btrim(p_creditor_name), btrim(p_description), p_debt_date, p_original_amount_cents, p_expected_payment_date, 'OPEN')
  returning * into v_debt;

  -- Log DEBT creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'DEBT', v_debt.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('debt', to_jsonb(v_debt)),
    null
  );

  return v_debt.id;
end;
$$;


--
-- Name: create_expense_with_budget(date, text, bigint, uuid, boolean, public.payment_method, uuid, text, uuid, bigint, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_expense_with_budget(p_transaction_date date, p_description text, p_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_payment_method public.payment_method, p_source_account_id uuid, p_notes text, p_reserve_id uuid, p_reserve_use_cents bigint, p_budget_period_id uuid) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_transaction public.transactions;
  v_period_month date := date_trunc('month', p_transaction_date)::date;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'É necessário estar autenticado.';
  end if;
  if (p_reserve_id is null) <> (p_reserve_use_cents is null) then
    raise exception using errcode = '22023', message = 'A reserva e o valor utilizado devem ser informados juntos.';
  end if;

  if p_budget_period_id is not null and not exists (
    select 1
    from public.budget_periods bp
    join public.budgets b on b.user_id = bp.user_id and b.id = bp.budget_id
    where bp.id = p_budget_period_id and bp.user_id = v_user_id
      and bp.period_month = v_period_month
      and b.is_active and b.archived_at is null
      and (b.category_id is null or b.category_id = p_category_id)
      and bp.period_month >= date_trunc('month', b.starts_on)::date
      and (b.ends_on is null or bp.period_month <= date_trunc('month', b.ends_on)::date)
    for share of bp, b
  ) then
    raise exception using errcode = 'P0001', message = 'O período do orçamento não é elegível para esta despesa.';
  end if;

  if p_reserve_id is not null then
    -- When reserve is used, create_expense_with_reserve_use already handles logging
    v_transaction := public.create_expense_with_reserve_use(
      p_transaction_date, p_description, p_amount_cents, p_category_id,
      p_is_essential, p_payment_method, p_source_account_id, p_notes,
      p_reserve_id, p_reserve_use_cents
    );
  else
    insert into public.transactions (
      user_id, transaction_type, transaction_date, description, amount_cents,
      category_id, is_essential, payment_method, source_account_id, notes
    ) values (
      v_user_id, 'EXPENSE', p_transaction_date, btrim(p_description), p_amount_cents,
      p_category_id, p_is_essential, p_payment_method, p_source_account_id, nullif(btrim(p_notes), '')
    ) returning * into v_transaction;

    -- Log the expense creation when no reserve is used
    insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
    values (v_user_id, 'EXPENSE', v_transaction.id, 'CREATE',
      '{}'::jsonb,
      jsonb_build_object(
        'transaction', to_jsonb(v_transaction),
        'budget_period_id', p_budget_period_id
      ),
      null
    );
  end if;

  if p_budget_period_id is not null then
    insert into public.budget_transaction_links (user_id, budget_period_id, transaction_id)
    values (v_user_id, p_budget_period_id, v_transaction.id);
  end if;
  return v_transaction;
end;
$$;


--
-- Name: create_expense_with_reserve_use(date, text, bigint, uuid, boolean, public.payment_method, uuid, text, uuid, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_expense_with_reserve_use(p_transaction_date date, p_description text, p_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_payment_method public.payment_method, p_source_account_id uuid, p_notes text, p_reserve_id uuid, p_reserve_use_cents bigint) RETURNS public.transactions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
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
$$;


--
-- Name: create_in_progress_credit_purchase(uuid, date, text, bigint, uuid, boolean, integer, integer, date, date, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_in_progress_credit_purchase(p_card_id uuid, p_purchase_date date, p_description text, p_total_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_installment_count integer, p_tracking_start_installment integer, p_first_statement_month date, p_first_pending_statement_month date, p_notes text, p_installments jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_card public.cards%rowtype;
  v_purchase_id uuid;
  v_statement_id uuid;
  v_statement_status public.statement_status;
  v_closing_date date;
  v_due_date date;
  v_current_date date;
  v_timezone text;
  v_index integer := 0;
  v_expected_number integer;
  v_installment_number integer;
  v_installment_count integer;
  v_installment_amount bigint;
  v_installment_month date;
  v_expected_amount bigint;
  v_base_amount bigint;
  v_remainder bigint;
  v_installment_sum numeric := 0;
  v_expected_sum numeric := 0;
  v_expected_rows integer;
  v_purchase public.credit_purchases;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_purchase_date is null or p_first_statement_month is null
     or p_first_pending_statement_month is null
     or extract(day from p_first_statement_month) <> 1
     or extract(day from p_first_pending_statement_month) <> 1 then
    raise exception using errcode = '22023', message = 'Informe datas financeiras válidas e competências iniciadas no primeiro dia.';
  end if;
  if p_first_statement_month <>
     (p_first_pending_statement_month - make_interval(months => p_tracking_start_installment - 1))::date then
    raise exception using errcode = '22023', message = 'A primeira competência não corresponde ao início do acompanhamento.';
  end if;
  if p_description is null or btrim(p_description) = '' then
    raise exception using errcode = '22023', message = 'Informe a descrição da compra.';
  end if;
  if p_total_amount_cents is null or p_total_amount_cents not between 1 and 9007199254740991 then
    raise exception using errcode = '22023', message = 'O valor total deve ser positivo e seguro em centavos.';
  end if;
  if p_installment_count is null or p_installment_count < 1
     or p_installment_count::bigint > p_total_amount_cents then
    raise exception using errcode = '22023', message = 'A quantidade de parcelas deve ser positiva e não pode exceder o total em centavos.';
  end if;
  if p_tracking_start_installment is null or p_tracking_start_installment <= 1
     or p_tracking_start_installment > p_installment_count then
    raise exception using errcode = '22023', message = 'O parcelamento precisa começar em uma parcela pendente posterior à primeira.';
  end if;
  if p_is_essential is null then
    raise exception using errcode = '22023', message = 'Informe se a compra é essencial.';
  end if;
  if p_installments is null or jsonb_typeof(p_installments) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'A lista de parcelas não corresponde à compra.';
  end if;
  v_expected_rows := p_installment_count - p_tracking_start_installment + 1;
  if jsonb_array_length(p_installments) <> v_expected_rows then
    raise exception using errcode = '22023', message = 'A quantidade de parcelas pendentes não corresponde à compra.';
  end if;

  select c.* into v_card
  from public.cards c
  where c.id = p_card_id and c.user_id = v_user_id
    and c.is_active and c.archived_at is null
  for share;
  if not found then
    raise exception using errcode = 'P0001', message = 'in_progress_card_not_available';
  end if;

  perform 1 from public.categories c
  where c.id = p_category_id and c.user_id = v_user_id
    and c.is_active and c.archived_at is null;
  if not found then
    raise exception using errcode = 'P0001', message = 'in_progress_category_not_available';
  end if;

  select p.timezone into v_timezone
  from public.profiles p where p.user_id = v_user_id;
  if v_timezone is null then
    raise exception using errcode = 'P0001', message = 'O timezone do usuário não está configurado.';
  end if;
  v_current_date := (statement_timestamp() at time zone v_timezone)::date;
  v_base_amount := p_total_amount_cents / p_installment_count;
  v_remainder := p_total_amount_cents % p_installment_count;

  insert into public.credit_purchases (
    user_id, card_id, purchase_date, description, total_amount_cents,
    category_id, is_essential, installment_count, first_statement_month,
    tracking_start_installment, notes
  ) values (
    v_user_id, v_card.id, p_purchase_date, btrim(p_description), p_total_amount_cents,
    p_category_id, p_is_essential, p_installment_count, p_first_statement_month,
    p_tracking_start_installment, nullif(btrim(coalesce(p_notes, '')), '')
  ) returning * into v_purchase;

  for v_installment_number, v_installment_count, v_installment_amount, v_installment_month in
    select
      (item.value ->> 'installmentNumber')::integer,
      (item.value ->> 'installmentCount')::integer,
      (item.value ->> 'amountCents')::bigint,
      (item.value ->> 'statementMonth')::date
    from jsonb_array_elements(p_installments) with ordinality as item(value, ordinal)
    order by item.ordinal
  loop
    v_index := v_index + 1;
    v_expected_number := p_tracking_start_installment + v_index - 1;
    v_expected_amount := v_base_amount + case when v_expected_number <= v_remainder then 1 else 0 end;
    if v_installment_number is distinct from v_expected_number
       or v_installment_count is distinct from p_installment_count
       or v_installment_amount is distinct from v_expected_amount
       or v_installment_month is distinct from
          (p_first_pending_statement_month + make_interval(months => v_index - 1))::date then
      raise exception using errcode = '22023', message = 'A sequência, o valor ou a competência das parcelas é inválida.';
    end if;
    v_installment_sum := v_installment_sum + v_installment_amount;
    v_expected_sum := v_expected_sum + v_expected_amount;

    v_closing_date := public.effective_monthly_date(v_installment_month, v_card.closing_day);
    v_due_date := public.effective_monthly_date(v_installment_month, v_card.due_day);

    insert into public.card_statements (
      user_id, card_id, statement_month, closing_date, due_date, status
    ) values (
      v_user_id, v_card.id, v_installment_month, v_closing_date, v_due_date,
      case when v_current_date > v_closing_date then 'CLOSED'::public.statement_status
           else 'OPEN'::public.statement_status end
    ) on conflict (user_id, card_id, statement_month) do nothing;

    select s.id, s.status, s.closing_date into v_statement_id, v_statement_status, v_closing_date
    from public.card_statements s
    where s.user_id = v_user_id and s.card_id = v_card.id
      and s.statement_month = v_installment_month
    for update;
    if v_current_date > v_closing_date and v_statement_status = 'OPEN' then
      update public.card_statements s set status = 'CLOSED'
      where s.id = v_statement_id;
      v_statement_status := 'CLOSED';
    end if;
    if v_statement_status <> 'OPEN' then
      raise exception using errcode = 'P0001', message = 'in_progress_statement_not_eligible';
    end if;

    insert into public.credit_installments (
      user_id, credit_purchase_id, card_id, installment_number,
      installment_count, amount_cents, statement_month, statement_id
    ) values (
      v_user_id, v_purchase.id, v_card.id, v_installment_number,
      p_installment_count, v_installment_amount, v_installment_month, v_statement_id
    );
  end loop;

  if v_index <> v_expected_rows or v_installment_sum <> v_expected_sum then
    raise exception using errcode = '22023', message = 'A soma das parcelas restantes não corresponde à grade original.';
  end if;

  -- Log CREDIT_PURCHASE creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'CREDIT_PURCHASE', v_purchase.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object(
      'purchase', to_jsonb(v_purchase),
      'installments', p_installments,
      'tracking_start_installment', p_tracking_start_installment
    ),
    null
  );

  return v_purchase.id;
end;
$$;


--
-- Name: create_loan_receivable(text, text, bigint, date, date, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_loan_receivable(p_person_name text, p_description text, p_original_amount_cents bigint, p_loan_date date, p_expected_payment_date date, p_source_account_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;


--
-- Name: deactivate_fixed_bill(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.deactivate_fixed_bill(p_fixed_bill_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.fixed_bills%rowtype; v_after public.fixed_bills%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select b.* into v_before from public.fixed_bills b where b.id=p_fixed_bill_id and b.user_id=v_user_id and b.archived_at is null for update;
  if not found then raise exception using errcode = 'P0002', message = 'Recurring bill not found.'; end if;
  update public.fixed_bills set is_active=false where id=p_fixed_bill_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason) values(v_user_id,'FIXED_BILL_CONFIG',p_fixed_bill_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return true;
end; $$;


--
-- Name: deactivate_recurring_income(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.deactivate_recurring_income(p_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.recurring_incomes%rowtype; v_after public.recurring_incomes%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select i.* into v_before from public.recurring_incomes i where i.id=p_id and i.user_id=v_user_id and i.archived_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Configuração não encontrada.'; end if;
  update public.recurring_incomes set is_active=false where id=p_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason) values(v_user_id,'RECURRING_INCOME_CONFIG',p_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return true;
end; $$;


--
-- Name: delete_account_if_unused(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_account_if_unused(p_account_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;


--
-- Name: delete_fixed_bill_if_unused(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_fixed_bill_if_unused(p_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.fixed_bills%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select b.* into v_before from public.fixed_bills b where b.id=p_id and b.user_id=v_user_id for update;
  if not found then raise exception using errcode = 'P0001', message = 'Conta recorrente não encontrada.'; end if;
  if exists(select 1 from public.fixed_bill_occurrences o where o.user_id=v_user_id and o.fixed_bill_id=p_id) then raise exception using errcode = 'P0001', message = 'Esta configuração já possui ocorrências e não pode ser excluída.'; end if;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason) values(v_user_id,'FIXED_BILL_CONFIG',p_id,'DELETE',to_jsonb(v_before),'{}'::jsonb,nullif(btrim(p_reason),''));
  delete from public.fixed_bills where id=p_id and user_id=v_user_id;
  return true;
end; $$;


--
-- Name: delete_investment_if_unused(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_investment_if_unused(p_investment_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_investment public.investments%rowtype;
  v_account public.accounts%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;

  select * into v_investment from public.investments
  where id = p_investment_id and user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Investimento não encontrado.';
  end if;

  select * into v_account from public.accounts
  where id = v_investment.account_id and user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Conta do investimento não encontrada.';
  end if;
  if v_account.initial_balance_cents <> 0 then
    raise exception using errcode = 'P0001', message = 'A conta do investimento possui saldo inicial e não pode ser excluída.';
  end if;
  if exists (
    select 1 from public.transactions t
    where t.user_id = v_user_id
      and (t.source_account_id = v_account.id or t.destination_account_id = v_account.id)
  ) then
    raise exception using errcode = 'P0001', message = 'O investimento possui movimentação histórica e não pode ser excluído.';
  end if;
  if exists (select 1 from public.investment_valuations v where v.user_id = v_user_id and v.investment_id = p_investment_id) then
    raise exception using errcode = 'P0001', message = 'O investimento possui avaliações históricas e não pode ser excluído.';
  end if;

  delete from public.investments where id = p_investment_id and user_id = v_user_id;
end;
$$;


--
-- Name: delete_investment_valuation(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_investment_valuation(p_valuation_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.investment_valuations%rowtype; v_after public.investment_valuations%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  select * into v_before from public.investment_valuations where id=p_valuation_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001', message='Avaliação não encontrada.'; end if;
  update public.investment_valuations set cancelled_at=statement_timestamp() where id=p_valuation_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'INVESTMENT_VALUATION',p_valuation_id,'CANCEL',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return true;
end; $$;


--
-- Name: delete_recurring_income_if_unused(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_recurring_income_if_unused(p_id uuid, p_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.recurring_incomes%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select i.* into v_before from public.recurring_incomes i where i.id=p_id and i.user_id=v_user_id for update;
  if not found then raise exception using errcode = 'P0001', message = 'Configuração não encontrada.'; end if;
  if exists(select 1 from public.recurring_income_occurrences o where o.user_id=v_user_id and o.recurring_income_id=p_id) then raise exception using errcode = 'P0001', message = 'Esta configuração já possui ocorrências e não pode ser excluída.'; end if;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason) values(v_user_id,'RECURRING_INCOME_CONFIG',p_id,'DELETE',to_jsonb(v_before),'{}'::jsonb,nullif(btrim(p_reason),''));
  delete from public.recurring_incomes where id=p_id and user_id=v_user_id;
  return true;
end; $$;


--
-- Name: delete_reserve_if_unused(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delete_reserve_if_unused(p_reserve_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_balance bigint;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;

  perform 1 from public.reserves
  where id = p_reserve_id and user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Reserva não encontrada.';
  end if;

  select coalesce(sum(case when movement_type = 'ADD' then amount_cents else -amount_cents end), 0)
    into v_balance
  from public.reserve_movements
  where user_id = v_user_id and reserve_id = p_reserve_id;
  if v_balance <> 0 then
    raise exception using errcode = 'P0001', message = 'A reserva precisa ter saldo zero antes da exclusão.';
  end if;
  if exists (select 1 from public.reserve_movements where user_id = v_user_id and reserve_id = p_reserve_id) then
    raise exception using errcode = 'P0001', message = 'A reserva já possui histórico e não pode ser excluída.';
  end if;

  delete from public.reserves where id = p_reserve_id and user_id = v_user_id;
end;
$$;


--
-- Name: effective_monthly_date(date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.effective_monthly_date(p_period_month date, p_configured_day smallint) RETURNS date
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
begin
  if p_period_month is null or extract(day from p_period_month) <> 1 then
    raise exception using errcode = '22023', message = 'The period must be the first day of a valid month.';
  end if;
  if p_configured_day is null or p_configured_day not between 1 and 31 then
    raise exception using errcode = '22023', message = 'The configured day must be between 1 and 31.';
  end if;

  return make_date(
    extract(year from p_period_month)::integer,
    extract(month from p_period_month)::integer,
    least(
      p_configured_day::integer,
      extract(day from (p_period_month + interval '1 month - 1 day'))::integer
    )
  );
end;
$$;


--
-- Name: enforce_card_statement_payment_transaction(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_card_statement_payment_transaction() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if not exists (
    select 1 from public.transactions t
    where t.id = new.transaction_id and t.user_id = new.user_id
      and t.transaction_type = 'CARD_PAYMENT'
      and t.amount_cents = new.amount_cents
      and t.transaction_date = new.payment_date
  ) then
    raise exception using errcode = '23514', message = 'O pagamento deve corresponder a uma transação CARD_PAYMENT do mesmo usuário.';
  end if;
  return new;
end;
$$;


--
-- Name: enforce_investment_transfer_accounts(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_investment_transfer_accounts() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_source_type public.account_type;
  v_destination_type public.account_type;
begin
  if new.transaction_type <> 'INVESTMENT_TRANSFER' then return new; end if;

  select a.account_type into v_source_type from public.accounts a
  where a.user_id = new.user_id and a.id = new.source_account_id and a.is_active and a.archived_at is null
  for share;
  select a.account_type into v_destination_type from public.accounts a
  where a.user_id = new.user_id and a.id = new.destination_account_id and a.is_active and a.archived_at is null
  for share;

  if v_source_type is null or v_destination_type is null then
    raise exception using errcode = '23503', message = 'As contas do movimento devem pertencer ao usuário e estar ativas.';
  end if;
  if not (
    (v_source_type = 'INVESTMENT' and v_destination_type in ('CHECKING', 'DIGITAL'))
    or (v_source_type in ('CHECKING', 'DIGITAL') and v_destination_type = 'INVESTMENT')
  ) then
    raise exception using errcode = '23514', message = 'Movimento de investimento deve ligar uma conta INVESTMENT a uma conta CHECKING ou DIGITAL.';
  end if;
  return new;
end;
$$;


--
-- Name: generate_budget_periods(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_budget_periods(p_period_month date) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_inserted integer;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'É necessário estar autenticado.';
  end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then
    raise exception using errcode = '22023', message = 'A competência precisa ser o primeiro dia de um mês válido.';
  end if;

  insert into public.budget_periods (user_id, budget_id, period_month, reserved_amount_cents)
  select b.user_id, b.id, generated.period_month::date, b.monthly_amount_cents
  from public.budgets b
  cross join lateral generate_series(
    date_trunc('month', b.starts_on)::timestamp,
    p_period_month::timestamp,
    interval '1 month'
  ) as generated(period_month)
  where b.user_id = v_user_id
    and b.is_active
    and b.archived_at is null
    and (b.ends_on is null or generated.period_month::date <= date_trunc('month', b.ends_on)::date)
  order by generated.period_month, b.id
  on conflict (budget_id, period_month) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;


--
-- Name: generate_fixed_bill_occurrences(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_fixed_bill_occurrences(p_period_month date) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_inserted integer; begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Authentication is required.'; end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then raise exception using errcode = '22023', message = 'The period must be the first day of a valid month.'; end if;
  insert into public.fixed_bill_occurrences(user_id, fixed_bill_id, period_month, reserved_amount_cents, status, name_snapshot, category_id_snapshot)
  select b.user_id, b.id, p_period_month, b.estimated_amount_cents, 'PENDING'::public.bill_occurrence_status, b.name, b.category_id
  from public.fixed_bills b
  where b.user_id = v_user_id and b.is_active and b.archived_at is null
    and date_trunc('month', b.starts_on)::date <= p_period_month
    and case when b.expected_day is null then b.ends_on is null or p_period_month <= date_trunc('month', b.ends_on)::date
      else public.effective_monthly_date(p_period_month, b.expected_day) >= b.starts_on
        and (b.ends_on is null or public.effective_monthly_date(p_period_month, b.expected_day) <= b.ends_on) end
  on conflict (fixed_bill_id, period_month) do nothing;
  get diagnostics v_inserted = row_count; return v_inserted;
end; $$;


--
-- Name: generate_recurring_income_occurrences(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.generate_recurring_income_occurrences(p_period_month date) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_inserted integer; begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Authentication is required.'; end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then raise exception using errcode = '22023', message = 'The period must be the first day of a valid month.'; end if;
  insert into public.recurring_income_occurrences(user_id, recurring_income_id, period_month, expected_date, expected_amount_cents, income_source_id, name_snapshot, description_snapshot, work_name_snapshot, destination_account_id_snapshot, status)
  select i.user_id, i.id, g.period_month::date, r.expected_date, i.amount_cents, i.income_source_id, i.name, i.description, i.work_name, i.destination_account_id, 'EXPECTED'::public.recurring_income_status
  from public.recurring_incomes i
  cross join lateral generate_series(date_trunc('month', i.starts_on)::timestamp, p_period_month::timestamp, interval '1 month') g(period_month)
  cross join lateral public.resolve_monthly_recurrence(g.period_month::date, i.starts_on, i.ends_on, i.expected_day) r
  where i.user_id = v_user_id and i.is_active and i.archived_at is null and r.is_eligible
  order by g.period_month, i.id on conflict (recurring_income_id, period_month) do nothing;
  get diagnostics v_inserted = row_count; return v_inserted;
end; $$;


--
-- Name: get_budget_period_usage(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_budget_period_usage(p_period_month date) RETURNS TABLE(budget_period_id uuid, used_amount_cents bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select bp.id,
    coalesce(sum(case when t.id is not null then t.amount_cents else p.total_amount_cents end),0)::bigint
  from public.budget_periods bp
  left join public.budget_transaction_links l on l.user_id=bp.user_id and l.budget_period_id=bp.id and l.cancelled_at is null
  left join public.transactions t on t.user_id=l.user_id and t.id=l.transaction_id and t.transaction_type='EXPENSE' and t.cancelled_at is null
  left join public.credit_purchases p on p.user_id=l.user_id and p.id=l.credit_purchase_id and p.cancelled_at is null
  where bp.user_id=app.current_user_id() and bp.period_month=p_period_month group by bp.id
$$;


--
-- Name: get_card_statement_commitment(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_card_statement_commitment(p_statement_month date) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_total bigint;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_statement_month is null or extract(day from p_statement_month) <> 1 then
    raise exception using errcode = '22023', message = 'A competência deve ser o primeiro dia do mês.';
  end if;

  select coalesce(sum(greatest(coalesce(installments.total_cents, 0) - coalesce(payments.total_cents, 0), 0)), 0)::bigint
    into v_total
  from public.card_statements s
  left join lateral (
    select sum(i.amount_cents) as total_cents
    from public.credit_installments i
    where i.user_id = v_user_id and i.statement_id = s.id
  ) installments on true
  left join lateral (
    select sum(p.amount_cents) as total_cents
    from public.card_statement_payments p
    where p.user_id = v_user_id and p.statement_id = s.id
  ) payments on true
  where s.user_id = v_user_id and s.statement_month = p_statement_month;

  return v_total;
end;
$$;


--
-- Name: get_dashboard_card_installment_breakdown(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_dashboard_card_installment_breakdown(p_period_month date) RETURNS TABLE(essential_cents bigint, non_essential_cents bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then
    raise exception using errcode = '22023', message = 'A competência deve ser o primeiro dia do mês.';
  end if;

  return query
  select
    coalesce(sum(i.amount_cents) filter (where cp.is_essential), 0)::bigint,
    coalesce(sum(i.amount_cents) filter (where not cp.is_essential), 0)::bigint
  from public.credit_installments i
  join public.credit_purchases cp
    on cp.user_id = i.user_id and cp.id = i.credit_purchase_id
  where i.user_id = v_user_id and i.statement_month = p_period_month;
end;
$$;


--
-- Name: get_dashboard_card_installment_expenses(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_dashboard_card_installment_expenses(p_period_month date) RETURNS bigint
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_total bigint;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then
    raise exception using errcode = '22023', message = 'A competência deve ser o primeiro dia do mês.';
  end if;

  select coalesce(sum(i.amount_cents), 0)::bigint
    into v_total
  from public.credit_installments i
  where i.user_id = v_user_id and i.statement_month = p_period_month;

  return v_total;
end;
$$;


--
-- Name: get_dashboard_category_spending(date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_dashboard_category_spending(p_period_month date) RETURNS TABLE(category_id uuid, category_name text, amount_cents bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id();
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  if p_period_month is null or extract(day from p_period_month) <> 1 then raise exception using errcode = '22023', message = 'A competência deve ser o primeiro dia do mês.'; end if;
  return query
  with recognized_spending as (
    select t.category_id, t.amount_cents from public.transactions t
    where t.user_id = v_user_id and t.transaction_type = 'EXPENSE' and t.cancelled_at is null
      and t.transaction_date >= p_period_month and t.transaction_date < (p_period_month + interval '1 month')::date
    union all
    select cp.category_id, i.amount_cents from public.credit_installments i
    join public.credit_purchases cp on cp.user_id = i.user_id and cp.id = i.credit_purchase_id
    where i.user_id = v_user_id and i.statement_month = p_period_month
  )
  select c.id, c.name, sum(rs.amount_cents)::bigint from recognized_spending rs
  join public.categories c on c.id = rs.category_id and c.user_id = v_user_id
  group by c.id, c.name order by sum(rs.amount_cents) desc, c.name, c.id;
end;
$$;


--
-- Name: guard_budget_linked_purchase_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_budget_linked_purchase_update() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if exists (select 1 from public.budget_transaction_links l where l.credit_purchase_id = old.id)
    and (new.user_id <> old.user_id or new.purchase_date <> old.purchase_date
      or new.total_amount_cents <> old.total_amount_cents or new.category_id <> old.category_id) then
    raise exception using errcode = '23514', message = 'Uma compra vinculada a orçamento não pode alterar data, valor, categoria ou proprietário.';
  end if;
  return new;
end;
$$;


--
-- Name: guard_budget_linked_transaction_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_budget_linked_transaction_update() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.budget_transaction_links l
    WHERE l.transaction_id = OLD.id
      AND l.cancelled_at IS NULL
  )
  AND (
    NEW.user_id <> OLD.user_id
    OR NEW.transaction_type <> 'EXPENSE'
    OR NEW.transaction_date <> OLD.transaction_date
    OR NEW.amount_cents <> OLD.amount_cents
    OR NEW.category_id IS DISTINCT FROM OLD.category_id
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Uma despesa vinculada a orçamento não pode alterar tipo, data, valor, categoria ou proprietário.';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: guard_debt_payment_transactions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_debt_payment_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_account_type public.account_type;
begin
  if new.transaction_type <> 'DEBT_PAYMENT' then return new; end if;
  if coalesce(current_setting('app.debt_rpc', true), '') <> 'on' then
    raise exception using errcode = '42501', message = 'Pagamentos de dívida devem usar o fluxo atômico.';
  end if;
  if new.amount_cents is null or new.amount_cents <= 0 then
    raise exception using errcode = '23514', message = 'O valor do pagamento deve ser positivo.';
  end if;
  select a.account_type into v_account_type from public.accounts a
  where a.user_id = new.user_id and a.id = new.source_account_id and a.is_active and a.archived_at is null
  for share;
  if v_account_type is null then
    raise exception using errcode = '23503', message = 'A conta deve pertencer ao usuário e estar ativa.';
  end if;
  if v_account_type not in ('CHECKING', 'DIGITAL', 'CASH') then
    raise exception using errcode = '23514', message = 'Pagamentos de dívida utilizam somente contas líquidas.';
  end if;
  return new;
end;
$$;


--
-- Name: guard_expense_with_reserve_use(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_expense_with_reserve_use() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  v_used_cents bigint;
begin
  select coalesce(sum(m.amount_cents), 0)::bigint into v_used_cents
  from public.reserve_movements m
  where m.user_id = old.user_id
    and m.related_transaction_id = old.id
    and m.movement_type = 'USE'
    and m.cancelled_at is null;

  if v_used_cents > 0 then
    if new.user_id <> old.user_id or new.transaction_type <> 'EXPENSE' then
      raise exception using errcode = '23514', message = 'Uma despesa com USE não pode mudar de proprietário ou tipo.';
    end if;
    if new.amount_cents < v_used_cents then
      raise exception using errcode = '23514', message = 'O valor da despesa não pode ficar abaixo do USE vinculado.';
    end if;
  end if;
  return new;
end;
$$;


--
-- Name: guard_loan_transactions(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_loan_transactions() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_account_type public.account_type;
begin
  if new.transaction_type not in ('LOAN_DISBURSEMENT', 'LOAN_REPAYMENT') then return new; end if;
  if coalesce(current_setting('app.loan_rpc', true), '') <> 'on' then
    raise exception using errcode = '42501', message = 'Operações de empréstimo devem ser registradas pelo fluxo atômico.';
  end if;
  if new.amount_cents is null or new.amount_cents <= 0 then
    raise exception using errcode = '23514', message = 'O valor do empréstimo deve ser positivo.';
  end if;
  if new.transaction_type = 'LOAN_DISBURSEMENT' then
    select a.account_type into v_account_type from public.accounts a
    where a.user_id = new.user_id and a.id = new.source_account_id and a.is_active and a.archived_at is null for share;
  else
    select a.account_type into v_account_type from public.accounts a
    where a.user_id = new.user_id and a.id = new.destination_account_id and a.is_active and a.archived_at is null for share;
  end if;
  if v_account_type is null then
    raise exception using errcode = '23503', message = 'A conta deve pertencer ao usuário e estar ativa.';
  end if;
  if v_account_type not in ('CHECKING', 'DIGITAL', 'CASH') then
    raise exception using errcode = '23514', message = 'Empréstimos utilizam somente contas líquidas.';
  end if;
  return new;
end;
$$;


--
-- Name: link_credit_purchase_to_budget(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.link_credit_purchase_to_budget(p_credit_purchase_id uuid, p_budget_period_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_link_id uuid;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'É necessário estar autenticado.';
  end if;

  perform 1 from public.credit_purchases p
  where p.id = p_credit_purchase_id and p.user_id = v_user_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Compra de cartão não encontrada para este usuário.';
  end if;

  if not exists (
    select 1
    from public.credit_purchases p
    join public.budget_periods bp on bp.id = p_budget_period_id and bp.user_id = p.user_id
    join public.budgets b on b.id = bp.budget_id and b.user_id = bp.user_id
    where p.id = p_credit_purchase_id and p.user_id = v_user_id
      and bp.period_month = date_trunc('month', p.purchase_date)::date
      and b.is_active and b.archived_at is null
      and (b.category_id is null or b.category_id = p.category_id)
      and bp.period_month >= date_trunc('month', b.starts_on)::date
      and (b.ends_on is null or bp.period_month <= date_trunc('month', b.ends_on)::date)
    for share of bp, b
  ) then
    raise exception using errcode = 'P0001', message = 'O período do orçamento não é elegível para esta compra.';
  end if;

  insert into public.budget_transaction_links (user_id, budget_period_id, credit_purchase_id)
  values (v_user_id, p_budget_period_id, p_credit_purchase_id)
  returning id into v_link_id;
  return v_link_id;
end;
$$;


--
-- Name: list_cancelled_credit_purchases(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.list_cancelled_credit_purchases() RETURNS TABLE(purchase_id uuid, description text, cancelled_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  select p.id, p.description, p.cancelled_at
  from public.credit_purchases p
  where p.user_id=app.current_user_id() and p.cancelled_at is not null
  order by p.cancelled_at desc
$$;


--
-- Name: pay_card_statement(uuid, uuid, bigint, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pay_card_statement(p_statement_id uuid, p_source_account_id uuid, p_amount_cents bigint, p_payment_date date) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;


--
-- Name: pay_fixed_bill_occurrence(uuid, bigint, date, uuid, public.payment_method, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pay_fixed_bill_occurrence(p_occurrence_id uuid, p_amount_cents bigint, p_payment_date date, p_source_account_id uuid, p_payment_method public.payment_method, p_is_essential boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: prevent_linking_cancelled_credit_purchase(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_linking_cancelled_credit_purchase() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.credit_purchase_id is not null and exists (
    select 1 from public.credit_purchases p where p.id=new.credit_purchase_id and p.user_id=new.user_id and p.cancelled_at is not null
  ) then raise exception using errcode='23514',message='Compra de cartão cancelada não pode ser vinculada a orçamento.'; end if;
  return new;
end; $$;


--
-- Name: prevent_orphaned_card_payment_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.prevent_orphaned_card_payment_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if exists (select 1 from public.card_statement_payments p where p.transaction_id = old.id)
    and (new.user_id <> old.user_id or new.transaction_type <> 'CARD_PAYMENT'
      or new.amount_cents <> old.amount_cents or new.transaction_date <> old.transaction_date) then
    raise exception using errcode = '23514', message = 'Uma transação vinculada a pagamento de fatura não pode alterar usuário, tipo, valor ou data.';
  end if;
  return new;
end;
$$;


--
-- Name: protect_materialized_fixed_bill_configuration_start(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_materialized_fixed_bill_configuration_start() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.starts_on is distinct from old.starts_on and exists (
    select 1 from public.fixed_bill_occurrences o
    where o.user_id=old.user_id and o.fixed_bill_id=old.id
  ) then
    raise exception using errcode='P0001', message='A data inicial não pode mudar após a primeira ocorrência materializada.';
  end if;
  if old.ends_on is not null and new.ends_on is null then new.ends_on := old.ends_on; end if;
  return new;
end; $$;


--
-- Name: protect_materialized_recurring_configuration_start(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_materialized_recurring_configuration_start() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  if new.starts_on is distinct from old.starts_on and exists (
    select 1 from public.recurring_income_occurrences o
    where o.user_id=old.user_id and o.recurring_income_id=old.id
  ) then
    raise exception using errcode='P0001', message='A data inicial não pode mudar após a primeira ocorrência materializada.';
  end if;
  return new;
end; $$;


--
-- Name: reactivate_reserve(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reactivate_reserve(p_reserve_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Autenticação necessária.';
  end if;
  update public.reserves set is_active = true, archived_at = null
  where id = p_reserve_id and user_id = v_user_id and not is_active;
  if not found then
    raise exception using errcode = 'P0001', message = 'Reserva não encontrada ou já ativa.';
  end if;
end;
$$;


--
-- Name: record_debt_payment(uuid, bigint, date, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_debt_payment(p_debt_id uuid, p_amount_cents bigint, p_payment_date date, p_source_account_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;


--
-- Name: record_loan_repayment(uuid, bigint, date, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.record_loan_repayment(p_loan_receivable_id uuid, p_amount_cents bigint, p_payment_date date, p_destination_account_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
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
$$;


--
-- Name: release_reserve_funds(uuid, bigint, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.release_reserve_funds(p_reserve_id uuid, p_amount_cents bigint, p_movement_date date, p_notes text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_reserve_id uuid;
  v_balance_cents bigint;
  v_balance_after_cents bigint;
  v_movement_id uuid;
  v_movement public.reserve_movements;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception using errcode = '22023', message = 'O valor a liberar deve ser positivo em centavos.'; end if;
  if p_movement_date is null then raise exception using errcode = '22023', message = 'Informe uma data civil válida.'; end if;
  select r.id into v_reserve_id from public.reserves r where r.id = p_reserve_id and r.user_id = v_user_id and r.is_active for update;
  if not found then raise exception using errcode = 'P0001', message = 'Reserva ativa não encontrada para este usuário.'; end if;
  select coalesce(sum(case when m.movement_type = 'ADD' then m.amount_cents else -m.amount_cents end), 0)::bigint
    into v_balance_cents from public.reserve_movements m
    where m.user_id = v_user_id and m.reserve_id = v_reserve_id and m.cancelled_at is null;
  if p_amount_cents > v_balance_cents then raise exception using errcode = 'P0001', message = 'O valor a liberar excede o saldo atual da reserva.'; end if;
  insert into public.reserve_movements(user_id, reserve_id, movement_type, amount_cents, movement_date, notes)
    values (v_user_id, v_reserve_id, 'RELEASE', p_amount_cents, p_movement_date, nullif(btrim(p_notes), '')) returning * into v_movement;
  v_balance_after_cents := v_balance_cents - p_amount_cents;

  -- Log RESERVE_MOVEMENT (RELEASE) creation
  insert into public.financial_change_log (user_id, entity_type, entity_id, action, before_data, after_data, reason)
  values (v_user_id, 'RESERVE_MOVEMENT', v_movement.id, 'CREATE',
    '{}'::jsonb,
    jsonb_build_object('movement', to_jsonb(v_movement), 'movement_type', 'RELEASE', 'balance_after_cents', v_balance_after_cents),
    null
  );

  return jsonb_build_object('movement_id', v_movement.id, 'reserve_id', v_reserve_id, 'movement_type', 'RELEASE', 'amount_cents', p_amount_cents, 'movement_date', p_movement_date, 'balance_after_cents', v_balance_after_cents);
end;
$$;


--
-- Name: require_active_recurring_income_source(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.require_active_recurring_income_source() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.income_source_id is null then
    raise exception using errcode = '23514', message = 'Selecione uma fonte de renda ativa.';
  end if;

  perform 1
  from public.income_sources s
  where s.id = new.income_source_id
    and s.user_id = new.user_id
    and s.is_active
  for share;

  if not found then
    raise exception using errcode = '23503', message = 'A fonte de renda não pertence ao usuário ou não está ativa.';
  end if;

  return new;
end;
$$;


--
-- Name: require_investment_account_type(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.require_investment_account_type() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  perform 1 from public.accounts a
  where a.user_id = new.user_id and a.id = new.account_id and a.account_type = 'INVESTMENT'
  for share;
  if not found then
    raise exception using errcode = '23514', message = 'O investimento deve pertencer a uma conta do tipo INVESTMENT.';
  end if;
  return new;
end;
$$;


--
-- Name: resolve_monthly_recurrence(date, date, date, smallint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.resolve_monthly_recurrence(p_period_month date, p_starts_on date, p_ends_on date, p_expected_day smallint) RETURNS TABLE(is_eligible boolean, expected_date date)
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  v_date date;
  v_starts_month date;
  v_ends_month date;
begin
  if p_period_month is null or extract(day from p_period_month) <> 1
    or p_starts_on is null or (p_ends_on is not null and p_ends_on < p_starts_on)
    or (p_expected_day is not null and p_expected_day not between 1 and 31) then
    raise exception using errcode = '22023', message = 'Invalid monthly recurrence input.';
  end if;

  v_starts_month := make_date(extract(year from p_starts_on)::integer, extract(month from p_starts_on)::integer, 1);
  if p_ends_on is not null then
    v_ends_month := make_date(extract(year from p_ends_on)::integer, extract(month from p_ends_on)::integer, 1);
  end if;

  if p_period_month < v_starts_month then
    return query select false, null::date;
    return;
  end if;

  if p_expected_day is null then
    if p_ends_on is not null and p_period_month > v_ends_month then
      return query select false, null::date;
      return;
    end if;
    return query select true,
      case when p_period_month = v_starts_month then p_starts_on else null::date end;
    return;
  end if;

  v_date := public.effective_monthly_date(p_period_month, p_expected_day);
  if v_date < p_starts_on or (p_ends_on is not null and v_date > p_ends_on) then
    return query select false, null::date;
    return;
  end if;
  return query select true, v_date;
end;
$$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
begin
  new.updated_at = statement_timestamp();
  return new;
end;
$$;


--
-- Name: snapshot_fixed_bill_occurrence_config(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.snapshot_fixed_bill_occurrence_config() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.name_snapshot is null or new.category_id_snapshot is null then
    select b.name, b.category_id into new.name_snapshot, new.category_id_snapshot
    from public.fixed_bills b where b.id=new.fixed_bill_id and b.user_id=new.user_id;
  end if;
  if new.name_snapshot is null or new.category_id_snapshot is null then raise exception using errcode = '23503', message = 'Fixed bill configuration not found for this user.'; end if;
  return new;
end; $$;


--
-- Name: snapshot_recurring_income_occurrence_config(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.snapshot_recurring_income_occurrence_config() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
begin
  if new.name_snapshot is null then
    select i.name, i.description, i.work_name, i.destination_account_id
      into new.name_snapshot, new.description_snapshot, new.work_name_snapshot, new.destination_account_id_snapshot
    from public.recurring_incomes i where i.id=new.recurring_income_id and i.user_id=new.user_id;
  end if;
  if new.name_snapshot is null then raise exception using errcode = '23503', message = 'Recurring income configuration not found for this user.'; end if;
  return new;
end; $$;


--
-- Name: undo_debt_payment(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_debt_payment(p_payment_id uuid, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id(); v_payment public.debt_payments%rowtype; v_transaction public.transactions%rowtype;
  v_after public.transactions%rowtype; v_debt public.debts%rowtype; v_remaining bigint;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select p.* into v_payment from public.debt_payments p where p.id = p_payment_id and p.user_id = v_user_id and p.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Pagamento de dívida não encontrado ou já desfeito.'; end if;
  select d.* into v_debt from public.debts d where d.id = v_payment.debt_id and d.user_id = v_user_id for update;
  select t.* into v_transaction from public.transactions t where t.id = v_payment.transaction_id and t.user_id = v_user_id and t.transaction_type = 'DEBT_PAYMENT' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Lançamento financeiro do pagamento não encontrado.'; end if;
  update public.debt_payments set cancelled_at = statement_timestamp() where id = v_payment.id and user_id = v_user_id;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp() where id = v_transaction.id and user_id = v_user_id returning * into v_after;
  select coalesce(sum(p.amount_cents), 0)::bigint into v_remaining from public.debt_payments p where p.user_id = v_user_id and p.debt_id = v_debt.id and p.cancelled_at is null;
  update public.debts set status = case when v_remaining = 0 then 'OPEN'::public.debt_status when v_remaining >= original_amount_cents then 'PAID'::public.debt_status else 'PARTIALLY_PAID'::public.debt_status end, updated_at = statement_timestamp()
    where id = v_debt.id and user_id = v_user_id;
  insert into public.financial_change_log(user_id, entity_type, entity_id, action, before_data, after_data, reason)
    values (v_user_id, 'DEBT_PAYMENT', v_payment.id, 'UNDO', jsonb_build_object('payment', to_jsonb(v_payment), 'transaction', to_jsonb(v_transaction), 'debt_status', v_debt.status), jsonb_build_object('payment_cancelled_at', statement_timestamp(), 'transaction', to_jsonb(v_after), 'debt_status', case when v_remaining = 0 then 'OPEN' when v_remaining >= v_debt.original_amount_cents then 'PAID' else 'PARTIALLY_PAID' end), nullif(btrim(p_reason), ''));
  return v_payment.id;
end; $$;


--
-- Name: undo_fixed_bill_payment(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_fixed_bill_payment(p_occurrence_id uuid, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_occurrence public.fixed_bill_occurrences%rowtype;
  v_before public.transactions%rowtype;
  v_after public.transactions%rowtype;
  v_related jsonb;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select o.* into v_occurrence from public.fixed_bill_occurrences o
    where o.id = p_occurrence_id and o.user_id = v_user_id for update;
  if not found or v_occurrence.status <> 'PAID' or v_occurrence.payment_transaction_id is null then
    raise exception using errcode = 'P0001', message = 'Pagamento de conta fixa não encontrado ou já desfeito.';
  end if;
  select t.* into v_before from public.transactions t
    where t.id = v_occurrence.payment_transaction_id and t.user_id = v_user_id
      and t.transaction_type = 'EXPENSE' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Lançamento do pagamento não encontrado ou já cancelado.'; end if;
  v_related := jsonb_build_object(
    'occurrence', to_jsonb(v_occurrence), 'transaction', to_jsonb(v_before),
    'reserve_uses', coalesce((select jsonb_agg(to_jsonb(m)) from public.reserve_movements m where m.user_id = v_user_id and m.related_transaction_id = v_before.id and m.cancelled_at is null), '[]'::jsonb),
    'budget_links', coalesce((select jsonb_agg(to_jsonb(l)) from public.budget_transaction_links l where l.user_id = v_user_id and l.transaction_id = v_before.id and l.cancelled_at is null), '[]'::jsonb)
  );
  update public.reserve_movements set cancelled_at = statement_timestamp()
    where user_id = v_user_id and related_transaction_id = v_before.id and movement_type = 'USE' and cancelled_at is null;
  update public.budget_transaction_links set cancelled_at = statement_timestamp()
    where user_id = v_user_id and transaction_id = v_before.id and cancelled_at is null;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp()
    where id = v_before.id and user_id = v_user_id returning * into v_after;
  update public.fixed_bill_occurrences set status = 'PENDING', actual_amount_cents = null,
    payment_transaction_id = null, paid_at = null, updated_at = statement_timestamp()
    where id = v_occurrence.id and user_id = v_user_id;
  insert into public.financial_change_log(user_id, entity_type, entity_id, action, before_data, after_data, reason)
    values (v_user_id, 'FIXED_BILL_PAYMENT', v_occurrence.id, 'UNDO', v_related,
      jsonb_build_object('occurrence_status', 'PENDING', 'transaction', to_jsonb(v_after)), nullif(btrim(p_reason), ''));
  return v_before.id;
end;
$$;


--
-- Name: undo_loan_repayment(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_loan_repayment(p_repayment_id uuid, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id(); v_payment public.loan_repayments%rowtype; v_transaction public.transactions%rowtype;
  v_after public.transactions%rowtype; v_loan public.loan_receivables%rowtype; v_remaining bigint;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select p.* into v_payment from public.loan_repayments p where p.id = p_repayment_id and p.user_id = v_user_id and p.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Devolução de empréstimo não encontrada ou já desfeita.'; end if;
  select l.* into v_loan from public.loan_receivables l where l.id = v_payment.loan_receivable_id and l.user_id = v_user_id for update;
  select t.* into v_transaction from public.transactions t where t.id = v_payment.transaction_id and t.user_id = v_user_id and t.transaction_type = 'LOAN_REPAYMENT' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Lançamento financeiro da devolução não encontrado.'; end if;
  update public.loan_repayments set cancelled_at = statement_timestamp() where id = v_payment.id and user_id = v_user_id;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp() where id = v_transaction.id and user_id = v_user_id returning * into v_after;
  select coalesce(sum(p.amount_cents), 0)::bigint into v_remaining from public.loan_repayments p where p.user_id = v_user_id and p.loan_receivable_id = v_loan.id and p.cancelled_at is null;
  update public.loan_receivables set status = case when v_remaining = 0 then 'OPEN'::public.loan_status when v_remaining >= original_amount_cents then 'PAID'::public.loan_status else 'PARTIALLY_PAID'::public.loan_status end, updated_at = statement_timestamp()
    where id = v_loan.id and user_id = v_user_id;
  insert into public.financial_change_log(user_id, entity_type, entity_id, action, before_data, after_data, reason)
    values (v_user_id, 'LOAN_REPAYMENT', v_payment.id, 'UNDO', jsonb_build_object('repayment', to_jsonb(v_payment), 'transaction', to_jsonb(v_transaction), 'loan_status', v_loan.status), jsonb_build_object('repayment_cancelled_at', statement_timestamp(), 'transaction', to_jsonb(v_after), 'loan_status', case when v_remaining = 0 then 'OPEN' when v_remaining >= v_loan.original_amount_cents then 'PAID' else 'PARTIALLY_PAID' end), nullif(btrim(p_reason), ''));
  return v_payment.id;
end; $$;


--
-- Name: undo_recurring_income_receipt(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.undo_recurring_income_receipt(p_occurrence_id uuid, p_reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_occurrence public.recurring_income_occurrences%rowtype;
  v_before public.transactions%rowtype;
  v_after public.transactions%rowtype;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  select o.* into v_occurrence from public.recurring_income_occurrences o
    where o.id = p_occurrence_id and o.user_id = v_user_id for update;
  if not found or v_occurrence.status <> 'RECEIVED' or v_occurrence.received_transaction_id is null then
    raise exception using errcode = 'P0001', message = 'Recebimento recorrente não encontrado ou já desfeito.';
  end if;
  select t.* into v_before from public.transactions t
    where t.id = v_occurrence.received_transaction_id and t.user_id = v_user_id
      and t.transaction_type = 'INCOME' and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Lançamento de receita não encontrado ou já cancelado.'; end if;
  update public.transactions set cancelled_at = statement_timestamp(), updated_at = statement_timestamp()
    where id = v_before.id and user_id = v_user_id returning * into v_after;
  update public.recurring_income_occurrences set status = 'EXPECTED', received_transaction_id = null,
    received_at = null, updated_at = statement_timestamp()
    where id = v_occurrence.id and user_id = v_user_id;
  insert into public.financial_change_log(user_id, entity_type, entity_id, action, before_data, after_data, reason)
    values (v_user_id, 'RECURRING_INCOME_RECEIPT', v_occurrence.id, 'UNDO',
      jsonb_build_object('occurrence', to_jsonb(v_occurrence), 'transaction', to_jsonb(v_before)),
      jsonb_build_object('occurrence_status', 'EXPECTED', 'transaction', to_jsonb(v_after)), nullif(btrim(p_reason), ''));
  return v_before.id;
end;
$$;


--
-- Name: credit_purchases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.credit_purchases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    card_id uuid NOT NULL,
    purchase_date date NOT NULL,
    description text NOT NULL,
    total_amount_cents bigint NOT NULL,
    category_id uuid NOT NULL,
    is_essential boolean NOT NULL,
    installment_count integer NOT NULL,
    first_statement_month date NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    tracking_start_installment integer DEFAULT 1 NOT NULL,
    cancelled_at timestamp with time zone,
    CONSTRAINT credit_purchases_amount_safe CHECK (((total_amount_cents >= 1) AND (total_amount_cents <= '9007199254740991'::bigint))),
    CONSTRAINT credit_purchases_description_not_blank CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT credit_purchases_first_month_start CHECK ((EXTRACT(day FROM first_statement_month) = (1)::numeric)),
    CONSTRAINT credit_purchases_installment_count_within_total CHECK (((installment_count)::bigint <= total_amount_cents)),
    CONSTRAINT credit_purchases_installments_positive CHECK ((installment_count > 0)),
    CONSTRAINT credit_purchases_total_positive CHECK ((total_amount_cents > 0)),
    CONSTRAINT credit_purchases_tracking_start_valid CHECK (((tracking_start_installment >= 1) AND (tracking_start_installment <= installment_count)))
);


--
-- Name: update_credit_purchase_details(uuid, text, text, uuid, boolean, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_credit_purchase_details(p_purchase_id uuid, p_description text, p_notes text, p_category_id uuid, p_is_essential boolean, p_reason text DEFAULT NULL::text) RETURNS public.credit_purchases
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid:=app.current_user_id(); v_before public.credit_purchases%rowtype; v_after public.credit_purchases%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501',message='Autenticação necessária.'; end if;
  if nullif(btrim(p_description),'') is null or p_category_id is null or p_is_essential is null then
    raise exception using errcode='22023',message='Informe descrição, categoria e essencialidade válidas.';
  end if;
  select * into v_before from public.credit_purchases where id=p_purchase_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001',message='card_purchase_not_found'; end if;
  update public.credit_purchases set description=btrim(p_description),notes=nullif(btrim(p_notes),''),category_id=p_category_id,is_essential=p_is_essential
    where id=p_purchase_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'CREDIT_PURCHASE',p_purchase_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return v_after;
end; $$;


--
-- Name: fixed_bills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fixed_bills (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    category_id uuid NOT NULL,
    estimated_amount_cents bigint NOT NULL,
    expected_day smallint,
    is_active boolean DEFAULT true NOT NULL,
    starts_on date NOT NULL,
    ends_on date,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT fixed_bills_ends_after_starts CHECK (((ends_on IS NULL) OR (ends_on >= starts_on))),
    CONSTRAINT fixed_bills_estimated_amount_positive CHECK (((estimated_amount_cents >= 1) AND (estimated_amount_cents <= '9007199254740991'::bigint))),
    CONSTRAINT fixed_bills_expected_day_valid CHECK (((expected_day IS NULL) OR ((expected_day >= 1) AND (expected_day <= 31)))),
    CONSTRAINT fixed_bills_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: update_fixed_bill_configuration(uuid, text, uuid, bigint, smallint, date, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_fixed_bill_configuration(p_id uuid, p_name text, p_category_id uuid, p_estimated_amount_cents bigint, p_expected_day smallint, p_starts_on date, p_ends_on date, p_reason text DEFAULT NULL::text) RETURNS public.fixed_bills
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.fixed_bills%rowtype; v_after public.fixed_bills%rowtype; v_month date;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  if p_name is null or btrim(p_name)='' or p_category_id is null or p_estimated_amount_cents is null or p_estimated_amount_cents not between 1 and 9007199254740991 or p_starts_on is null or (p_expected_day is not null and p_expected_day not between 1 and 31) or (p_ends_on is not null and p_ends_on < p_starts_on) then raise exception using errcode = '22023', message = 'Confira os dados da conta recorrente.'; end if;
  select b.* into v_before from public.fixed_bills b where b.id=p_id and b.user_id=v_user_id and b.archived_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Conta recorrente não encontrada.'; end if;
  if not exists(select 1 from public.categories c where c.id=p_category_id and c.user_id=v_user_id and c.is_active and c.archived_at is null) then raise exception using errcode = '23503', message = 'Selecione uma categoria ativa deste usuário.'; end if;
  select date_trunc('month', (statement_timestamp() at time zone p.timezone))::date into v_month from public.profiles p where p.user_id=v_user_id;
  if v_month is null then raise exception using errcode = 'P0001', message = 'Timezone do usuário não encontrado.'; end if;
  perform public.generate_fixed_bill_occurrences(v_month);
  update public.fixed_bills set name=btrim(p_name), category_id=p_category_id, estimated_amount_cents=p_estimated_amount_cents,
    expected_day=p_expected_day, starts_on=p_starts_on, ends_on=p_ends_on
  where id=p_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason) values(v_user_id,'FIXED_BILL_CONFIG',p_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return v_after;
end; $$;


--
-- Name: investment_valuations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investment_valuations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    investment_id uuid NOT NULL,
    valuation_date date NOT NULL,
    observed_balance_cents bigint NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    cancelled_at timestamp with time zone,
    CONSTRAINT investment_valuations_observed_balance_safe CHECK (((observed_balance_cents >= '-9007199254740991'::bigint) AND (observed_balance_cents <= '9007199254740991'::bigint)))
);


--
-- Name: update_investment_valuation(uuid, date, bigint, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_investment_valuation(p_valuation_id uuid, p_valuation_date date, p_observed_balance_cents bigint, p_notes text DEFAULT NULL::text, p_reason text DEFAULT NULL::text) RETURNS public.investment_valuations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.investment_valuations%rowtype; v_after public.investment_valuations%rowtype;
begin
  if v_user_id is null then raise exception using errcode='42501', message='Autenticação necessária.'; end if;
  if p_valuation_date is null or p_observed_balance_cents is null or p_observed_balance_cents not between -9007199254740991 and 9007199254740991 then
    raise exception using errcode='22023', message='Informe uma data e um valor de avaliação válidos.';
  end if;
  select * into v_before from public.investment_valuations where id=p_valuation_id and user_id=v_user_id and cancelled_at is null for update;
  if not found then raise exception using errcode='P0001', message='Avaliação não encontrada.'; end if;
  update public.investment_valuations set valuation_date=p_valuation_date, observed_balance_cents=p_observed_balance_cents, notes=nullif(btrim(p_notes), '')
    where id=p_valuation_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id,entity_type,entity_id,action,before_data,after_data,reason)
    values(v_user_id,'INVESTMENT_VALUATION',p_valuation_id,'UPDATE',to_jsonb(v_before),to_jsonb(v_after),nullif(btrim(p_reason),''));
  return v_after;
end; $$;


--
-- Name: recurring_incomes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recurring_incomes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    amount_cents bigint NOT NULL,
    source_name text,
    work_name text,
    expected_day smallint,
    destination_account_id uuid,
    starts_on date NOT NULL,
    ends_on date,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    income_source_id uuid,
    CONSTRAINT recurring_incomes_amount_positive CHECK ((amount_cents > 0)),
    CONSTRAINT recurring_incomes_amount_safe_integer CHECK ((amount_cents <= '9007199254740991'::bigint)),
    CONSTRAINT recurring_incomes_expected_day_valid CHECK (((expected_day >= 1) AND (expected_day <= 31))),
    CONSTRAINT recurring_incomes_name_not_blank CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT recurring_incomes_valid_period CHECK (((ends_on IS NULL) OR (ends_on >= starts_on)))
);


--
-- Name: update_recurring_income_configuration(uuid, text, text, bigint, uuid, text, smallint, uuid, date, date, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_recurring_income_configuration(p_id uuid, p_name text, p_description text, p_amount_cents bigint, p_income_source_id uuid, p_work_name text, p_expected_day smallint, p_destination_account_id uuid, p_starts_on date, p_ends_on date, p_reason text DEFAULT NULL::text) RETURNS public.recurring_incomes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare v_user_id uuid := app.current_user_id(); v_before public.recurring_incomes%rowtype; v_after public.recurring_incomes%rowtype; v_month date;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'Autenticação necessária.'; end if;
  if p_name is null or btrim(p_name) = '' or p_amount_cents is null or p_amount_cents not between 1 and 9007199254740991 or p_starts_on is null or (p_expected_day is not null and p_expected_day not between 1 and 31) or (p_ends_on is not null and p_ends_on < p_starts_on) then
    raise exception using errcode = '22023', message = 'Confira os dados da configuração recorrente.';
  end if;
  select i.* into v_before from public.recurring_incomes i where i.id = p_id and i.user_id = v_user_id and i.archived_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Configuração não encontrada.'; end if;
  if not exists(select 1 from public.income_sources s where s.id = p_income_source_id and s.user_id = v_user_id and s.is_active) then raise exception using errcode = '23503', message = 'Selecione uma fonte de renda ativa deste usuário.'; end if;
  if p_destination_account_id is not null and not exists(select 1 from public.accounts a where a.id = p_destination_account_id and a.user_id = v_user_id and a.is_active and a.archived_at is null) then raise exception using errcode = '23503', message = 'Selecione uma conta ativa deste usuário.'; end if;
  select date_trunc('month', (statement_timestamp() at time zone p.timezone))::date into v_month from public.profiles p where p.user_id = v_user_id;
  if v_month is null then raise exception using errcode = 'P0001', message = 'Timezone do usuário não encontrado.'; end if;
  perform public.generate_recurring_income_occurrences(v_month);
  update public.recurring_incomes set name=btrim(p_name), description=nullif(btrim(p_description), ''), amount_cents=p_amount_cents,
    income_source_id=p_income_source_id, work_name=nullif(btrim(p_work_name), ''), expected_day=p_expected_day,
    destination_account_id=p_destination_account_id, starts_on=p_starts_on, ends_on=p_ends_on
  where id=p_id and user_id=v_user_id returning * into v_after;
  insert into public.financial_change_log(user_id, entity_type, entity_id, action, before_data, after_data, reason)
    values(v_user_id, 'RECURRING_INCOME_CONFIG', p_id, 'UPDATE', to_jsonb(v_before), to_jsonb(v_after), nullif(btrim(p_reason), ''));
  return v_after;
end; $$;


--
-- Name: use_reserve_for_expense(uuid, uuid, bigint); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.use_reserve_for_expense(p_transaction_id uuid, p_reserve_id uuid, p_amount_cents bigint) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_user_id uuid := app.current_user_id();
  v_reserve_id uuid;
  v_reserve_balance_cents bigint;
  v_expense public.transactions%rowtype;
  v_movement_id uuid;
begin
  if v_user_id is null then raise exception using errcode = '42501', message = 'É necessário estar autenticado.'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception using errcode = '22023', message = 'O valor utilizado deve ser um inteiro positivo em centavos.'; end if;
  select r.id into v_reserve_id from public.reserves r where r.id = p_reserve_id and r.user_id = v_user_id and r.is_active for update;
  if not found then raise exception using errcode = 'P0001', message = 'Reserva ativa não encontrada para este usuário.'; end if;
  select t.* into v_expense from public.transactions t where t.id = p_transaction_id and t.user_id = v_user_id and t.cancelled_at is null for update;
  if not found then raise exception using errcode = 'P0001', message = 'Despesa não encontrada ou cancelada para este usuário.'; end if;
  if v_expense.transaction_type <> 'EXPENSE' then raise exception using errcode = '22023', message = 'USE precisa referenciar uma transação EXPENSE.'; end if;
  if p_amount_cents > v_expense.amount_cents then raise exception using errcode = '22023', message = 'O valor utilizado não pode exceder o valor da despesa.'; end if;
  select coalesce(sum(case when m.movement_type = 'ADD' then m.amount_cents else -m.amount_cents end), 0)::bigint
    into v_reserve_balance_cents from public.reserve_movements m
    where m.user_id = v_user_id and m.reserve_id = v_reserve_id and m.cancelled_at is null;
  if p_amount_cents > v_reserve_balance_cents then raise exception using errcode = 'P0001', message = 'O valor utilizado excede o saldo atual da reserva.'; end if;
  insert into public.reserve_movements(user_id, reserve_id, movement_type, amount_cents, movement_date, related_transaction_id)
    values (v_user_id, v_reserve_id, 'USE', p_amount_cents, v_expense.transaction_date, v_expense.id) returning id into v_movement_id;
  return v_movement_id;
end; $$;


--
-- Name: validate_budget_transaction_link(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_budget_transaction_link() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    AS $$
declare
  v_source_date date;
  v_category_id uuid;
  v_source_type public.transaction_type;
begin
  if new.transaction_id is not null then
    select t.transaction_date, t.category_id, t.transaction_type
      into v_source_date, v_category_id, v_source_type
    from public.transactions t
    where t.id = new.transaction_id and t.user_id = new.user_id;
    if not found or v_source_type <> 'EXPENSE' then
      raise exception using errcode = '23514', message = 'O vínculo de orçamento deve apontar para uma despesa do mesmo usuário.';
    end if;
  else
    select p.purchase_date, p.category_id
      into v_source_date, v_category_id
    from public.credit_purchases p
    where p.id = new.credit_purchase_id and p.user_id = new.user_id;
    if not found then
      raise exception using errcode = '23514', message = 'O vínculo deve apontar para uma compra de cartão do mesmo usuário.';
    end if;
  end if;

  if not exists (
    select 1
    from public.budget_periods bp
    join public.budgets b on b.user_id = bp.user_id and b.id = bp.budget_id
    where bp.id = new.budget_period_id and bp.user_id = new.user_id
      and bp.period_month = date_trunc('month', v_source_date)::date
      and b.is_active and b.archived_at is null
      and (b.category_id is null or b.category_id = v_category_id)
      and bp.period_month >= date_trunc('month', b.starts_on)::date
      and (b.ends_on is null or bp.period_month <= date_trunc('month', b.ends_on)::date)
  ) then
    raise exception using errcode = '23514', message = 'O período do orçamento não é elegível para a despesa ou compra.';
  end if;
  return new;
end;
$$;


--
-- Name: validate_reserve_replay(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_reserve_replay() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO ''
    AS $$
declare v_reserve_id uuid; v_user_id uuid;
begin
  v_reserve_id := coalesce(new.reserve_id, old.reserve_id);
  v_user_id := coalesce(new.user_id, old.user_id);
  if exists (
    select 1 from (
      select sum(case when m.movement_type='ADD' then m.amount_cents else -m.amount_cents end)
        over (order by m.movement_date, m.created_at, m.id rows between unbounded preceding and current row) as balance_cents
      from public.reserve_movements m
      where m.user_id=v_user_id and m.reserve_id=v_reserve_id and m.cancelled_at is null
    ) replay where replay.balance_cents < 0
  ) then raise exception using errcode='23514', message='A alteração deixaria saldo histórico negativo na reserva.'; end if;
  return null;
end; $$;


--
-- Name: validate_reserve_use_movement(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_reserve_use_movement() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
declare
  v_transaction_type public.transaction_type;
  v_expense_amount_cents bigint;
begin
  if new.movement_type <> 'USE' then
    return new;
  end if;

  select t.transaction_type, t.amount_cents
    into v_transaction_type, v_expense_amount_cents
  from public.transactions t
  where t.user_id = new.user_id and t.id = new.related_transaction_id;

  if not found then
    raise exception using errcode = '23503', message = 'A despesa relacionada não pertence a este usuário.';
  end if;
  if v_transaction_type <> 'EXPENSE' then
    raise exception using errcode = '23514', message = 'USE precisa referenciar uma transação EXPENSE.';
  end if;
  if new.amount_cents > v_expense_amount_cents then
    raise exception using errcode = '23514', message = 'O valor utilizado não pode exceder o valor da despesa.';
  end if;
  return new;
end;
$$;


--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    institution_name text,
    account_type public.account_type NOT NULL,
    initial_balance_cents bigint DEFAULT 0 NOT NULL,
    initial_balance_date date NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT accounts_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: api_idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_idempotency_keys (
    user_id uuid NOT NULL,
    operation_id text NOT NULL,
    key_hash character(64) NOT NULL,
    request_hash_version smallint DEFAULT 1 NOT NULL,
    request_hash character(64) NOT NULL,
    response_status smallint,
    response_body text,
    response_has_body boolean,
    completed_at timestamp with time zone,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT api_idempotency_completion_consistent CHECK ((((completed_at IS NULL) AND (expires_at IS NULL) AND (response_status IS NULL) AND (response_has_body IS NULL) AND (response_body IS NULL)) OR ((completed_at IS NOT NULL) AND (expires_at = (completed_at + '24:00:00'::interval)) AND ((response_status >= 200) AND (response_status <= 299)) AND (response_has_body IS NOT NULL) AND ((response_has_body AND (response_body IS NOT NULL)) OR ((NOT response_has_body) AND (response_body IS NULL)))))),
    CONSTRAINT api_idempotency_keys_key_hash_check CHECK ((key_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT api_idempotency_keys_operation_id_check CHECK ((btrim(operation_id) <> ''::text)),
    CONSTRAINT api_idempotency_keys_request_hash_check CHECK ((request_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT api_idempotency_keys_request_hash_version_check CHECK ((request_hash_version = 1))
);


--
-- Name: api_rate_limit_buckets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_rate_limit_buckets (
    bucket_key character(64) NOT NULL,
    window_started_at timestamp with time zone NOT NULL,
    request_count integer NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT api_rate_limit_buckets_bucket_key_check CHECK ((bucket_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT api_rate_limit_buckets_request_count_check CHECK ((request_count > 0))
);


--
-- Name: api_refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_refresh_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    family_id uuid NOT NULL,
    token_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    replaced_by_hash text,
    CONSTRAINT api_refresh_tokens_hash_sha256 CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text))
);


--
-- Name: app_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_users (
    id uuid NOT NULL,
    email text NOT NULL,
    password_hash text,
    email_confirmed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


--
-- Name: budget_periods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.budget_periods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    budget_id uuid NOT NULL,
    period_month date NOT NULL,
    reserved_amount_cents bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT budget_periods_first_day CHECK ((EXTRACT(day FROM period_month) = (1)::numeric)),
    CONSTRAINT budget_periods_reserved_amount_safe CHECK (((reserved_amount_cents >= 1) AND (reserved_amount_cents <= '9007199254740991'::bigint)))
);


--
-- Name: budget_transaction_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.budget_transaction_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    budget_period_id uuid NOT NULL,
    transaction_id uuid,
    credit_purchase_id uuid,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    cancelled_at timestamp with time zone,
    CONSTRAINT budget_transaction_links_one_source CHECK ((((transaction_id IS NOT NULL) AND (credit_purchase_id IS NULL)) OR ((transaction_id IS NULL) AND (credit_purchase_id IS NOT NULL))))
);


--
-- Name: budgets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.budgets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    category_id uuid,
    monthly_amount_cents bigint NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    starts_on date NOT NULL,
    ends_on date,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT budgets_ends_after_starts CHECK (((ends_on IS NULL) OR (ends_on >= starts_on))),
    CONSTRAINT budgets_monthly_amount_safe_positive CHECK (((monthly_amount_cents >= 1) AND (monthly_amount_cents <= '9007199254740991'::bigint))),
    CONSTRAINT budgets_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: card_statement_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.card_statement_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    statement_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    payment_date date NOT NULL,
    amount_cents bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT card_statement_payments_amount_positive CHECK ((amount_cents > 0))
);


--
-- Name: card_statements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.card_statements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    card_id uuid NOT NULL,
    statement_month date NOT NULL,
    closing_date date NOT NULL,
    due_date date NOT NULL,
    status public.statement_status DEFAULT 'OPEN'::public.statement_status NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT card_statements_month_start CHECK ((EXTRACT(day FROM statement_month) = (1)::numeric))
);


--
-- Name: cards; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cards (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    institution_name text,
    closing_day smallint NOT NULL,
    due_day smallint NOT NULL,
    credit_limit_cents bigint,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT cards_closing_day_valid CHECK (((closing_day >= 1) AND (closing_day <= 31))),
    CONSTRAINT cards_credit_limit_positive CHECK (((credit_limit_cents IS NULL) OR (credit_limit_cents > 0))),
    CONSTRAINT cards_due_day_valid CHECK (((due_day >= 1) AND (due_day <= 31))),
    CONSTRAINT cards_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT categories_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: credit_installments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.credit_installments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    credit_purchase_id uuid NOT NULL,
    card_id uuid NOT NULL,
    installment_number integer NOT NULL,
    installment_count integer NOT NULL,
    amount_cents bigint NOT NULL,
    statement_month date NOT NULL,
    statement_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT credit_installments_amount_positive CHECK ((amount_cents > 0)),
    CONSTRAINT credit_installments_count_positive CHECK ((installment_count > 0)),
    CONSTRAINT credit_installments_month_start CHECK ((EXTRACT(day FROM statement_month) = (1)::numeric)),
    CONSTRAINT credit_installments_number_valid CHECK (((installment_number >= 1) AND (installment_number <= installment_count)))
);


--
-- Name: debt_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.debt_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    debt_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    payment_date date NOT NULL,
    amount_cents bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    cancelled_at timestamp with time zone,
    CONSTRAINT debt_payments_amount_positive CHECK (((amount_cents >= 1) AND (amount_cents <= '9007199254740991'::bigint)))
);


--
-- Name: debts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.debts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    creditor_name text NOT NULL,
    description text NOT NULL,
    debt_date date NOT NULL,
    original_amount_cents bigint NOT NULL,
    expected_payment_date date,
    status public.debt_status DEFAULT 'OPEN'::public.debt_status NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT debts_creditor_name_not_blank CHECK ((btrim(creditor_name) <> ''::text)),
    CONSTRAINT debts_description_not_blank CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT debts_original_amount_positive CHECK (((original_amount_cents >= 1) AND (original_amount_cents <= '9007199254740991'::bigint)))
);


--
-- Name: financial_change_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.financial_change_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid NOT NULL,
    action text NOT NULL,
    before_data jsonb,
    after_data jsonb,
    reason text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT financial_change_log_action_check CHECK ((action = ANY (ARRAY['CREATE'::text, 'UPDATE'::text, 'CANCEL'::text, 'UNDO'::text, 'DELETE'::text, 'RESTORE'::text]))),
    CONSTRAINT financial_change_log_entity_type_check CHECK ((btrim(entity_type) <> ''::text))
);


--
-- Name: financial_months; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.financial_months (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    period_month date NOT NULL,
    initialized_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT financial_months_period_month_start CHECK ((EXTRACT(day FROM period_month) = (1)::numeric))
);


--
-- Name: fixed_bill_occurrences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fixed_bill_occurrences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    fixed_bill_id uuid NOT NULL,
    period_month date NOT NULL,
    reserved_amount_cents bigint NOT NULL,
    actual_amount_cents bigint,
    status public.bill_occurrence_status DEFAULT 'PENDING'::public.bill_occurrence_status NOT NULL,
    payment_transaction_id uuid,
    paid_at date,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    name_snapshot text NOT NULL,
    category_id_snapshot uuid NOT NULL,
    CONSTRAINT fixed_bill_occurrences_actual_amount_safe CHECK (((actual_amount_cents IS NULL) OR ((actual_amount_cents >= 1) AND (actual_amount_cents <= '9007199254740991'::bigint)))),
    CONSTRAINT fixed_bill_occurrences_payment_state_consistent CHECK ((((status = 'PENDING'::public.bill_occurrence_status) AND (actual_amount_cents IS NULL) AND (payment_transaction_id IS NULL) AND (paid_at IS NULL)) OR ((status = 'PAID'::public.bill_occurrence_status) AND (actual_amount_cents IS NOT NULL) AND (payment_transaction_id IS NOT NULL) AND (paid_at IS NOT NULL)) OR (status = 'CANCELLED'::public.bill_occurrence_status))),
    CONSTRAINT fixed_bill_occurrences_period_month_first CHECK ((EXTRACT(day FROM period_month) = (1)::numeric)),
    CONSTRAINT fixed_bill_occurrences_reserved_amount_safe CHECK (((reserved_amount_cents >= 1) AND (reserved_amount_cents <= '9007199254740991'::bigint)))
);


--
-- Name: income_sources; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.income_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT income_sources_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: investments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    account_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT investments_name_not_blank CHECK ((btrim(name) <> ''::text))
);


--
-- Name: loan_receivables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.loan_receivables (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    person_name text NOT NULL,
    description text NOT NULL,
    loan_date date NOT NULL,
    original_amount_cents bigint NOT NULL,
    expected_payment_date date,
    status public.loan_status DEFAULT 'OPEN'::public.loan_status NOT NULL,
    disbursement_transaction_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT loan_receivables_amount_positive CHECK (((original_amount_cents >= 1) AND (original_amount_cents <= '9007199254740991'::bigint))),
    CONSTRAINT loan_receivables_description_not_blank CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT loan_receivables_person_name_not_blank CHECK ((btrim(person_name) <> ''::text))
);


--
-- Name: loan_repayments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.loan_repayments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    loan_receivable_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    payment_date date NOT NULL,
    amount_cents bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    cancelled_at timestamp with time zone,
    CONSTRAINT loan_repayments_amount_positive CHECK (((amount_cents >= 1) AND (amount_cents <= '9007199254740991'::bigint)))
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    currency_code text DEFAULT 'BRL'::text NOT NULL,
    timezone text DEFAULT 'America/Sao_Paulo'::text NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT profiles_currency_code_brl CHECK ((currency_code = 'BRL'::text)),
    CONSTRAINT profiles_name_not_blank CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT profiles_timezone_not_blank CHECK ((btrim(timezone) <> ''::text))
);


--
-- Name: recurring_income_occurrences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recurring_income_occurrences (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    recurring_income_id uuid NOT NULL,
    period_month date NOT NULL,
    expected_date date,
    expected_amount_cents bigint NOT NULL,
    status public.recurring_income_status DEFAULT 'EXPECTED'::public.recurring_income_status NOT NULL,
    received_transaction_id uuid,
    received_at date,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    income_source_id uuid,
    name_snapshot text NOT NULL,
    description_snapshot text,
    work_name_snapshot text,
    destination_account_id_snapshot uuid,
    CONSTRAINT recurring_income_occurrences_amount_positive CHECK ((expected_amount_cents > 0)),
    CONSTRAINT recurring_income_occurrences_amount_safe_integer CHECK ((expected_amount_cents <= '9007199254740991'::bigint)),
    CONSTRAINT recurring_income_occurrences_expected_date_period CHECK (((expected_date IS NULL) OR ((date_trunc('month'::text, (expected_date)::timestamp with time zone))::date = period_month))),
    CONSTRAINT recurring_income_occurrences_period_start CHECK ((EXTRACT(day FROM period_month) = (1)::numeric))
);


--
-- Name: reserve_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reserve_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    reserve_id uuid NOT NULL,
    movement_type public.reserve_movement_type NOT NULL,
    amount_cents bigint NOT NULL,
    movement_date date NOT NULL,
    notes text,
    related_transaction_id uuid,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    cancelled_at timestamp with time zone,
    CONSTRAINT reserve_movements_amount_positive CHECK ((amount_cents > 0)),
    CONSTRAINT reserve_movements_use_requires_expense CHECK ((((movement_type = 'USE'::public.reserve_movement_type) AND (related_transaction_id IS NOT NULL)) OR ((movement_type <> 'USE'::public.reserve_movement_type) AND (related_transaction_id IS NULL))))
);


--
-- Name: reserves; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reserves (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    target_amount_cents bigint,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    archived_at timestamp with time zone,
    CONSTRAINT reserves_name_not_blank CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT reserves_target_positive CHECK (((target_amount_cents IS NULL) OR (target_amount_cents > 0)))
);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: accounts accounts_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_user_id_id_key UNIQUE (user_id, id);


--
-- Name: api_idempotency_keys api_idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_idempotency_keys
    ADD CONSTRAINT api_idempotency_keys_pkey PRIMARY KEY (user_id, operation_id, key_hash);


--
-- Name: api_rate_limit_buckets api_rate_limit_buckets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_rate_limit_buckets
    ADD CONSTRAINT api_rate_limit_buckets_pkey PRIMARY KEY (bucket_key);


--
-- Name: api_refresh_tokens api_refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_refresh_tokens
    ADD CONSTRAINT api_refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: api_refresh_tokens api_refresh_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_refresh_tokens
    ADD CONSTRAINT api_refresh_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: app_users app_users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_email_key UNIQUE (email);


--
-- Name: app_users app_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_users
    ADD CONSTRAINT app_users_pkey PRIMARY KEY (id);


--
-- Name: budget_periods budget_periods_budget_period_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_periods
    ADD CONSTRAINT budget_periods_budget_period_key UNIQUE (budget_id, period_month);


--
-- Name: budget_periods budget_periods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_periods
    ADD CONSTRAINT budget_periods_pkey PRIMARY KEY (id);


--
-- Name: budget_periods budget_periods_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_periods
    ADD CONSTRAINT budget_periods_user_id_id_key UNIQUE (user_id, id);


--
-- Name: budget_transaction_links budget_transaction_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_transaction_links
    ADD CONSTRAINT budget_transaction_links_pkey PRIMARY KEY (id);


--
-- Name: budget_transaction_links budget_transaction_links_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_transaction_links
    ADD CONSTRAINT budget_transaction_links_user_id_id_key UNIQUE (user_id, id);


--
-- Name: budgets budgets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_pkey PRIMARY KEY (id);


--
-- Name: budgets budgets_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_user_id_id_key UNIQUE (user_id, id);


--
-- Name: card_statement_payments card_statement_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statement_payments
    ADD CONSTRAINT card_statement_payments_pkey PRIMARY KEY (id);


--
-- Name: card_statement_payments card_statement_payments_transaction_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statement_payments
    ADD CONSTRAINT card_statement_payments_transaction_unique UNIQUE (transaction_id);


--
-- Name: card_statements card_statements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statements
    ADD CONSTRAINT card_statements_pkey PRIMARY KEY (id);


--
-- Name: card_statements card_statements_user_card_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statements
    ADD CONSTRAINT card_statements_user_card_month_key UNIQUE (user_id, card_id, statement_month);


--
-- Name: card_statements card_statements_user_id_id_card_month_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statements
    ADD CONSTRAINT card_statements_user_id_id_card_month_key UNIQUE (user_id, id, card_id, statement_month);


--
-- Name: card_statements card_statements_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statements
    ADD CONSTRAINT card_statements_user_id_id_key UNIQUE (user_id, id);


--
-- Name: cards cards_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_pkey PRIMARY KEY (id);


--
-- Name: cards cards_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_user_id_id_key UNIQUE (user_id, id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: categories categories_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_user_id_id_key UNIQUE (user_id, id);


--
-- Name: credit_installments credit_installments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_pkey PRIMARY KEY (id);


--
-- Name: credit_installments credit_installments_purchase_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_purchase_number_key UNIQUE (credit_purchase_id, installment_number);


--
-- Name: credit_installments credit_installments_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_user_id_id_key UNIQUE (user_id, id);


--
-- Name: credit_purchases credit_purchases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_purchases
    ADD CONSTRAINT credit_purchases_pkey PRIMARY KEY (id);


--
-- Name: credit_purchases credit_purchases_user_id_id_card_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_purchases
    ADD CONSTRAINT credit_purchases_user_id_id_card_key UNIQUE (user_id, id, card_id);


--
-- Name: credit_purchases credit_purchases_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_purchases
    ADD CONSTRAINT credit_purchases_user_id_id_key UNIQUE (user_id, id);


--
-- Name: debt_payments debt_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debt_payments
    ADD CONSTRAINT debt_payments_pkey PRIMARY KEY (id);


--
-- Name: debt_payments debt_payments_transaction_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debt_payments
    ADD CONSTRAINT debt_payments_transaction_unique UNIQUE (user_id, transaction_id);


--
-- Name: debt_payments debt_payments_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debt_payments
    ADD CONSTRAINT debt_payments_user_id_id_key UNIQUE (user_id, id);


--
-- Name: debts debts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debts
    ADD CONSTRAINT debts_pkey PRIMARY KEY (id);


--
-- Name: debts debts_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debts
    ADD CONSTRAINT debts_user_id_id_key UNIQUE (user_id, id);


--
-- Name: financial_change_log financial_change_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_change_log
    ADD CONSTRAINT financial_change_log_pkey PRIMARY KEY (id);


--
-- Name: financial_months financial_months_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_months
    ADD CONSTRAINT financial_months_pkey PRIMARY KEY (id);


--
-- Name: financial_months financial_months_user_period_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_months
    ADD CONSTRAINT financial_months_user_period_key UNIQUE (user_id, period_month);


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_fixed_bill_period_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_fixed_bill_period_key UNIQUE (fixed_bill_id, period_month);


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_pkey PRIMARY KEY (id);


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_user_id_id_key UNIQUE (user_id, id);


--
-- Name: fixed_bills fixed_bills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bills
    ADD CONSTRAINT fixed_bills_pkey PRIMARY KEY (id);


--
-- Name: fixed_bills fixed_bills_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bills
    ADD CONSTRAINT fixed_bills_user_id_id_key UNIQUE (user_id, id);


--
-- Name: income_sources income_sources_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.income_sources
    ADD CONSTRAINT income_sources_pkey PRIMARY KEY (id);


--
-- Name: income_sources income_sources_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.income_sources
    ADD CONSTRAINT income_sources_user_id_id_key UNIQUE (user_id, id);


--
-- Name: investment_valuations investment_valuations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_valuations
    ADD CONSTRAINT investment_valuations_pkey PRIMARY KEY (id);


--
-- Name: investment_valuations investment_valuations_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_valuations
    ADD CONSTRAINT investment_valuations_user_id_id_key UNIQUE (user_id, id);


--
-- Name: investments investments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT investments_pkey PRIMARY KEY (id);


--
-- Name: investments investments_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT investments_user_id_id_key UNIQUE (user_id, id);


--
-- Name: loan_receivables loan_receivables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_receivables
    ADD CONSTRAINT loan_receivables_pkey PRIMARY KEY (id);


--
-- Name: loan_receivables loan_receivables_transaction_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_receivables
    ADD CONSTRAINT loan_receivables_transaction_unique UNIQUE (user_id, disbursement_transaction_id);


--
-- Name: loan_receivables loan_receivables_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_receivables
    ADD CONSTRAINT loan_receivables_user_id_id_key UNIQUE (user_id, id);


--
-- Name: loan_repayments loan_repayments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_repayments
    ADD CONSTRAINT loan_repayments_pkey PRIMARY KEY (id);


--
-- Name: loan_repayments loan_repayments_transaction_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_repayments
    ADD CONSTRAINT loan_repayments_transaction_unique UNIQUE (user_id, transaction_id);


--
-- Name: loan_repayments loan_repayments_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_repayments
    ADD CONSTRAINT loan_repayments_user_id_id_key UNIQUE (user_id, id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);


--
-- Name: recurring_income_occurrences recurring_income_occurrences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_pkey PRIMARY KEY (id);


--
-- Name: recurring_income_occurrences recurring_income_occurrences_recurring_period_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_recurring_period_key UNIQUE (recurring_income_id, period_month);


--
-- Name: recurring_income_occurrences recurring_income_occurrences_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_user_id_id_key UNIQUE (user_id, id);


--
-- Name: recurring_incomes recurring_incomes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_incomes
    ADD CONSTRAINT recurring_incomes_pkey PRIMARY KEY (id);


--
-- Name: recurring_incomes recurring_incomes_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_incomes
    ADD CONSTRAINT recurring_incomes_user_id_id_key UNIQUE (user_id, id);


--
-- Name: reserve_movements reserve_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserve_movements
    ADD CONSTRAINT reserve_movements_pkey PRIMARY KEY (id);


--
-- Name: reserve_movements reserve_movements_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserve_movements
    ADD CONSTRAINT reserve_movements_user_id_id_key UNIQUE (user_id, id);


--
-- Name: reserves reserves_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserves
    ADD CONSTRAINT reserves_pkey PRIMARY KEY (id);


--
-- Name: reserves reserves_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserves
    ADD CONSTRAINT reserves_user_id_id_key UNIQUE (user_id, id);


--
-- Name: transactions transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_pkey PRIMARY KEY (id);


--
-- Name: transactions transactions_user_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_user_id_id_key UNIQUE (user_id, id);


--
-- Name: accounts_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX accounts_user_id_idx ON public.accounts USING btree (user_id);


--
-- Name: api_idempotency_keys_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_idempotency_keys_expiry_idx ON public.api_idempotency_keys USING btree (expires_at) WHERE (expires_at IS NOT NULL);


--
-- Name: api_rate_limit_buckets_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_rate_limit_buckets_updated_idx ON public.api_rate_limit_buckets USING btree (updated_at);


--
-- Name: api_refresh_tokens_family_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_refresh_tokens_family_id_idx ON public.api_refresh_tokens USING btree (family_id);


--
-- Name: api_refresh_tokens_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_refresh_tokens_user_id_idx ON public.api_refresh_tokens USING btree (user_id);


--
-- Name: budget_periods_user_month_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX budget_periods_user_month_idx ON public.budget_periods USING btree (user_id, period_month);


--
-- Name: budget_transaction_links_period_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX budget_transaction_links_period_idx ON public.budget_transaction_links USING btree (user_id, budget_period_id);


--
-- Name: budget_transaction_links_purchase_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX budget_transaction_links_purchase_unique ON public.budget_transaction_links USING btree (credit_purchase_id) WHERE ((credit_purchase_id IS NOT NULL) AND (cancelled_at IS NULL));


--
-- Name: budget_transaction_links_transaction_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX budget_transaction_links_transaction_unique ON public.budget_transaction_links USING btree (transaction_id) WHERE ((transaction_id IS NOT NULL) AND (cancelled_at IS NULL));


--
-- Name: budgets_user_active_starts_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX budgets_user_active_starts_idx ON public.budgets USING btree (user_id, is_active, starts_on);


--
-- Name: card_statement_payments_statement_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX card_statement_payments_statement_idx ON public.card_statement_payments USING btree (user_id, statement_id);


--
-- Name: card_statements_user_month_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX card_statements_user_month_idx ON public.card_statements USING btree (user_id, statement_month DESC);


--
-- Name: cards_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cards_user_active_idx ON public.cards USING btree (user_id, is_active, name);


--
-- Name: categories_user_active_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX categories_user_active_name_key ON public.categories USING btree (user_id, lower(name)) WHERE is_active;


--
-- Name: categories_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX categories_user_id_idx ON public.categories USING btree (user_id);


--
-- Name: credit_installments_statement_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX credit_installments_statement_idx ON public.credit_installments USING btree (user_id, statement_id);


--
-- Name: credit_installments_user_statement_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX credit_installments_user_statement_idx ON public.credit_installments USING btree (user_id, statement_month, statement_id);


--
-- Name: debt_payments_user_debt_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX debt_payments_user_debt_date_idx ON public.debt_payments USING btree (user_id, debt_id, payment_date, created_at);


--
-- Name: debts_user_status_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX debts_user_status_date_idx ON public.debts USING btree (user_id, status, debt_date DESC);


--
-- Name: financial_change_log_entity_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX financial_change_log_entity_idx ON public.financial_change_log USING btree (user_id, entity_type, entity_id, created_at DESC);


--
-- Name: fixed_bill_occurrences_payment_transaction_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX fixed_bill_occurrences_payment_transaction_key ON public.fixed_bill_occurrences USING btree (payment_transaction_id) WHERE (payment_transaction_id IS NOT NULL);


--
-- Name: fixed_bill_occurrences_user_period_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fixed_bill_occurrences_user_period_status_idx ON public.fixed_bill_occurrences USING btree (user_id, period_month, status);


--
-- Name: fixed_bills_user_active_starts_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX fixed_bills_user_active_starts_idx ON public.fixed_bills USING btree (user_id, is_active, starts_on);


--
-- Name: investment_valuations_user_investment_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX investment_valuations_user_investment_date_idx ON public.investment_valuations USING btree (user_id, investment_id, valuation_date DESC, created_at DESC);


--
-- Name: investments_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX investments_user_active_idx ON public.investments USING btree (user_id, is_active) WHERE (is_active AND (archived_at IS NULL));


--
-- Name: loan_receivables_user_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX loan_receivables_user_status_idx ON public.loan_receivables USING btree (user_id, status, loan_date DESC);


--
-- Name: loan_repayments_user_loan_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX loan_repayments_user_loan_idx ON public.loan_repayments USING btree (user_id, loan_receivable_id, payment_date, created_at);


--
-- Name: recurring_income_occurrences_user_period_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recurring_income_occurrences_user_period_idx ON public.recurring_income_occurrences USING btree (user_id, period_month);


--
-- Name: recurring_incomes_active_user_start_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recurring_incomes_active_user_start_idx ON public.recurring_incomes USING btree (user_id, starts_on) WHERE (is_active AND (archived_at IS NULL));


--
-- Name: reserve_movements_one_use_per_expense_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reserve_movements_one_use_per_expense_idx ON public.reserve_movements USING btree (related_transaction_id) WHERE ((related_transaction_id IS NOT NULL) AND (movement_type = 'USE'::public.reserve_movement_type) AND (cancelled_at IS NULL));


--
-- Name: reserve_movements_reserve_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reserve_movements_reserve_date_idx ON public.reserve_movements USING btree (reserve_id, movement_date);


--
-- Name: reserve_movements_user_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reserve_movements_user_date_idx ON public.reserve_movements USING btree (user_id, movement_date);


--
-- Name: reserves_user_active_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reserves_user_active_name_idx ON public.reserves USING btree (user_id, is_active, lower(name));


--
-- Name: transactions_user_category_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transactions_user_category_date_idx ON public.transactions USING btree (user_id, category_id, transaction_date);


--
-- Name: transactions_user_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transactions_user_date_idx ON public.transactions USING btree (user_id, transaction_date);


--
-- Name: transactions_user_destination_account_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transactions_user_destination_account_date_idx ON public.transactions USING btree (user_id, destination_account_id, transaction_date);


--
-- Name: transactions_user_income_source_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transactions_user_income_source_date_idx ON public.transactions USING btree (user_id, income_source_id, transaction_date);


--
-- Name: transactions_user_source_account_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transactions_user_source_account_date_idx ON public.transactions USING btree (user_id, source_account_id, transaction_date);


--
-- Name: transactions_user_type_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX transactions_user_type_date_idx ON public.transactions USING btree (user_id, transaction_type, transaction_date);


--
-- Name: accounts accounts_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER accounts_set_updated_at BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: budget_transaction_links budget_links_prevent_cancelled_purchase; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER budget_links_prevent_cancelled_purchase BEFORE INSERT OR UPDATE OF credit_purchase_id ON public.budget_transaction_links FOR EACH ROW EXECUTE FUNCTION public.prevent_linking_cancelled_credit_purchase();


--
-- Name: budget_periods budget_periods_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER budget_periods_set_updated_at BEFORE UPDATE ON public.budget_periods FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: budget_transaction_links budget_transaction_links_validate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER budget_transaction_links_validate BEFORE INSERT ON public.budget_transaction_links FOR EACH ROW EXECUTE FUNCTION public.validate_budget_transaction_link();


--
-- Name: budgets budgets_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER budgets_set_updated_at BEFORE UPDATE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: card_statement_payments card_statement_payments_transaction_check; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER card_statement_payments_transaction_check BEFORE INSERT OR UPDATE ON public.card_statement_payments FOR EACH ROW EXECUTE FUNCTION public.enforce_card_statement_payment_transaction();


--
-- Name: card_statements card_statements_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER card_statements_set_updated_at BEFORE UPDATE ON public.card_statements FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: cards cards_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER cards_set_updated_at BEFORE UPDATE ON public.cards FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: categories categories_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER categories_set_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: credit_purchases credit_purchases_budget_link_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER credit_purchases_budget_link_guard BEFORE UPDATE ON public.credit_purchases FOR EACH ROW EXECUTE FUNCTION public.guard_budget_linked_purchase_update();


--
-- Name: credit_purchases credit_purchases_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER credit_purchases_set_updated_at BEFORE UPDATE ON public.credit_purchases FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: debts debts_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER debts_set_updated_at BEFORE UPDATE ON public.debts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: fixed_bill_occurrences fixed_bill_occurrence_config_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fixed_bill_occurrence_config_snapshot BEFORE INSERT ON public.fixed_bill_occurrences FOR EACH ROW EXECUTE FUNCTION public.snapshot_fixed_bill_occurrence_config();


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fixed_bill_occurrences_set_updated_at BEFORE UPDATE ON public.fixed_bill_occurrences FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: fixed_bills fixed_bill_start_immutable_after_materialization; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fixed_bill_start_immutable_after_materialization BEFORE UPDATE OF starts_on, ends_on ON public.fixed_bills FOR EACH ROW EXECUTE FUNCTION public.protect_materialized_fixed_bill_configuration_start();


--
-- Name: fixed_bills fixed_bills_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER fixed_bills_set_updated_at BEFORE UPDATE ON public.fixed_bills FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: income_sources income_sources_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER income_sources_set_updated_at BEFORE UPDATE ON public.income_sources FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: investments investments_require_account_type; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER investments_require_account_type BEFORE INSERT OR UPDATE OF account_id, user_id ON public.investments FOR EACH ROW EXECUTE FUNCTION public.require_investment_account_type();


--
-- Name: investments investments_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER investments_set_updated_at BEFORE UPDATE ON public.investments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: loan_receivables loan_receivables_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER loan_receivables_set_updated_at BEFORE UPDATE ON public.loan_receivables FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: profiles profiles_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: recurring_income_occurrences recurring_income_occurrence_config_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recurring_income_occurrence_config_snapshot BEFORE INSERT ON public.recurring_income_occurrences FOR EACH ROW EXECUTE FUNCTION public.snapshot_recurring_income_occurrence_config();


--
-- Name: recurring_income_occurrences recurring_income_occurrences_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recurring_income_occurrences_set_updated_at BEFORE UPDATE ON public.recurring_income_occurrences FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: recurring_incomes recurring_income_start_immutable_after_materialization; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recurring_income_start_immutable_after_materialization BEFORE UPDATE OF starts_on ON public.recurring_incomes FOR EACH ROW EXECUTE FUNCTION public.protect_materialized_recurring_configuration_start();


--
-- Name: recurring_incomes recurring_incomes_require_active_source; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recurring_incomes_require_active_source BEFORE INSERT OR UPDATE ON public.recurring_incomes FOR EACH ROW EXECUTE FUNCTION public.require_active_recurring_income_source();


--
-- Name: recurring_incomes recurring_incomes_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recurring_incomes_set_updated_at BEFORE UPDATE ON public.recurring_incomes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: reserve_movements reserve_movements_validate_chronological_replay; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER reserve_movements_validate_chronological_replay AFTER INSERT OR DELETE OR UPDATE ON public.reserve_movements DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION public.validate_reserve_replay();


--
-- Name: reserve_movements reserve_movements_validate_use; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reserve_movements_validate_use BEFORE INSERT OR UPDATE ON public.reserve_movements FOR EACH ROW EXECUTE FUNCTION public.validate_reserve_use_movement();


--
-- Name: reserves reserves_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reserves_set_updated_at BEFORE UPDATE ON public.reserves FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: transactions transactions_budget_link_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_budget_link_guard BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.guard_budget_linked_transaction_update();


--
-- Name: transactions transactions_card_payment_link_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_card_payment_link_guard BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.prevent_orphaned_card_payment_change();


--
-- Name: transactions transactions_enforce_investment_transfer_accounts; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_enforce_investment_transfer_accounts BEFORE INSERT OR UPDATE OF transaction_type, user_id, source_account_id, destination_account_id ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.enforce_investment_transfer_accounts();


--
-- Name: transactions transactions_guard_debt_payment_account; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_guard_debt_payment_account BEFORE INSERT OR UPDATE OF transaction_type, user_id, source_account_id, amount_cents ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.guard_debt_payment_transactions();


--
-- Name: transactions transactions_guard_loan_accounts; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_guard_loan_accounts BEFORE INSERT OR UPDATE OF transaction_type, user_id, source_account_id, destination_account_id, amount_cents ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.guard_loan_transactions();


--
-- Name: transactions transactions_guard_reserve_use; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_guard_reserve_use BEFORE UPDATE OF user_id, transaction_type, amount_cents ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.guard_expense_with_reserve_use();


--
-- Name: transactions transactions_set_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER transactions_set_updated_at BEFORE UPDATE ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: accounts accounts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: api_idempotency_keys api_idempotency_keys_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_idempotency_keys
    ADD CONSTRAINT api_idempotency_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: api_refresh_tokens api_refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_refresh_tokens
    ADD CONSTRAINT api_refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE CASCADE;


--
-- Name: budget_periods budget_periods_budget_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_periods
    ADD CONSTRAINT budget_periods_budget_same_user_fk FOREIGN KEY (user_id, budget_id) REFERENCES public.budgets(user_id, id) ON DELETE RESTRICT;


--
-- Name: budget_periods budget_periods_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_periods
    ADD CONSTRAINT budget_periods_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: budget_transaction_links budget_transaction_links_period_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_transaction_links
    ADD CONSTRAINT budget_transaction_links_period_same_user_fk FOREIGN KEY (user_id, budget_period_id) REFERENCES public.budget_periods(user_id, id) ON DELETE RESTRICT;


--
-- Name: budget_transaction_links budget_transaction_links_purchase_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_transaction_links
    ADD CONSTRAINT budget_transaction_links_purchase_same_user_fk FOREIGN KEY (user_id, credit_purchase_id) REFERENCES public.credit_purchases(user_id, id) ON DELETE RESTRICT;


--
-- Name: budget_transaction_links budget_transaction_links_transaction_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_transaction_links
    ADD CONSTRAINT budget_transaction_links_transaction_same_user_fk FOREIGN KEY (user_id, transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: budget_transaction_links budget_transaction_links_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_transaction_links
    ADD CONSTRAINT budget_transaction_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: budgets budgets_category_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_category_same_user_fk FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE RESTRICT;


--
-- Name: budgets budgets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budgets
    ADD CONSTRAINT budgets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: card_statement_payments card_statement_payments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statement_payments
    ADD CONSTRAINT card_statement_payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: card_statement_payments card_statement_payments_user_statement_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statement_payments
    ADD CONSTRAINT card_statement_payments_user_statement_fk FOREIGN KEY (user_id, statement_id) REFERENCES public.card_statements(user_id, id) ON DELETE RESTRICT;


--
-- Name: card_statement_payments card_statement_payments_user_transaction_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statement_payments
    ADD CONSTRAINT card_statement_payments_user_transaction_fk FOREIGN KEY (user_id, transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: card_statements card_statements_card_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statements
    ADD CONSTRAINT card_statements_card_same_user_fk FOREIGN KEY (user_id, card_id) REFERENCES public.cards(user_id, id) ON DELETE RESTRICT;


--
-- Name: card_statements card_statements_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.card_statements
    ADD CONSTRAINT card_statements_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: cards cards_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cards
    ADD CONSTRAINT cards_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: categories categories_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: credit_installments credit_installments_card_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_card_same_user_fk FOREIGN KEY (user_id, card_id) REFERENCES public.cards(user_id, id) ON DELETE RESTRICT;


--
-- Name: credit_installments credit_installments_purchase_card_same_card_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_purchase_card_same_card_fk FOREIGN KEY (user_id, credit_purchase_id, card_id) REFERENCES public.credit_purchases(user_id, id, card_id) ON DELETE RESTRICT;


--
-- Name: credit_installments credit_installments_purchase_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_purchase_same_user_fk FOREIGN KEY (user_id, credit_purchase_id) REFERENCES public.credit_purchases(user_id, id) ON DELETE RESTRICT;


--
-- Name: credit_installments credit_installments_statement_card_month_same_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_statement_card_month_same_fk FOREIGN KEY (user_id, statement_id, card_id, statement_month) REFERENCES public.card_statements(user_id, id, card_id, statement_month) ON DELETE RESTRICT;


--
-- Name: credit_installments credit_installments_statement_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_statement_same_user_fk FOREIGN KEY (user_id, statement_id) REFERENCES public.card_statements(user_id, id) ON DELETE RESTRICT;


--
-- Name: credit_installments credit_installments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_installments
    ADD CONSTRAINT credit_installments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: credit_purchases credit_purchases_card_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_purchases
    ADD CONSTRAINT credit_purchases_card_same_user_fk FOREIGN KEY (user_id, card_id) REFERENCES public.cards(user_id, id) ON DELETE RESTRICT;


--
-- Name: credit_purchases credit_purchases_category_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_purchases
    ADD CONSTRAINT credit_purchases_category_same_user_fk FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE RESTRICT;


--
-- Name: credit_purchases credit_purchases_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.credit_purchases
    ADD CONSTRAINT credit_purchases_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: debt_payments debt_payments_debt_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debt_payments
    ADD CONSTRAINT debt_payments_debt_same_user_fk FOREIGN KEY (user_id, debt_id) REFERENCES public.debts(user_id, id) ON DELETE RESTRICT;


--
-- Name: debt_payments debt_payments_transaction_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debt_payments
    ADD CONSTRAINT debt_payments_transaction_same_user_fk FOREIGN KEY (user_id, transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: debt_payments debt_payments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debt_payments
    ADD CONSTRAINT debt_payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: debts debts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.debts
    ADD CONSTRAINT debts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: financial_change_log financial_change_log_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_change_log
    ADD CONSTRAINT financial_change_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: financial_months financial_months_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_months
    ADD CONSTRAINT financial_months_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_category_snapshot_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_category_snapshot_same_user_fk FOREIGN KEY (user_id, category_id_snapshot) REFERENCES public.categories(user_id, id) ON DELETE RESTRICT;


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_fixed_bill_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_fixed_bill_same_user_fk FOREIGN KEY (user_id, fixed_bill_id) REFERENCES public.fixed_bills(user_id, id) ON DELETE RESTRICT;


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_payment_transaction_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_payment_transaction_same_user_fk FOREIGN KEY (user_id, payment_transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: fixed_bill_occurrences fixed_bill_occurrences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bill_occurrences
    ADD CONSTRAINT fixed_bill_occurrences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: fixed_bills fixed_bills_category_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bills
    ADD CONSTRAINT fixed_bills_category_same_user_fk FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE RESTRICT;


--
-- Name: fixed_bills fixed_bills_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fixed_bills
    ADD CONSTRAINT fixed_bills_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: income_sources income_sources_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.income_sources
    ADD CONSTRAINT income_sources_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: investment_valuations investment_valuations_investment_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_valuations
    ADD CONSTRAINT investment_valuations_investment_same_user_fk FOREIGN KEY (user_id, investment_id) REFERENCES public.investments(user_id, id) ON DELETE RESTRICT;


--
-- Name: investment_valuations investment_valuations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_valuations
    ADD CONSTRAINT investment_valuations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: investments investments_account_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT investments_account_same_user_fk FOREIGN KEY (user_id, account_id) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT;


--
-- Name: investments investments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT investments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: loan_receivables loan_receivables_disbursement_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_receivables
    ADD CONSTRAINT loan_receivables_disbursement_same_user_fk FOREIGN KEY (user_id, disbursement_transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: loan_receivables loan_receivables_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_receivables
    ADD CONSTRAINT loan_receivables_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: loan_repayments loan_repayments_loan_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_repayments
    ADD CONSTRAINT loan_repayments_loan_same_user_fk FOREIGN KEY (user_id, loan_receivable_id) REFERENCES public.loan_receivables(user_id, id) ON DELETE RESTRICT;


--
-- Name: loan_repayments loan_repayments_transaction_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_repayments
    ADD CONSTRAINT loan_repayments_transaction_same_user_fk FOREIGN KEY (user_id, transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: loan_repayments loan_repayments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.loan_repayments
    ADD CONSTRAINT loan_repayments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: recurring_income_occurrences recurring_income_occurrences_destination_snapshot_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_destination_snapshot_same_user_fk FOREIGN KEY (user_id, destination_account_id_snapshot) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT;


--
-- Name: recurring_income_occurrences recurring_income_occurrences_income_source_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_income_source_same_user_fk FOREIGN KEY (user_id, income_source_id) REFERENCES public.income_sources(user_id, id) ON DELETE RESTRICT;


--
-- Name: recurring_income_occurrences recurring_income_occurrences_received_transaction_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_received_transaction_same_user_fk FOREIGN KEY (user_id, received_transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: recurring_income_occurrences recurring_income_occurrences_recurring_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_recurring_same_user_fk FOREIGN KEY (user_id, recurring_income_id) REFERENCES public.recurring_incomes(user_id, id) ON DELETE RESTRICT;


--
-- Name: recurring_income_occurrences recurring_income_occurrences_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_income_occurrences
    ADD CONSTRAINT recurring_income_occurrences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: recurring_incomes recurring_incomes_destination_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_incomes
    ADD CONSTRAINT recurring_incomes_destination_same_user_fk FOREIGN KEY (user_id, destination_account_id) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT;


--
-- Name: recurring_incomes recurring_incomes_income_source_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_incomes
    ADD CONSTRAINT recurring_incomes_income_source_same_user_fk FOREIGN KEY (user_id, income_source_id) REFERENCES public.income_sources(user_id, id) ON DELETE RESTRICT;


--
-- Name: recurring_incomes recurring_incomes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recurring_incomes
    ADD CONSTRAINT recurring_incomes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: reserve_movements reserve_movements_reserve_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserve_movements
    ADD CONSTRAINT reserve_movements_reserve_same_user_fk FOREIGN KEY (user_id, reserve_id) REFERENCES public.reserves(user_id, id) ON DELETE RESTRICT;


--
-- Name: reserve_movements reserve_movements_transaction_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserve_movements
    ADD CONSTRAINT reserve_movements_transaction_same_user_fk FOREIGN KEY (user_id, related_transaction_id) REFERENCES public.transactions(user_id, id) ON DELETE RESTRICT;


--
-- Name: reserve_movements reserve_movements_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserve_movements
    ADD CONSTRAINT reserve_movements_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: reserves reserves_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reserves
    ADD CONSTRAINT reserves_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- Name: transactions transactions_category_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_category_same_user_fk FOREIGN KEY (user_id, category_id) REFERENCES public.categories(user_id, id) ON DELETE RESTRICT;


--
-- Name: transactions transactions_destination_account_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_destination_account_same_user_fk FOREIGN KEY (user_id, destination_account_id) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT;


--
-- Name: transactions transactions_income_source_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_income_source_same_user_fk FOREIGN KEY (user_id, income_source_id) REFERENCES public.income_sources(user_id, id) ON DELETE RESTRICT;


--
-- Name: transactions transactions_source_account_same_user_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_source_account_same_user_fk FOREIGN KEY (user_id, source_account_id) REFERENCES public.accounts(user_id, id) ON DELETE RESTRICT;


--
-- Name: transactions transactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transactions
    ADD CONSTRAINT transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict lDRGYKaxef8dQbZUxYE8dcFaVfGMdOP6hydtyhJ05AtMS7z9oWb7cdkm1HWu3zY

