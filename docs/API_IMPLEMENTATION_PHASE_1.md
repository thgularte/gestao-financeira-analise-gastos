# API Finance App — Implementação da Fase 1

Status: implementada no código; integração PostgreSQL marcada `NEEDS_VALIDATION`
até conectar com as credenciais locais e aplicar a migration de refresh.

## Arquitetura

O alvo confirmado é este projeto NestJS 11 (`finance-api`). A API da Fase 1 usa
um `Pool` central de `pg`, SQL explícito, DTOs com `class-validator`, mappers
snake_case → camelCase e um filtro global de erros PostgreSQL. O runtime carrega
somente auth, health, profiles, accounts, categories e income-sources; módulos
Nest/Prisma anteriores ficam fora do `AppModule` e não são necessários para o
domínio financeiro desta fase.

### Avaliação do NestJS alvo

- **Reutilizado:** `JwtAuthGuard`, `@Public()`, `@CurrentUserId()`, NestJS,
  `ConfigModule`, `ValidationPipe`, Passport/JWT e bcrypt.
- **Adaptado:** auth existente passou a consultar `public.app_users`; os módulos
  accounts/categories/income-sources passaram para repositories SQL e mappers;
  bootstrap recebeu prefixo/versão, health, Swagger e filtro PostgreSQL.
- **Retirado do runtime Fase 1:** `PrismaModule`, `PrismaService`, `UsersModule`,
  `CardsModule`, `TransactionsModule`, `ExpenseReservationsModule` e o filtro
  específico do Prisma. Os arquivos e dados SQLite existentes foram preservados;
  não são importados pelo `AppModule`.
- **Criado:** `DatabaseModule`/`DatabaseService`, migration de refresh tokens,
  módulos de health/profile, SQL repositories, DTOs/mappers, conversão segura de
  bigint, validação civil, filtro PostgreSQL, OpenAPI e testes de integração.

A API acessa exclusivamente o PostgreSQL local `db_finance_app`. O aplicativo
continua conectado ao Supabase remoto. Não há dual-write, sincronização,
alteração de chamadas ou mudança de frontend.

## Configuração e execução

1. Adicione as variáveis de `.env.example` ao `.env` local existente (não
   sobrescreva o arquivo `.env`, que pode conter configurações locais) e
   configure host, porta, banco, usuário e senha do PostgreSQL local. Não
   commite credenciais. Em um checkout sem `.env`, use `.env.example` como
   modelo.
2. Aplique a migration de sessão no banco local:

   ```powershell
   psql -h localhost -p 5432 -U <usuario> -d db_finance_app -f database/migrations/0001_refresh_tokens.sql
   ```

3. Inicie e valide:

   ```powershell
   npm ci
   npm run start:dev
   ```

   Swagger: `http://localhost:3000/api/docs`.

Variáveis: `PORT`, `JWT_SECRET` (mínimo 32 caracteres), `DATABASE_HOST`,
`DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD`,
`DATABASE_SSL` (`true`/`false`) e, opcionalmente, `DATABASE_POOL_MAX`.

## Autenticação e contexto PostgreSQL

`public.app_users` contém os IDs importados e hashes bcrypt; a autenticação
consulta `password_hash` apenas internamente e nunca inclui esse campo nas
respostas. `sign-up` cria usuário novo; `sign-in` aceita os hashes bcrypt
importados. Access JWT Bearer expira em 15 minutos e tem claims `sub` e `email`.

Refresh é um token opaco aleatório de 256 bits, devolvido em JSON para o cliente
nativo. Só o SHA-256 fica em `public.api_refresh_tokens`; o token dura 30 dias,
é rotacionado em cada uso e pode ser revogado. Reutilizar um token revogado
revoga sua família. `sign-out` requer access JWT e o refresh token a revogar; o
access token já emitido permanece válido no máximo por 15 minutos.

Toda operação de domínio autenticada chama `withUserTransaction(userId, cb)`:
uma conexão recebe `BEGIN`, `set_config('app.user_id', $1, true)`, as consultas e
`COMMIT` (ou `ROLLBACK`). `userId` vem exclusivamente do `sub` validado pelo
guard global. Queries incluem `user_id` explicitamente; a função
`delete_account_if_unused` executa na mesma transação autenticada.

## Endpoints

Todos usam o prefixo `/api/v1`. Somente health, sign-up, sign-in e refresh são
públicos.

| Método | Rota                             | Acesso                                                            |
| ------ | -------------------------------- | ----------------------------------------------------------------- |
| GET    | `/health`                        | público; liveness                                                 |
| GET    | `/health/ready`                  | público; executa `SELECT 1`                                       |
| POST   | `/auth/sign-up`                  | público; `{ email, password }`                                    |
| POST   | `/auth/sign-in`                  | público; retorna usuário, access token, refresh token e expiração |
| POST   | `/auth/refresh`                  | público; `{ refreshToken }`, rotaciona tokens                     |
| POST   | `/auth/sign-out`                 | Bearer + `{ refreshToken }`; 204                                  |
| GET    | `/auth/me`                       | Bearer; `{ id, email }`                                           |
| GET    | `/me/profile`                    | Bearer; perfil ou `null`                                          |
| POST   | `/me/profile`                    | Bearer; `{ name }`, idempotente                                   |
| GET    | `/accounts[?active=true]`        | Bearer                                                            |
| GET    | `/accounts/balance-transactions` | Bearer                                                            |
| POST   | `/accounts`                      | Bearer; cria conta                                                |
| PATCH  | `/accounts/:id`                  | Bearer; atualiza nome/instituição                                 |
| DELETE | `/accounts/:id`                  | Bearer; só se não estiver em uso; 204                             |
| GET    | `/categories[?active=true]`      | Bearer                                                            |
| POST   | `/categories`                    | Bearer                                                            |
| PATCH  | `/categories/:id`                | Bearer                                                            |
| POST   | `/categories/:id/archive`        | Bearer; 204                                                       |
| POST   | `/categories/:id/reactivate`     | Bearer; 204                                                       |
| DELETE | `/categories/:id`                | Bearer; bloqueia se FK em uso; 204                                |
| GET    | `/income-sources[?active=true]`  | Bearer                                                            |
| POST   | `/income-sources`                | Bearer                                                            |
| PATCH  | `/income-sources/:id`            | Bearer                                                            |
| POST   | `/income-sources/:id/archive`    | Bearer; 204                                                       |
| POST   | `/income-sources/:id/reactivate` | Bearer; 204                                                       |
| DELETE | `/income-sources/:id`            | Bearer; bloqueia se FK em uso; 204                                |

Shapes de profile e recursos básicos usam camelCase; valores monetários são
inteiros seguros em centavos; datas civis permanecem `YYYY-MM-DD`; timestamps
são ISO 8601. O campo `active` só aceita `true` ou `false`.

## Validação e erros

O `ValidationPipe` global ativa `whitelist`, `forbidNonWhitelisted` e `transform`.
IDs são UUID, enums correspondem ao schema restaurado e datas civis têm
validação de calendário. O filtro converte SQLSTATE `23503`, `23505`, `23514`,
`22023`, `42501`, `P0001` e `P0002` para o formato `{ error: { code, message,
details } }`; SQL e stack trace não são enviados ao cliente.

## Testes e comandos de qualidade

```powershell
npm run test:integration
npm run lint
npm run typecheck
npm run build
```

A suíte `test/phase1.integration-spec.ts` cobre auth, refresh/logout, JWT
inválido/expirado, profile, CRUDs básicos, isolamento de leitura/edição/exclusão,
exclusão bloqueada por uso, health/OpenAPI e não vazamento de `set_config` em
pool de uma conexão. Ela usa usuários aleatórios e os remove no `afterAll`.

Validação executada nesta implementação:

- `npm test -- --runInBand`: passou (10 suítes, 10 testes unitários).
- `npm run lint`: passou.
- `npm run typecheck`: passou.
- `npm run build`: passou.
- `npm run test:integration`: `NEEDS_VALIDATION`; o PostgreSQL respondeu com
  autenticação SCRAM, mas a configuração local ainda não fornece
  `DATABASE_PASSWORD`. A suíte parou em `SELECT 1`, antes de criar dados.

## Limitações e validação pendente

- `NEEDS_VALIDATION`: a integração não concluiu porque o `.env` existente ainda
  tem somente `DATABASE_URL` SQLite e não fornece senha/usuário PostgreSQL. A
  tentativa local atingiu o PostgreSQL 18, que exige senha SCRAM.
- `NEEDS_VALIDATION`: `0001_refresh_tokens.sql` ainda precisa ser aplicada em
  `db_finance_app`; não alteramos `finance_api_import.sql`.
- O documento de migração original descreve um banco compartilhado e dual-run;
  essa premissa não vale neste ambiente. A implementação segue os dois bancos
  independentes definidos para esta etapa.
- Módulos de transactions, cards, budgets, reserves, investments, loans, debts,
  dashboard e mudanças no frontend permanecem fora da Fase 1.
- Prisma/SQLite ainda existem no código legado e nas dependências, mas não são
  importados pelo `AppModule` da API Fase 1. Sua remoção total fica para uma
  etapa separada para não apagar migrations/dados locais existentes.
