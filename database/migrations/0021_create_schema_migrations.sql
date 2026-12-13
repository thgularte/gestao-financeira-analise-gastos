CREATE TABLE public.schema_migrations (
  version text PRIMARY KEY,
  name text NOT NULL,
  checksum char(64) NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  baseline_version text,
  CONSTRAINT schema_migrations_baseline_shape CHECK (
    (version = 'BASELINE' AND baseline_version IS NOT NULL)
    OR (version <> 'BASELINE' AND baseline_version IS NULL)
  )
);
