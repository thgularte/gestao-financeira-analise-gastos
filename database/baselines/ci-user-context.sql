-- Only for a fresh, isolated CI database. The public-only dump depends on
-- this function, which reads the transaction-local setting from NestJS.
CREATE SCHEMA app;

CREATE FUNCTION app.current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $function$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$function$;
