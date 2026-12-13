-- Add financial_change_log entry for add_reserve_funds
-- Creates RESERVE_MOVEMENT (ADD)
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations
BEGIN;

CREATE OR REPLACE FUNCTION public.add_reserve_funds(p_reserve_id uuid, p_amount_cents bigint, p_movement_date date, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

COMMIT;