-- Add CREATE action to financial_change_log action check constraint
-- This allows tracking the creation of all financial entities for full auditability.
-- SPEC-01 C-01: Financial Change Log coverage for CREATE operations.
BEGIN;

-- Drop existing constraint and recreate with CREATE included
ALTER TABLE public.financial_change_log
DROP CONSTRAINT IF EXISTS financial_change_log_action_check;

ALTER TABLE public.financial_change_log
ADD CONSTRAINT financial_change_log_action_check
CHECK (action = ANY (ARRAY['CREATE','UPDATE','CANCEL','UNDO','DELETE','RESTORE']));

COMMIT;