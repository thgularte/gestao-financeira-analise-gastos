-- Add financial_change_log entry for create_debt
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.create_debt(p_creditor_name text, p_description text, p_original_amount_cents bigint, p_debt_date date, p_expected_payment_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

COMMIT;