-- Reserve balance is derived only from active movements. Keep archive's zero
-- balance check consistent with release_reserve_funds and API balance reads.
CREATE OR REPLACE FUNCTION public.archive_reserve(p_reserve_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
$function$;
