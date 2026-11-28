# Finance API — Fase 5A: Loans e Debts

Status: implementada e validada contra o PostgreSQL local `db_finance_app`.

## Especificação de implementação

- Criar `LoansModule` e `DebtsModule` com controller, service, repository, DTOs e mappers explícitos.
- Derivar `userId` somente de `@CurrentUserId()` e executar cada SELECT/RPC sob `withUserTransaction()`.
- Delegar criação, pagamentos e undo às seis funções PostgreSQL existentes; não criar transactions financeiras separadas no NestJS.
- Listagens agregam somente pagamentos com `cancelled_at IS NULL`, preservam ordem por data descendente e status materializado pelo banco.
- Mapear respostas REST para camelCase e converter bigint usando `safeBigintToNumber`; anotar que os repositories Supabase atuais expõem rows snake_case e precisarão de adaptação quando o frontend migrar.
- Cobrir em integração os efeitos sobre saldos, tipos de transaction, transições de status, overpayment, undo lógico, ownership e proteção dos triggers.

## Contratos e endpoints previstos

| Método | Endpoint                            | Operação PostgreSQL              | Resposta                                          |
| ------ | ----------------------------------- | -------------------------------- | ------------------------------------------------- |
| GET    | `/api/v1/loans`                     | SELECT loans + repayments ativos | `200 Loan[]`                                      |
| POST   | `/api/v1/loans`                     | `create_loan_receivable`         | `201 { id }` (UUID do loan)                       |
| POST   | `/api/v1/loans/:id/repayments`      | `record_loan_repayment`          | `201 { id }` (UUID da transaction LOAN_REPAYMENT) |
| POST   | `/api/v1/loans/repayments/:id/undo` | `undo_loan_repayment`            | `204`                                             |
| GET    | `/api/v1/debts`                     | SELECT debts + payments ativos   | `200 Debt[]`                                      |
| POST   | `/api/v1/debts`                     | `create_debt`                    | `201 { id }`                                      |
| POST   | `/api/v1/debts/:id/payments`        | `record_debt_payment`            | `201 { id }` (UUID do debt_payment)               |
| POST   | `/api/v1/debts/payments/:id/undo`   | `undo_debt_payment`              | `204`                                             |

Todas as rotas exigem Bearer JWT. Dates permanecem strings civis `YYYY-MM-DD`,
centavos são inteiros seguros e o `userId` não aparece em DTO de entrada.

## Contratos frontend encontrados

`LoanRepository` expõe `listAll`, `create`, `repay` e `undoRepayment`;
`DebtRepository` expõe `listAll`, `create`, `pay` e `undoPayment`. As implementações
`SupabaseLoanRepository`/`SupabaseDebtRepository` retornam IDs escalares para
criação e pagamento e descartam o retorno de undo. `loan-queries.ts` e
`debt-queries.ts` invalidam as consultas de contas, saldos, transações,
histórico, dashboard e log financeiro depois das mutações. As telas e o
read-model de patrimônio derivam pago/restante a partir dos valores originais e
dos pagamentos recebidos; o status persistido é mantido e `CANCELLED` de debt é
filtrado pelo consumidor.

O frontend atual usa propriedades row em `snake_case`, inclusive arrays
`loan_repayments` e `debt_payments`. A API segue o contrato REST camelCase já
adotado pelas fases anteriores (`loanRepayments`, `debtPayments`) e converte
`bigint` para número seguro. Será necessário o mapper correspondente no futuro
ApiRepository do frontend; nenhum arquivo do frontend foi alterado.

## Funções PostgreSQL confirmadas

Assinaturas lidas no banco local por `pg_get_function_identity_arguments`,
`pg_get_function_result` e `pg_get_functiondef`:

```text
create_loan_receivable(
  p_person_name text, p_description text, p_original_amount_cents bigint,
  p_loan_date date, p_expected_payment_date date, p_source_account_id uuid
) RETURNS uuid

record_loan_repayment(
  p_loan_receivable_id uuid, p_amount_cents bigint, p_payment_date date,
  p_destination_account_id uuid
) RETURNS uuid -- transaction_id de LOAN_REPAYMENT

undo_loan_repayment(p_repayment_id uuid, p_reason text DEFAULT NULL)
  RETURNS uuid

create_debt(
  p_creditor_name text, p_description text, p_original_amount_cents bigint,
  p_debt_date date, p_expected_payment_date date
) RETURNS uuid

record_debt_payment(
  p_debt_id uuid, p_amount_cents bigint, p_payment_date date,
  p_source_account_id uuid
) RETURNS uuid -- debt_payments.id

undo_debt_payment(p_payment_id uuid, p_reason text DEFAULT NULL) RETURNS uuid
```

As seis operações executam na mesma conexão autenticada por
`withUserTransaction()`, que define `app.user_id` local à transação. Não foi
necessária migration.

## SQL direto, isolamento e respostas

As listagens fazem duas queries dentro da transação autenticada: primeiro
selecionam loan/debt com `WHERE user_id=$1`, ordenados pela respectiva data
descendente; depois selecionam pagamentos para os IDs retornados, também com
`user_id=$1`, excluem `cancelled_at IS NOT NULL` e agrupam por ID pai. O mapper
retorna camelCase, centavos convertidos por `safeBigintToNumber` e timestamps
ISO. Nenhum row PostgreSQL é enviado diretamente.

Antes de registrar repayment/payment, a API confirma o registro pai com
`WHERE id=$1 AND user_id=$2`; ownership ausente responde 404. Antes do undo,
confirma `id` e `user_id` da linha de pagamento. A função SQL ainda valida o
mesmo contexto e as contas. IDs de account do usuário B não podem ser usados em
operações do A; conta deve ser ativa e líquida (`CHECKING`, `DIGITAL` ou
`CASH`).

## Regras financeiras e estados confirmados

- `create_loan_receivable` ativa `app.loan_rpc`, cria `LOAN_DISBURSEMENT` e
  `loan_receivables` na mesma transação. O desembolso reduz a conta de origem e
  não é `EXPENSE`.
- `record_loan_repayment` bloqueia o loan, soma somente pagamentos ativos,
  rejeita valor acima do restante, ativa o contexto do guard, cria
  `LOAN_REPAYMENT` e `loan_repayments` e atualiza `OPEN` / `PARTIALLY_PAID` /
  `PAID`. O recebimento credita a conta e não é `INCOME`.
- `create_debt` cria apenas a obrigação; não cria transaction nem muda caixa.
- `record_debt_payment` bloqueia debt, valida restante/conta, cria
  `DEBT_PAYMENT` e `debt_payments` e atualiza o status. Pagamento reduz caixa,
  mas não é `EXPENSE`.
- Repayment/payment acima do saldo é rejeitado pela função com SQLSTATE `23514`,
  convertido pelo filtro central para HTTP 422. Loan/debt de outro usuário
  responde 404; violação do guard PostgreSQL `42501` vira 403.
- Os dois undos marcam o registro de pagamento e a transaction relacionada com
  `cancelled_at`, recalculam o status usando pagamentos ainda ativos e gravam
  snapshot em `financial_change_log`. Não há DELETE físico.
- `guard_loan_transactions` protege `LOAN_DISBURSEMENT` e `LOAN_REPAYMENT`
  exigindo `app.loan_rpc=on` e conta própria/ativa/líquida. O gatilho
  `transactions_guard_debt_payment_account` aplica regra equivalente a
  `DEBT_PAYMENT` com `app.debt_rpc=on`. UPDATE direto de tipo protegido sem o
  RPC recebe `42501`.

## Mapeamento repository → API

| Repository Supabase            | Endpoint API                      | Retorno do repository / HTTP   |
| ------------------------------ | --------------------------------- | ------------------------------ |
| `LoanRepository.listAll`       | `GET /loans`                      | Lista agregada; REST camelCase |
| `LoanRepository.create`        | `POST /loans`                     | UUID / `{ id }`                |
| `LoanRepository.repay`         | `POST /loans/:id/repayments`      | UUID de transaction / `{ id }` |
| `LoanRepository.undoRepayment` | `POST /loans/repayments/:id/undo` | void / `204`                   |
| `DebtRepository.listAll`       | `GET /debts`                      | Lista agregada; REST camelCase |
| `DebtRepository.create`        | `POST /debts`                     | UUID / `{ id }`                |
| `DebtRepository.pay`           | `POST /debts/:id/payments`        | UUID de payment / `{ id }`     |
| `DebtRepository.undoPayment`   | `POST /debts/payments/:id/undo`   | void / `204`                   |

## Testes

`test/phase5a.integration-spec.ts` cobre criação, listagem, loan partial/full,
debt partial/full, overpayment sem efeito parcial, saldos antes/depois, tipos
financeiros, undo lógico e status recalculado, account de outro usuário,
isolamento de registros, triggers de proteção e OpenAPI. Suite integrada com as
fases anteriores: 52 testes passaram.

## NEEDS_VALIDATION

- `Idempotency-Key` continua sem implementação.
- Os repositories Supabase tipam rows e propriedades aninhadas em `snake_case`,
  enquanto a API REST padronizada retorna camelCase. O futuro HTTP repository
  precisa mapear de volta para os tipos consumidos pelas telas.
- Há pendências transversais anteriores ainda fora deste escopo: a interface
  frontend `TransactionRepository.listForMonth`, retornos escalares/envelopes
  da proposta REST, campos/configurações Fixed Bill/Recurring Income e o uso de
  snapshot histórico em pagamento de fixed bill; consultar os docs das fases
  anteriores para detalhes.
