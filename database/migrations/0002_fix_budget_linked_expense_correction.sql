-- Keep the transaction guard active for current budget allocations while
-- allowing correct_expense to replace a logically cancelled historical link.
-- Apply only to the local db_finance_app database.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_budget_linked_transaction_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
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
$function$;

COMMIT;
