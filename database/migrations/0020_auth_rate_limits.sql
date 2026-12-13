BEGIN;

CREATE TABLE public.api_rate_limit_buckets (
  bucket_key char(64) PRIMARY KEY CHECK (bucket_key ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE INDEX api_rate_limit_buckets_updated_idx
  ON public.api_rate_limit_buckets (updated_at);

COMMIT;
