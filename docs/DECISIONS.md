# Decisões da API Finance App

## D-001 — NestJS como fachada das regras SQL

**Status:** adotada. A API valida autenticação e payloads, aplica isolamento e
chama as funções PostgreSQL existentes quando a operação já tem função. Regras
financeiras não são copiadas para TypeScript nesta fase.

## D-002 — PostgreSQL por `pg` / node-postgres

**Status:** adotada. A API usa um `Pool` central, consultas SQL explícitas,
mappers por domínio e transação autenticada em uma única conexão. Prisma não
participa do runtime Fase 1.

## D-003 — JWT próprio sobre `public.app_users`

**Status:** adotada. Login compara bcrypt preservado, access token JWT dura 15
minutos e refresh opaco dura 30 dias. Refresh tokens são armazenados como SHA-256,
rotacionados uma vez e revogáveis por família. A resposta entrega tokens JSON
para clientes nativos; não se alterou o frontend nesta etapa.

## D-004 — Isolamento por backend, sem RLS

**Status:** adotada. O PostgreSQL local não tem RLS. Cada query de domínio aplica
`user_id` derivado de `sub`; funções SQL recebem `app.current_user_id()` definido
com `set_config` local à transação. A aplicação mantém somente o acesso local.

## D-005 — API REST versionada em `/api/v1`

**Status:** adotada. O NestJS usa versionamento URI e Swagger/OpenAPI em
`/api/docs`.

## D-006 — PostgreSQL local independente do Supabase remoto

**Status:** adotada. A API conecta exclusivamente ao banco local
`db_finance_app`. O app atual segue no Supabase remoto. Não há dual-write,
sincronização, proxy ou migração do frontend na Fase 1.

## D-007 — Refresh tokens em tabela versionada

**Status:** adotada. `database/migrations/0001_refresh_tokens.sql` cria estado de
sessão no PostgreSQL local sem alterar `finance_api_import.sql`. Aplicar a
migration no banco local antes de usar refresh/sign-out.

## D-008 — Recursos da Fase 1 conforme schema restaurado

**Status:** adotada. Categories não têm hierarquia; income_sources têm somente
`name` e ciclo ativo/arquivado; accounts usam os enums e campos em centavos do
schema Finance App. Modelos antigos Nest/SQLite não são usados na API Fase 1.
