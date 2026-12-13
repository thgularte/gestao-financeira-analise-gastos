BEGIN;

CREATE TABLE public.api_idempotency_keys (
  user_id uuid NOT NULL REFERENCES public.app_users(id) ON DELETE CASCADE,
  operation_id text NOT NULL CHECK (btrim(operation_id) <> ''),
  key_hash char(64) NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  request_hash_version smallint NOT NULL DEFAULT 1 CHECK (request_hash_version = 1),
  request_hash char(64) NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  response_status smallint,
  response_body text,
  response_has_body boolean,
  completed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (user_id, operation_id, key_hash),
  CONSTRAINT api_idempotency_completion_consistent CHECK (
    (completed_at IS NULL AND expires_at IS NULL AND response_status IS NULL AND response_has_body IS NULL AND response_body IS NULL)
    OR
    (completed_at IS NOT NULL AND expires_at = completed_at + interval '24 hours'
      AND response_status BETWEEN 200 AND 299 AND response_has_body IS NOT NULL
      AND ((response_has_body AND response_body IS NOT NULL) OR (NOT response_has_body AND response_body IS NULL)))
  )
);

CREATE INDEX api_idempotency_keys_expiry_idx
  ON public.api_idempotency_keys (expires_at)
  WHERE expires_at IS NOT NULL;

COMMIT;
