-- Add financial_change_log entry for create_expense_with_budget (non-reserve case)
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.create_expense_with_budget(p_transaction_date date, p_description text, p_amount_cents bigint, p_category_id uuid, p_is_essential boolean, p_payment_method payment_method, p_source_account_id uuid, p_notes text, p_reserve_id uuid, p_reserve_use_cents bigint, p_budget_period_id uuid)
 RETURNS transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

COMMIT;