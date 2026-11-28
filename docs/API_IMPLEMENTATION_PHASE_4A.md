# Finance API — Implementação da Fase 4A

Status: implementada e validada contra o PostgreSQL local.

## Contratos encontrados

O frontend define `FixedBillRepository` (`listAll`, `create`,
`updateConfiguration`, `deactivate`, `deleteIfUnused`) e
`FixedBillOccurrenceRepository` (`generateForMonth`, `listForMonth`, `pay`,
`undoPayment`). `SupabaseFixedBillRepository` implementa as duas interfaces.
`fixed-bill-queries.ts` gera o mês antes de listar as ocorrências.

`RecurringIncomeRepository` define `listAll`, `create`, `updateConfiguration`,
`deactivate`, `deleteIfUnused`, `generateThroughMonth`, `listForMonth`,
`confirmReceipt` e `undoReceipt`. `SupabaseRecurringIncomeRepository` implementa
esses métodos. O dashboard inicializa o mês via `bootstrap_financial_month` e
depois chama as funções de geração; todas são idempotentes.

| Repository                  | Endpoint                                                     | SQL/RPC e retorno HTTP                                                               |
| --------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Fixed bills `listAll`       | `GET /api/v1/fixed-bills`                                    | SELECT por usuário; `200 FixedBill[]`                                                |
| Fixed bills `create`        | `POST /api/v1/fixed-bills`                                   | INSERT por usuário; `201 FixedBill`                                                  |
| `updateConfiguration`       | `PUT /api/v1/fixed-bills/:id`                                | `update_fixed_bill_configuration`; `200 FixedBill`                                   |
| `deactivate`                | `POST /api/v1/fixed-bills/:id/deactivate`                    | `deactivate_fixed_bill`; `204`                                                       |
| `deleteIfUnused`            | `DELETE /api/v1/fixed-bills/:id`                             | `delete_fixed_bill_if_unused`; `204`                                                 |
| `generateForMonth`          | `POST /api/v1/fixed-bill-occurrences/generate`               | `generate_fixed_bill_occurrences`; `200` com inteiro escalar                         |
| `listForMonth`              | `GET /api/v1/fixed-bill-occurrences?month=...`               | SELECT por usuário e competência; `200 Occurrence[]`                                 |
| `pay`                       | `POST /api/v1/fixed-bill-occurrences/:id/payments`           | `pay_fixed_bill_occurrence`; `204` (o repository frontend descarta o UUID retornado) |
| `undoPayment`               | `POST /api/v1/fixed-bill-occurrences/:id/undo-payment`       | `undo_fixed_bill_payment`; `204`                                                     |
| Recurring incomes `listAll` | `GET /api/v1/recurring-incomes`                              | SELECT por usuário; `200 RecurringIncome[]`                                          |
| Recurring incomes `create`  | `POST /api/v1/recurring-incomes`                             | INSERT por usuário; `201 RecurringIncome`                                            |
| `updateConfiguration`       | `PUT /api/v1/recurring-incomes/:id`                          | `update_recurring_income_configuration`; `200 RecurringIncome`                       |
| `deactivate`                | `POST /api/v1/recurring-incomes/:id/deactivate`              | `deactivate_recurring_income`; `204`                                                 |
| `deleteIfUnused`            | `DELETE /api/v1/recurring-incomes/:id`                       | `delete_recurring_income_if_unused`; `204`                                           |
| `generateThroughMonth`      | `POST /api/v1/recurring-income-occurrences/generate`         | `generate_recurring_income_occurrences`; `200` com inteiro escalar                   |
| `listForMonth`              | `GET /api/v1/recurring-income-occurrences?month=...`         | SELECT com fonte e transaction associadas; `200 Occurrence[]`                        |
| `confirmReceipt`            | `POST /api/v1/recurring-income-occurrences/:id/receipts`     | `confirm_recurring_income_occurrence`; `201 { transactionId }`                       |
| `undoReceipt`               | `POST /api/v1/recurring-income-occurrences/:id/undo-receipt` | `undo_recurring_income_receipt`; `204`                                               |

Todas as rotas exigem Bearer JWT. `userId` vem do claim `sub`; nenhum DTO o
aceita. As rotas de mês recebem `YYYY-MM-01`; datas de pagamento/recebimento são
datas civis. Os mappers convertem `snake_case` para `camelCase` e `bigint` por
`safeBigintToNumber`.

## Assinaturas e comportamento PostgreSQL verificados

As assinaturas foram obtidas com `pg_get_function_identity_arguments` e os
corpos com `pg_get_functiondef` no banco local `db_finance_app`.

```text
generate_fixed_bill_occurrences(p_period_month date) RETURNS integer
pay_fixed_bill_occurrence(p_occurrence_id uuid, p_amount_cents bigint,
  p_payment_date date, p_source_account_id uuid,
  p_payment_method payment_method, p_is_essential boolean) RETURNS uuid
undo_fixed_bill_payment(p_occurrence_id uuid, p_reason text) RETURNS uuid
update_fixed_bill_configuration(p_id uuid, p_name text, p_category_id uuid,
  p_estimated_amount_cents bigint, p_expected_day smallint,
  p_starts_on date, p_ends_on date, p_reason text) RETURNS fixed_bills
deactivate_fixed_bill(p_fixed_bill_id uuid, p_reason text) RETURNS boolean
delete_fixed_bill_if_unused(p_id uuid, p_reason text) RETURNS boolean

generate_recurring_income_occurrences(p_period_month date) RETURNS integer
confirm_recurring_income_occurrence(p_occurrence_id uuid,
  p_amount_cents bigint, p_received_date date,
  p_destination_account_id uuid) RETURNS uuid
undo_recurring_income_receipt(p_occurrence_id uuid, p_reason text) RETURNS uuid
update_recurring_income_configuration(p_id uuid, p_name text,
  p_description text, p_amount_cents bigint, p_income_source_id uuid,
  p_work_name text, p_expected_day smallint, p_destination_account_id uuid,
  p_starts_on date, p_ends_on date, p_reason text) RETURNS recurring_incomes
deactivate_recurring_income(p_id uuid, p_reason text) RETURNS boolean
delete_recurring_income_if_unused(p_id uuid, p_reason text) RETURNS boolean
bootstrap_financial_month(p_period_month date) RETURNS integer
```

`generate_fixed_bill_occurrences` gera somente a competência solicitada e
retorna o número inserido. Usa `ON CONFLICT ... DO NOTHING`; considera
configuração ativa/não arquivada e início/fim. Com `expected_day = NULL`, não
cria uma data exibível; continua elegível conforme o mês de início e a vigência.

`generate_recurring_income_occurrences` gera todas as competências elegíveis
desde o mês de início até o mês informado, retornando quantas inseriu. A
unicidade por configuração/competência e `ON CONFLICT DO NOTHING` tornam
chamadas repetidas seguras. `resolve_monthly_recurrence` define que, com
`expected_day = NULL`, a competência do mês inicial recebe `starts_on` como
`expected_date` e as competências posteriores recebem `NULL`.

`bootstrap_financial_month` usa advisory transaction lock por usuário e avança
da última competência registrada até a solicitada. Em cada mês chama geração de
Fixed Bill, Budget Period e Recurring Income e insere `financial_months` com
`ON CONFLICT DO NOTHING`. A API não replica esses efeitos em TypeScript.

O update de Fixed Bill materializa a competência corrente antes de atualizar a
configuração. O update de Recurring Income materializa competências até o mês
corrente antes do update. Assim, valores e snapshots já gravados não são
reescritos. Os triggers confirmados são:

- `fixed_bill_occurrence_config_snapshot`: antes do INSERT, preenche
  `name_snapshot` e `category_id_snapshot` se estiverem ausentes.
- `recurring_income_occurrence_config_snapshot`: antes do INSERT, preenche
  nome, descrição, contexto de trabalho e conta de destino se ausentes.
- `fixed_bill_start_immutable_after_materialization`: proíbe mudar `starts_on`
  após qualquer ocorrência; se `ends_on` já era não nulo, não permite limpá-lo.
- `recurring_income_start_immutable_after_materialization`: proíbe mudar
  `starts_on` após ocorrência.
- `recurring_incomes_require_active_source`: INSERT/UPDATE exige fonte do mesmo
  usuário e ativa.

Desativar altera `is_active=false` e registra `financial_change_log`; histórico
permanece e a geração deixa de criar novas ocorrências. Excluir usa as funções
`*_if_unused`: se já existe ocorrência, retorna regra de domínio; se não,
registra snapshot de DELETE e remove a configuração.

`pay_fixed_bill_occurrence` aceita apenas ocorrência PENDING, valor inteiro
positivo seguro, conta ativa do usuário e método fora de `CREDIT_CARD`. Cria uma
única transaction `EXPENSE` e atualiza a ocorrência para PAID com o valor real.
O teste confirmou estimativa de 150000 e pagamento de 148000: a despesa é
148000 e a ocorrência mantém `reservedAmountCents=150000` e
`actualAmountCents=148000`. Undo cancela logicamente a transaction, preserva o
registro e o financial change log, e retorna a ocorrência a PENDING.

`confirm_recurring_income_occurrence` aceita somente EXPECTED, exige conta de
destino ativa do usuário, cria uma única transaction INCOME com o valor recebido
e marca a ocorrência RECEIVED. EXPECTED não cria transaction. Undo preenche
`cancelled_at` na transaction, retorna a ocorrência a EXPECTED e registra log.
Teste: esperado 500000, recebido 490000; a transaction é 490000 e o snapshot
esperado continua 500000.

## Queries diretas e isolamento

As consultas e INSERT diretos filtram/definem `user_id` derivado do JWT. Antes
do INSERT de Fixed Bill a API confirma a categoria do usuário. Antes do INSERT
de Recurring Income confirma a fonte ativa e, quando informada, a conta do
usuário. As listagens usam `WHERE user_id=$1`; ocorrências recorrentes juntam
fonte e transaction com igualdade de `user_id` nos joins.

Toda consulta e função RPC executa em `withUserTransaction(userId, ...)`, que
configura `app.user_id` e reutiliza o mesmo `PoolClient`. Não há acesso ao
Supabase remoto nem escrita dupla. Erros PostgreSQL conhecidos usam o filtro
global da API; UUID, data civil, mês, enums e centavos são validados nos DTOs.

## NEEDS_VALIDATION

- O contrato real `FixedBillData` do frontend não tem `endsOn`; o modelo e a
  proposta REST têm `endsOn`, e esta API aceita o campo opcional suportado pelo
  PostgreSQL. Validar se o app deve expor esse término.
- `RecurringIncomeInput` contém `sourceName`, mas o RPC Supabase de
  `updateConfiguration` e a função SQL `update_recurring_income_configuration`
  não recebem nem atualizam `source_name`. Esta API preserva esse comportamento;
  validar se o campo é histórico/obsoleto ou deveria ser editável.
- A função `pay_fixed_bill_occurrence` usa o nome e a categoria da configuração
  corrente para a EXPENSE, enquanto a ocorrência mantém `name_snapshot` e
  `category_id_snapshot`. O snapshot da ocorrência não muda, mas ainda precisa
  de decisão explícita se o lançamento realizado deve usar a configuração
  histórica ou a configuração atual.
- O repository Supabase retorna número escalar na geração e UUID escalar em
  `confirmReceipt`; a proposta REST descreve `201 { transactionId }` para o
  recebimento. A API preserva números escalares da geração e segue o envelope
  proposto para o recebimento; a questão geral de escalares versus envelopes
  continua pendente.
- `Idempotency-Key` continua fora do escopo.
- `TransactionRepository.listForMonth` continua ausente da interface do
  frontend, conforme anotado na Fase 2A.

## Testes

`test/phase4a.integration-spec.ts` executa contra PostgreSQL real e cobre
criação/listagem/update/deactivate/delete, snapshots antes/depois de alteração,
imutabilidade de início materializado, expectedDay nulo, geração idempotente,
ocorrência PENDING, pagamento de 148000 sobre reserva 150000, undo lógico,
EXPECTED sem INCOME, recebimento de 490000 sobre esperado 500000, undo de
recebimento, validação da fonte ativa e ownership A/B. Também verifica o
bootstrap dos dois tipos de ocorrência e que geração manual posterior não
duplica o resultado.
