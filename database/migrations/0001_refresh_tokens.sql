-- API-owned refresh session state. Apply only to local db_finance_app.
BEGIN;

CREATE TABLE IF NOT EXISTS public.api_refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  family_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by_hash text,
  CONSTRAINT api_refresh_tokens_hash_sha256 CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS api_refresh_tokens_user_id_idx
  ON public.api_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS api_refresh_tokens_family_id_idx
  ON public.api_refresh_tokens(family_id);

COMMIT;
