# Finance API — implementação da Fase 4B

Status: implementada e validada com o PostgreSQL local `db_finance_app`.

## Contratos consultados

`ReserveRepository` expõe `listActive`, `listAll`, `create`, `updateMetadata`,
`archive`, `reactivate`, `deleteIfUnused`, `addFunds`, `releaseFunds`,
`listMovements`, `correctMovement` e `cancelMovement`.
`SupabaseReserveRepository` filtra por `user_id`, calcula saldo por ADD/USE/RELEASE
ativos e inclui movimentos cancelados no histórico retornado. USE não é uma ação
genérica: o repositório de transações a cria por meio do fluxo de despesa com
`reserveUse`.

`InvestmentRepository` expõe `listActive`, `create`, `updateMetadata`,
`deleteIfUnused`, `listValuations`, `listActiveValuations`,
`listActiveMovements`, `createValuation`, `updateValuation`, `deleteValuation`,
`createMovement`, `correctMovement` e `cancelMovement`. A implementação Supabase
usa inserções diretas para criação de valuation e movimento; correções,
cancelamentos e deleção de valuation chamam funções PostgreSQL.

| Repositório / método | Endpoint | Persistência e contrato HTTP |
| --- | --- | --- |
| Reserve `listActive` | `GET /api/v1/reserves?active=true` | SELECT por usuário e cálculo do saldo pelos movimentos ativos; 200 |
| Reserve `listAll` | `GET /api/v1/reserves` | SELECT por usuário com saldo e histórico de movimentos; 200 |
| Reserve `create` | `POST /api/v1/reserves` | INSERT; 201 |
| Reserve `updateMetadata` | `PATCH /api/v1/reserves/:id` | UPDATE restrito por id e usuário; 200 |
| Reserve `archive` / `reactivate` | `POST /api/v1/reserves/:id/archive`, `/reactivate` | RPCs `archive_reserve`, `reactivate_reserve`; 204 |
| Reserve `deleteIfUnused` | `DELETE /api/v1/reserves/:id` | RPC `delete_reserve_if_unused`; 204 |
| Reserve `addFunds` / `releaseFunds` | `POST /api/v1/reserves/:id/movements/add`, `/release` | RPCs `add_reserve_funds`, `release_reserve_funds`; 204, o JSON de movimento do RPC é descartado conforme interface `Promise<void>` |
| Reserve `listMovements` | `GET /api/v1/reserves/:id/movements` | SELECT por usuário e reserva, ordem data/creation decrescente; 200 |
| Reserve `correctMovement` / `cancelMovement` | `PATCH /api/v1/reserves/movements/:id`, `POST .../:id/cancel` | RPCs `correct_reserve_movement`, `cancel_reserve_movement`; 204 |
| Investment `listActive` / `create` / `updateMetadata` | `GET` / `POST` / `PATCH /api/v1/investments` | SELECT/INSERT/UPDATE restritos ao usuário; 200/201/200 |
| Investment `deleteIfUnused` | `DELETE /api/v1/investments/:id` | RPC `delete_investment_if_unused`; 204 |
| `listValuations` / `createValuation` | `GET` / `POST /api/v1/investments/:id/valuations` | SELECT/INSERT com ownership; 200/201 |
| `listActiveValuations` / `updateValuation` / `deleteValuation` | `GET /api/v1/investments/valuations/active`, `PUT` / `DELETE /api/v1/investments/valuations/:id` | SELECT e RPCs `update_investment_valuation`, `delete_investment_valuation`; 200/200/204 |
| `listActiveMovements` / `createMovement` | `GET /api/v1/investments/movements/active`, `POST /api/v1/investments/movements` | SELECT de `INVESTMENT_TRANSFER` não canceladas / INSERT de transaction; 200/201 |
| `correctMovement` / `cancelMovement` | `PUT /api/v1/investments/movements/:id`, `POST .../:id/cancel` | RPCs `correct_investment_movement`, `cancel_investment_movement`; 200/204 |

Os endpoints retornam `camelCase` e convertem `bigint` por
`safeBigintToNumber`. Datas `DATE` são mantidas como strings civis. O `userId`
vem somente do JWT.

**NEEDS_VALIDATION:** os repositories Supabase atuais tipam várias respostas
como rows PostgreSQL `snake_case`, enquanto o contrato REST proposto especifica
`camelCase`. Esta API segue o contrato REST. Antes de trocar Supabase por HTTP,
os futuros ApiRepositories deverão mapear os campos para os tipos de domínio
atuais do frontend; nenhum arquivo do frontend foi alterado nesta fase.

## Funções PostgreSQL confirmadas

Assinaturas obtidas no banco local por `pg_get_function_identity_arguments`,
retorno por `pg_get_function_result` e corpos por `pg_get_functiondef`:

```text
add_reserve_funds(p_reserve_id uuid, p_amount_cents bigint,
  p_movement_date date, p_notes text DEFAULT NULL) RETURNS jsonb
release_reserve_funds(p_reserve_id uuid, p_amount_cents bigint,
  p_movement_date date, p_notes text DEFAULT NULL) RETURNS jsonb
archive_reserve(p_reserve_id uuid) RETURNS void
reactivate_reserve(p_reserve_id uuid) RETURNS void
delete_reserve_if_unused(p_reserve_id uuid) RETURNS void
correct_reserve_movement(p_movement_id uuid, p_amount_cents bigint,
  p_movement_date date, p_notes text DEFAULT NULL,
  p_reason text DEFAULT NULL) RETURNS boolean
cancel_reserve_movement(p_movement_id uuid,
  p_reason text DEFAULT NULL) RETURNS boolean

delete_investment_if_unused(p_investment_id uuid) RETURNS void
update_investment_valuation(p_valuation_id uuid, p_valuation_date date,
  p_observed_balance_cents bigint, p_notes text DEFAULT NULL,
  p_reason text DEFAULT NULL) RETURNS investment_valuations
delete_investment_valuation(p_valuation_id uuid,
  p_reason text DEFAULT NULL) RETURNS boolean
correct_investment_movement(p_transaction_id uuid,
  p_transaction_date date, p_description text, p_amount_cents bigint,
  p_source_account_id uuid, p_destination_account_id uuid,
  p_reason text DEFAULT NULL) RETURNS transactions
cancel_investment_movement(p_transaction_id uuid,
  p_reason text DEFAULT NULL) RETURNS boolean
```

As funções usam `app.current_user_id()`. A API chama todas usando
`withUserTransaction(userId, ...)`, que define `app.user_id` na mesma conexão.
Correções e cancelamentos gravam snapshots em `financial_change_log`.

## Regras e banco

- Saldo de reserva é derivado de ADD positivo, USE e RELEASE negativos; somente
  movimentos sem `cancelled_at` participam do saldo. O histórico listado inclui
  movimentos cancelados.
- `validate_reserve_replay` é um trigger AFTER INSERT/UPDATE/DELETE e refaz o
  saldo cronológico ignorando movimentos cancelados. Correções que deixariam
  qualquer saldo intermediário negativo são rejeitadas pelo PostgreSQL.
- `validate_reserve_use_movement` exige que USE aponte para uma transaction
  EXPENSE do mesmo usuário e que o valor não exceda a despesa.
- ADD não cria EXPENSE; RELEASE não cria INCOME. USE é criado junto com a
  despesa. A despesa permanece com seu `amountCents` integral.
- `archive_reserve` exige saldo zero. `delete_reserve_if_unused` impede remoção
  quando já existe qualquer movimento histórico. Reactivar preserva o
  histórico.
- Foi reproduzido um defeito no `archive_reserve` instalado: somava movimentos
  cancelados, diferente da listagem e do cálculo de liberação. Migration
  `0003_archive_reserve_ignores_cancelled_movements.sql` altera apenas esse
  agregado para filtrar `cancelled_at IS NULL`. O teste de regressão cancela um
  RELEASE, confirma saldo ativo, quita o saldo e arquiva a reserva. A migration
  foi aplicada ao banco local `db_finance_app`; não foi aplicada a banco remoto.
- `require_investment_account_type` valida INSERT/UPDATE de investments e exige
  conta `INVESTMENT`. `enforce_investment_transfer_accounts` valida INSERT e
  UPDATE de `INVESTMENT_TRANSFER`: as contas devem ser do usuário, ativas, e a
  transferência deve ligar INVESTMENT com CHECKING/DIGITAL.
- Valuation é snapshot patrimonial: INSERT/UPDATE/soft-cancel de valuation não
  cria transaction nem altera saldo de conta.
- Movimento de investimento é transaction `INVESTMENT_TRANSFER`, altera as
  contas de origem/destino e não representa INCOME/EXPENSE. Correção e
  cancelamento são delegados ao PostgreSQL; cancelamento marca `cancelled_at` e
  preserva a linha e o log.
- `delete_investment_if_unused` rejeita saldo inicial na conta e qualquer
  valuation ou transaction histórica associada; valuation delete é cancelamento
  lógico, apesar do nome `delete_investment_valuation`.

## Limites e validação

Não foram criados endpoints de USE, pois o fluxo é o expense da Fase 2A. Não
foram criadas novas tabelas nem migrations além da correção reproduzida do
archive. Não foram alterados o banco remoto nem o frontend.

Testes de integração incluem lifecycle de reserve, saldo insuficiente, replay
cronológico, correção/cancelamento auditáveis, USE via despesa, bloqueios de
archive/delete, ownership A/B, restrição da conta INVESTMENT, valuation sem
movimento de caixa, transferências de investimento, saldo por conta, correção,
cancelamento lógico e OpenAPI.

No cenário canônico, o teste registra aporte de 25.000 centavos, uma despesa
realizada de 18.700 centavos e RELEASE de 6.300 centavos. O RELEASE permanece
somente como movimento da reserva, não gera INCOME, e o saldo derivado restante
é 18.700 centavos. Separadamente, o teste de expense `reserveUse` cobre o
vínculo USE de 6.300 centavos dentro de uma despesa de 25.000 centavos.

Validação executada: build, typecheck e lint passaram; 3 testes unitários
passaram; 47 testes de integração passaram; `start:dev` compilou com zero erros
e registrou `Nest application successfully started` na porta 3101. O processo
foi encerrado após a confirmação do bootstrap.

Pendências preservadas como `NEEDS_VALIDATION`:

- `Idempotency-Key` ainda não foi implementado.
- `TransactionRepository.listForMonth` ainda falta na interface do frontend.
- Retornos escalares versus envelopes REST permanecem em aberto.
- Fixed Bill `endsOn` não é exposto pelo frontend.
- Recurring Income `sourceName` não é persistido pelo RPC.
- `pay_fixed_bill_occurrence` usa configuração atual versus snapshot histórico.
- Rows `snake_case` dos repositórios Supabase precisam de adaptação quando o
  frontend migrar para respostas REST `camelCase`.
