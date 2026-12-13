-- Add financial_change_log entry for create_in_progress_credit_purchase
-- Creates CREDIT_PURCHASE (in-progress) + CARD_STATEMENTS + CREDIT_INSTALLMENTS
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.create_in_progress_credit_purchase(p_card_id uuid, p_purchase_date date, p_description text, p_total_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_installment_count integer, p_tracking_start_installment integer, p_first_statement_month date, p_first_pending_statement_month date, p_notes text, p_installments jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

COMMIT;