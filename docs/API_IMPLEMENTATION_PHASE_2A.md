# API Finance App — Implementação da Fase 2A

Status: FASE 2A — CONCLUÍDA. A correção de despesas vinculadas a orçamento foi validada após a migration `0002`.

## Escopo

Esta etapa adiciona consultas, histórico, criação, correção e cancelamento de despesas, receitas e transferências. Não implementa módulos de orçamento, reservas, cartões/faturas, recorrências, patrimônio, dashboard nem repositórios HTTP no frontend. A API continua conectada somente ao PostgreSQL local `db_finance_app`; o frontend continua no Supabase remoto.

## Arquitetura

`TransactionsModule` registra controller, service e repository sob o prefixo versionado `/api/v1`. As rotas usam o `JwtAuthGuard` global e derivam `userId` exclusivamente de `@CurrentUserId()`.

- Todas as mutações usam `DatabaseService.withUserTransaction()`, que mantém `BEGIN`, `set_config('app.user_id', userId, true)`, SQL/RPC e `COMMIT` na mesma conexão.
- Despesas usam `public.create_expense_with_budget`; correções e cancelamentos chamam as funções PostgreSQL correspondentes.
- Receitas e transferências usam `INSERT` SQL explícito em `public.transactions`, preservando constraints e triggers.
- Consultas diretas filtram `user_id`; joins de histórico também relacionam `user_id` nos dois lados.
- Mappers convertem linhas `snake_case` para `camelCase`, convertem `bigint` por `safeBigintToNumber` e mantêm datas civis como `YYYY-MM-DD`.
- `pg` agora mantém o tipo PostgreSQL `DATE` como string para impedir que o timezone do processo transforme data civil em timestamp.

## Endpoints

Todos exigem Bearer JWT. Criações retornam `201`; consultas, correções e cancelamentos retornam `200`. Cancelamentos retornam a transação atualizada, conforme o repositório Supabase atual.

| Método e rota | Comportamento / fonte de dados |
|---|---|
| `GET /transactions?month=YYYY-MM-01` | Linhas do mês, não canceladas, filtradas por usuário; não define ordenação, como a consulta Supabase atual. |
| `GET /transactions/all` | Linhas não canceladas do usuário, ordenadas por data e criação decrescentes. |
| `GET /transactions/history` | Histórico paginado, inclui canceladas; joins de contas, categorias, fontes, vínculos de orçamento e usos ativos de reserva. |
| `POST /transactions/expenses` | `SELECT * FROM public.create_expense_with_budget(...)`, incluindo `budgetPeriodId` e `reserveUse` opcionais. |
| `POST /transactions/incomes` | `INSERT` com tipo `INCOME`, conta de destino, fonte, projeto e notas. |
| `POST /transactions/transfers` | `INSERT` com tipo `TRANSFER`; origem e destino diferentes. |
| `PUT /transactions/expenses/:id` | `public.correct_expense(...)`. |
| `POST /transactions/expenses/:id/cancel` | `public.cancel_expense(...)`; cancelamento lógico, resposta `200` com linha atualizada. |
| `PUT /transactions/incomes/:id` | `public.correct_income(...)`. |
| `POST /transactions/incomes/:id/cancel` | `public.cancel_income(...)`; cancelamento lógico, resposta `200` com linha atualizada. |
| `PUT /transactions/transfers/:id` | `public.correct_transfer(...)`. |
| `POST /transactions/transfers/:id/cancel` | `public.cancel_transfer(...)`; cancelamento lógico, resposta `200` com linha atualizada. |

As mutações SQL são atômicas e todas as funções usam o contexto de usuário dentro da transação autenticada. O ID do usuário não é aceito em DTO/query/route.

## Contrato de histórico

`GET /transactions/history` aceita `month`, `searchTerm`, `transactionType`, `categoryId`, `accountId`, `isEssential`, `paymentMethod`, `page` e `pageSize`. `month` é obrigatório; `page` começa em zero, conforme o uso real do frontend; `pageSize` fica entre 1 e 100.

A resposta contém `entries`, `total`, `page`, `pageSize`, `accounts` e `categories`. Cada entrada inclui a transação em camelCase, `budgetPeriodId`, `reserveId`, `reserveUseAmountCents`, nomes da categoria/contas/fonte. A consulta de histórico inclui lançamentos cancelados, mas só associa vínculos ativos de orçamento e movimentos ativos `USE`, igual ao Supabase.

## Mapa frontend → API

| Repositório/método Supabase | Endpoint |
|---|---|
| `TransactionRepository.listForMonth` | `GET /transactions?month=...` |
| `TransactionRepository.listAll` | `GET /transactions/all` |
| `createExpense`, `createIncome`, `createTransfer` | `POST /transactions/expenses`, `/incomes`, `/transfers` |
| `correctExpense`, `correctIncome`, `correctTransfer` | `PUT /transactions/{kind}/:id` |
| `cancelExpense`, `cancelIncome`, `cancelTransfer` | `POST /transactions/{kind}/:id/cancel` |
| `TransactionHistoryRepository.listPage` | `GET /transactions/history` |

A futura implementação HTTP no frontend precisará converter os DTOs camelCase para os tipos `Tables<'transactions'>` em snake_case que ainda compõem a interface de domínio atual. Nenhum arquivo do frontend foi alterado.

## Regras preservadas

- Valores são inteiros seguros em centavos; `bigint` é validado antes da conversão para `number`.
- Datas civis são `YYYY-MM-DD`; competências exigem dia 1.
- Despesas rejeitam `CREDIT_CARD` e encaminham categoria, essencialidade, método, conta, período de orçamento e uso de reserva à função SQL.
- Receita exige conta de destino e fonte; transferência usa `TRANSFER`, exige contas diferentes e não é classificada como receita/despesa.
- Relações são verificadas para o usuário autenticado antes de operações diretas; FKs compostas e funções continuam ativas.
- Cancelamento não apaga linhas; as funções preenchem `cancelled_at`, mantêm o histórico e gravam `financial_change_log` conforme a implementação PostgreSQL.

## OpenAPI

Todos os endpoints aparecem em `/api/docs`. Os DTOs de request e resposta, filtros, paginação, enums, status e autenticação Bearer estão descritos no documento OpenAPI.

## Testes

`test/phase2a.integration-spec.ts` usa PostgreSQL local e cobre despesas, orçamento/reserva, filtros e histórico, receitas, transferências, centavos, relações de outro usuário, correções, auditoria, cancelamento lógico, listagens e OpenAPI. O teste de regressão de correção com orçamento verifica que o vínculo anterior fica cancelado, o novo fica ativo, os valores e o `financial_change_log` são atualizados e um `UPDATE` direto continua bloqueado pelo trigger. `npm run test:integration` inclui também a suíte Phase 1.

## Correção do guard de orçamento

A definição anterior de `public.guard_budget_linked_transaction_update()` bloqueava mudanças relevantes quando existia qualquer linha em `budget_transaction_links` para a transação. A tabela mantém o histórico com cancelamento lógico em `cancelled_at`; os índices únicos parciais `budget_transaction_links_transaction_unique` e `budget_transaction_links_purchase_unique` já definem como vigente apenas o vínculo com `cancelled_at IS NULL`.

`public.correct_expense()` seleciona o vínculo vigente, marca seu `cancelled_at`, atualiza a transação e insere o vínculo de orçamento substituto dentro da mesma operação. O trigger disparava no passo de atualização e ainda encontrava a linha histórica já cancelada. A migration `database/migrations/0002_fix_budget_linked_expense_correction.sql` ajusta apenas o predicado do guard para considerar vínculos vigentes (`cancelled_at IS NULL`). Não altera a função financeira, constraints, triggers, histórico ou regras de orçamento.

O guard continua rejeitando `UPDATE` direto de tipo, proprietário, data, valor ou categoria sempre que existe vínculo vigente. O fluxo autorizado de `correct_expense` passa porque cancela o vínculo antigo antes de atualizar; o vínculo substituto é inserido após a atualização. A transação mantém atomicidade e os vínculos antigos permanecem no histórico.

## Limitações e NEEDS_VALIDATION

- **NEEDS_VALIDATION — Idempotency-Key:** a proposta o descreve, mas não existe implementação na Fase 1. Não foi criada infraestrutura de idempotência nesta etapa.
- **NEEDS_VALIDATION — interface frontend:** `SupabaseTransactionRepository.listForMonth()` e `movement-month-summary.ts` usam esse método, mas `finance-app/src/data/repositories/transaction-repository.ts` não o declara. O backend já oferece `GET /transactions?month=...`. Patch recomendado para o repositório frontend, fora do escopo e não aplicado: adicionar `listForMonth(monthStart: string): Promise<Transaction[]>;` a `TransactionRepository`.
- `/transactions?month` mantém a ausência de ordenação explícita do Supabase; o resultado relativo não é garantido pelo PostgreSQL.
- A migration `0002` foi aplicada somente ao PostgreSQL local `db_finance_app`. Nenhum frontend, Supabase remoto ou migration antiga foi alterado.
