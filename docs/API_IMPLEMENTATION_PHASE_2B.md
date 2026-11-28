# Finance API — Fase 2B: Budgets, Periods e Monthly Bootstrap

Status: FASE 2B — implementada; validação automatizada concluída.

## Escopo e arquitetura

Esta fase cobre somente budgets, budget periods, uso do período e bootstrap mensal. Continua usando NestJS 11, `pg`/node-postgres e SQL explícito sobre o banco local `db_finance_app`. Nenhum módulo Prisma, frontend HTTP repository, Card, Reserve, Fixed Bill ou Recurring Income será implementado.

Operações dependentes de `app.current_user_id()` rodam em `DatabaseService.withUserTransaction(userId, callback)`: `BEGIN`, `set_config('app.user_id', userId, true)`, SQL/RPC na mesma conexão e `COMMIT`/`ROLLBACK`. `userId` vem do JWT. Leituras diretas também filtram `user_id`.

## Contratos frontend encontrados

| Interface/método real | Implementação Supabase e consumidor | Contrato API |
|---|---|---|
| `BudgetRepository.listAll()` | `SupabaseBudgetRepository`; `budget-queries.ts`, dashboard; select em `budgets`, `starts_on DESC`, `created_at DESC` | `GET /budgets` |
| `BudgetRepository.create(input)` | insert em `budgets`; `create-budget.ts` prepara `name`, `categoryId`, `monthlyAmountCents`, `startsOn`, `endsOn`, `isActive` | `POST /budgets` |
| `BudgetPeriodRepository.generateForMonth(month)` | RPC `generate_budget_periods({p_period_month})`; chamado antes das leituras de períodos e escolhas | `POST /budget-periods/generate`, `{month}` |
| `BudgetPeriodRepository.listForMonth(month)` | select em `budget_periods` por usuário/mês, ordenado por `created_at ASC` | `GET /budget-periods?month=YYYY-MM-01` |
| `BudgetPeriodRepository.listChoicesForMonth(month)` | periods + budgets do usuário + `listUsageForMonth`; calcula restante | `GET /budget-periods/choices?month=YYYY-MM-01` |
| `BudgetPeriodRepository.listUsageForMonth(month)` | RPC `get_budget_period_usage({p_period_month})` | `GET /budget-periods/usage?month=YYYY-MM-01` |
| `MonthlyCycleRepository.bootstrapThrough(month)` | `SupabaseMonthlyCycleRepository`; RPC `bootstrap_financial_month({p_period_month})`, usado por `use-dashboard-summary.ts` | `POST /financial-months/bootstrap`, `{month}` |

Não existe arquivo/interface chamado `FinancialMonthRepository` no frontend atual; o contrato equivalente chama-se `MonthlyCycleRepository`.

As interfaces atuais de geração e bootstrap retornam `Promise<number>` e as implementações Supabase retornam o escalar do RPC. Por isso os endpoints de ação responderão com o número JSON (`generated` ou `initialized` como conceito), embora a proposta REST ilustre objetos `{generated}`/`{initialized}`. A assinatura efetivamente usada pelo app tem prioridade.

## Funções PostgreSQL verificadas

As assinaturas foram lidas do banco por `pg_get_function_identity_arguments`, `pg_get_function_result` e `pg_get_functiondef`:

- `public.generate_budget_periods(p_period_month date) RETURNS integer`.
- `public.get_budget_period_usage(p_period_month date) RETURNS TABLE(budget_period_id uuid, used_amount_cents bigint)`.
- `public.bootstrap_financial_month(p_period_month date) RETURNS integer`.

`generate_budget_periods` exige o primeiro dia do mês e contexto autenticado; inclui budgets do usuário ativos/não arquivados cuja vigência alcance o mês alvo, materializa os meses desde `starts_on` até o alvo, e usa `ON CONFLICT (budget_id, period_month) DO NOTHING`. Retorna quantas linhas inseriu; chamadas repetidas são naturalmente idempotentes e retornam zero se nada novo puder ser inserido.

`get_budget_period_usage` exige o primeiro dia por parâmetro e calcula por período: soma `amount_cents` de vínculos ativos a `EXPENSE` não cancelada ou `total_amount_cents` de compra de cartão não cancelada. Vínculos cancelados e transactions/purchases canceladas não consomem. A função não inclui `INCOME` ou `TRANSFER`. Retorna somente `used_amount_cents`; reserva, remaining e overrun são combinados no contrato de períodos/choices como no frontend.

`bootstrap_financial_month` exige contexto autenticado, primeiro dia e usa advisory transaction lock por usuário. Parte do mês seguinte ao último `financial_months` do usuário (ou do próprio alvo se não houver registro), percorre os meses até o alvo e, em cada um, executa nesta ordem `generate_fixed_bill_occurrences`, `generate_budget_periods`, `generate_recurring_income_occurrences`, e registra `financial_months`. Retorna a quantidade de meses inicializados. Se o alvo já foi inicializado, retorna zero; lacunas até um alvo posterior são preenchidas.

## Efeitos colaterais do bootstrap

Além de `financial_months`, a função pode criar `fixed_bill_occurrences`, `budget_periods` e `recurring_income_occurrences` com snapshots e valores definidos pelas respectivas funções. A API nesta fase não implementa endpoints nem regras desses domínios auxiliares. Testes validam apenas os efeitos PostgreSQL existentes.

## Endpoints e mapeamento

| Método/rota | Origem de dados | Resposta prevista |
|---|---|---|
| `GET /budgets` | `SELECT public.budgets` filtrado por `user_id` e ordenado como Supabase | array de budgets camelCase |
| `POST /budgets` | `INSERT public.budgets`; valida categoria do mesmo usuário | budget criado camelCase, `201` |
| `POST /budget-periods/generate` | função `generate_budget_periods` na transação autenticada | número de períodos inseridos, `200` |
| `GET /budget-periods?month=...` | `SELECT public.budget_periods` por `user_id` e competência | array camelCase |
| `GET /budget-periods/choices?month=...` | periods + budgets por usuário e função usage | choices compatíveis com `BudgetPeriodChoice` |
| `GET /budget-periods/usage?month=...` | função `get_budget_period_usage` na transação autenticada | `[{budgetPeriodId, usedAmountCents}]` |
| `POST /financial-months/bootstrap` | função `bootstrap_financial_month` na transação autenticada | número de meses inicializados, `200` |

Competências usam data civil `YYYY-MM-01`; dinheiro é bigint/centavos e passa por `safeBigintToNumber`. Nenhuma rota aceita `userId` do cliente.

## OpenAPI e erros

Os sete endpoints estão documentados em `/api/docs` com Bearer auth, request DTOs, parâmetros de competência, shapes de resposta e status (`201` para criação de budget; `200` para consultas e ações RPC). SQLSTATEs conhecidos continuam sendo tratados pelo filtro global da API; SQL interno e stack trace não são retornados.

## Validação e testes

`test/phase2b.integration-spec.ts` cobre criação/listagem de budgets e isolamento, geração idempotente, períodos, choices/usage, cenário 20.000/7.000/13.000, correção para 9.000/11.000, cancelamento lógico refletido no uso, income/transfer sem consumo, validação de bigint, datas, UUIDs e bootstrap repetido com efeitos de templates SQL. A suíte integrada com Fases 1 e 2A passou com 22 testes em 3 suites; os testes unitários passaram com 3 testes em 3 suites. Build, typecheck, lint e bootstrap Nest também passaram.

O teste de regressão da Fase 2A (`correctExpense` com budget link e bloqueio de UPDATE direto) permanece obrigatório.

## Diferenças e NEEDS_VALIDATION

- `Idempotency-Key` continua fora de escopo.
- O frontend não declara uma interface chamada `FinancialMonthRepository`; o contrato confirmado é `MonthlyCycleRepository.bootstrapThrough()`.
- **NEEDS_VALIDATION — envelope de retorno na proposta:** `API_CONTRACT_PROPOSAL.md` sugere `{generated}`/`{initialized}`, mas as interfaces/implementações Supabase retornam `Promise<number>`/RPC escalar. A API preserva o contrato frontend com resposta JSON escalar; a proposta deve ser alinhada em revisão futura.
