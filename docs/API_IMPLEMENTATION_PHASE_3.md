# Finance API — Implementação da Fase 3

Status: implementada e validada; o ciclo de vida das parcelas após
cancelamento está documentado abaixo.

## Arquitetura

`CardsModule` contém controller, service, repository, DTOs e mappers. As rotas
estão sob `/api/v1`, protegidas pelo guard global JWT. `userId` vem do `sub` do
token; não existe campo para informá-lo no cliente. CRUDs diretos sempre usam
`user_id`; funções que consultam `app.current_user_id()` executam dentro de
`DatabaseService.withUserTransaction()`, na mesma conexão que configura
`set_config('app.user_id', ..., true)`.

O runtime segue NestJS → `pg` → PostgreSQL local `db_finance_app`. Nenhuma
migration foi necessária. Nenhuma chamada do frontend foi alterada.

## Contratos encontrados e mapeamento

Os contratos foram conferidos em `CardRepository`, `CreditPurchaseRepository`,
`CardStatementRepository`, `CardStatementPaymentRepository` e
`FutureInstallmentRepository` e suas implementações `Supabase*`.

| Método de repository | Endpoint | Implementação |
|---|---|---|
| `CardRepository.listActive/listAll` | `GET /cards?active=true` / `GET /cards` | `SELECT cards WHERE user_id`, filtro ativo opcional, ativos primeiro e nome |
| `create` | `POST /cards` | `INSERT public.cards` |
| `updateMetadata` | `PATCH /cards/:id` | `UPDATE ... WHERE user_id=$1 AND id=$2`; só nome/instituição, conforme interface |
| `archive/reactivate` | `POST /cards/:id/archive`, `/reactivate` | `UPDATE cards` do usuário, `is_active` e `archived_at` |
| `CreditPurchaseRepository.create` | `POST /cards/:cardId/purchases` | `public.create_credit_purchase(...)` |
| `createInProgressPurchase` | `POST /cards/:cardId/purchases/in-progress` | `public.create_in_progress_credit_purchase(...)` |
| `correctStructure` | `PUT /cards/purchases/:id/structure` | `public.correct_credit_purchase_structure(...)` |
| `cancel` | `POST /cards/purchases/:id/cancel` | `public.cancel_credit_purchase(...)` |
| `CardStatementRepository.list(today)` | `GET /card-statements?today=YYYY-MM-DD` | leitura agregada de statements, cards, installments, payments, purchases e categories |
| `updatePurchaseDetails` | `PATCH /cards/purchases/:id/details` | `public.update_credit_purchase_details(...)` |
| `listCancelledPurchases` | `GET /cards/purchases/cancelled` | `public.list_cancelled_credit_purchases()` |
| `FutureInstallmentRepository.listForStatementMonth` | `GET /cards/installments?statementMonth=YYYY-MM-01` | `SELECT credit_installments WHERE user_id AND statement_month` |
| `CardStatementPaymentRepository.pay` | `POST /card-statements/:id/payments` | `public.pay_card_statement(...)` |

`CardStatementSummary` conserva `id`, cartão, competência, fechamento,
vencimento, status resolvido com a data civil enviada, total pago/total devido,
parcelas enriquecidas e categorias ativas. `MonthlyInstallment` retorna os dois
campos usados pelo frontend: `statementMonth` e `amountCents`.

## Endpoints e respostas

Todas as rotas exigem Bearer JWT.

| Método e rota | Request | Resposta |
|---|---|---|
| `GET /cards[?active=true\|false]` | filtro opcional | `200 Card[]` camelCase |
| `POST /cards` | `name`, `institutionName?`, `closingDay`, `dueDay`, `creditLimitCents?` | `201 Card` |
| `PATCH /cards/:id` | `name`, `institutionName?` | `200 Card` |
| `POST /cards/:id/archive` | — | `204` |
| `POST /cards/:id/reactivate` | — | `204` |
| `POST /cards/:cardId/purchases` | `purchaseDate`, `description`, `totalAmountCents`, `categoryId`, `isEssential`, `installmentCount`, `firstStatementMonth`, `notes?` | `201 { id }` |
| `POST /cards/:cardId/purchases/in-progress` | campos da compra, `paidInstallmentCount`, `firstPendingStatementMonth` | `201 { id }` |
| `PUT /cards/purchases/:id/structure` | `cardId`, `purchaseDate`, `totalAmountCents`, `installmentCount`, `firstStatementMonth`, `trackingStartInstallment`, `reason?` | `204` |
| `PATCH /cards/purchases/:id/details` | `description`, `notes`, `categoryId`, `isEssential`, `reason?` | `204` |
| `POST /cards/purchases/:id/cancel` | `reason?` | `204` |
| `GET /cards/purchases/cancelled` | — | `200 [{ id, description, cancelledAt }]` |
| `GET /cards/installments?statementMonth=YYYY-MM-01` | competência civil | `200 [{ statementMonth, amountCents }]` |
| `GET /card-statements?today=YYYY-MM-DD` | data civil para status temporal | `200 CardStatementSummary[]` |
| `POST /card-statements/:id/payments` | `sourceAccountId`, `amountCents`, `paymentDate` | `200 { paymentId, transactionId, statementId, amountCents, pendingAmountCents, status }` |

Criação e pagamento usam centavos inteiros, limitados a
`Number.MAX_SAFE_INTEGER`. IDs são UUIDs; datas de compra e pagamento são datas
civis; meses de fatura são `YYYY-MM-01`.

## Funções PostgreSQL verificadas

As assinaturas foram obtidas no banco local usando
`pg_get_function_identity_arguments`, `pg_get_function_result` e
`pg_get_functiondef`:

```text
create_credit_purchase(
  p_card_id uuid, p_purchase_date date, p_description text,
  p_total_amount_cents bigint, p_category_id uuid, p_is_essential boolean,
  p_installment_count integer, p_first_statement_month date, p_notes text,
  p_installments jsonb
) RETURNS uuid

create_in_progress_credit_purchase(
  p_card_id uuid, p_purchase_date date, p_description text,
  p_total_amount_cents bigint, p_category_id uuid, p_is_essential boolean,
  p_installment_count integer, p_tracking_start_installment integer,
  p_first_statement_month date, p_first_pending_statement_month date,
  p_notes text, p_installments jsonb
) RETURNS uuid

correct_credit_purchase_structure(
  p_purchase_id uuid, p_card_id uuid, p_purchase_date date,
  p_total_amount_cents bigint, p_installment_count integer,
  p_first_statement_month date, p_tracking_start_installment integer,
  p_installments jsonb, p_reason text
) RETURNS uuid

cancel_credit_purchase(p_purchase_id uuid, p_reason text DEFAULT NULL) RETURNS boolean
update_credit_purchase_details(
  p_purchase_id uuid, p_description text, p_notes text,
  p_category_id uuid, p_is_essential boolean, p_reason text
) RETURNS credit_purchases
list_cancelled_credit_purchases()
  RETURNS TABLE(purchase_id uuid, description text, cancelled_at timestamptz)
pay_card_statement(
  p_statement_id uuid, p_source_account_id uuid,
  p_amount_cents bigint, p_payment_date date
) RETURNS jsonb
get_card_statement_commitment(p_statement_month date) RETURNS bigint
get_dashboard_card_installment_breakdown(p_period_month date)
  RETURNS TABLE(essential_cents bigint, non_essential_cents bigint)
link_credit_purchase_to_budget(
  p_credit_purchase_id uuid, p_budget_period_id uuid
) RETURNS uuid
```

As duas últimas funções do mapa foram inspecionadas porque são usadas pelos
consumidores do dashboard e pela integração de budget, mas não foram expostas
nesta fase: dashboard está fora do escopo e o frontend não chama a função de
link de compras a budget.

## Parcelas e compras em andamento

As funções existentes recebem JSONB com as parcelas; para manter PostgreSQL
como autoridade de rateio, a API constrói esse JSON **na própria consulta SQL**
com `generate_series`, divisão inteira e resto (`bigint / integer` e `%`). Não
há divisão monetária em TypeScript. As funções SQL validam sequência, soma e
competência antes de gravar os registros.

Para `100` centavos e `3` parcelas, o SQL gera `34 + 33 + 33` e meses
consecutivos. O teste de integração confirmou soma exatamente igual a `100`.
Para compra em andamento, o contrato real de entrada do frontend usa
`paidInstallmentCount` e `firstPendingStatementMonth`. A API deriva o número da
primeira parcela acompanhada e o primeiro mês histórico em SQL; somente as
parcelas pendentes são materializadas, mantendo `tracking_start_installment`
para indicar as anteriores já pagas.

Correção estrutural permanece separada da atualização de detalhes. A função
estrutural verifica faturas fechadas/pagas, links de budget, pagamentos,
sequência e grava `financial_change_log`. Detalhes usam outra função e também
gravam a auditoria. Nenhuma operação apaga uma compra.

## Faturas e pagamentos

A listagem replica a composição Supabase: statement e cartão; parcelas com
descrição/categoria/notas/essencialidade e metadados da compra; total das
parcelas; total dos pagamentos; categorias ativas. A consulta aplica ownership
em cada tabela/join. O status OPEN é resolvido contra `today` usando a mesma
regra de data civil do domínio; CLOSED e PAID persistem.

`pay_card_statement` valida statement, conta do mesmo usuário, saldo e valor do
pagamento, então cria `transactions.transaction_type = CARD_PAYMENT` e
`card_statement_payments`. Não cria `EXPENSE`: a compra continua representada
por `credit_purchases`/`credit_installments`; o pagamento é liquidação da
obrigação. Pagamento parcial é suportado. Overpayment é rejeitado pela função
com SQLSTATE `P0001`; o filtro central responde `409` amigável.

## Budget integration

O PostgreSQL possui `link_credit_purchase_to_budget(uuid, uuid)`, e
`get_budget_period_usage` já considera compras de cartão ligadas e não
canceladas. `create_credit_purchase` não aceita `budgetPeriodId`, e o
`SupabaseCreditPurchaseRepository` atual não chama a função de link. Portanto a
API não adicionou parâmetro/endpoint que o frontend não usa. O teste integrado
usa a função de link somente para fixture; confirma uso pelo endpoint da Fase
2B, bloqueio de correção estrutural enquanto o link está ativo e uso zero após
cancelamento lógico da compra.

## Credit installment lifecycle after purchase cancellation

**Decisão: KEEP_DELETE.** `credit_installments` é a materialização operacional
do cronograma vigente da compra. O cancelamento lógico fica registrado na linha
de `credit_purchases` por `cancelled_at`; as linhas operacionais das parcelas
são removidas pela função PostgreSQL, e seu estado completo anterior é
preservado no `financial_change_log`. Não foi criada migration nem alterada a
função.

As evidências apontam para uma remoção intencional, não para uma exclusão
acidental de histórico:

- A migration Supabase `20260930250000_fin134_card_purchase_structural_corrections.sql`
  define `cancel_credit_purchase` com `DELETE` após copiar as linhas completas
  para `v_old_installments`. A mesma migration usa o mesmo padrão ao corrigir a
  estrutura: snapshot das parcelas antigas, remoção da projeção e gravação da
  nova estrutura, com `before_data` e `after_data` no log.
- O schema não tem `cancelled_at`, status ou outro campo de ciclo de vida em
  `credit_installments`. A restrição única por compra e número de parcela não
  é parcial; preservar versões antigas na mesma tabela conflitaria com o
  cronograma substituto sem uma mudança de modelo e de consultas.
- Os consumidores atuais de faturas, compromisso mensal, resumo do dashboard e
  parcelas futuras leem diretamente `credit_installments` e não filtram compra
  cancelada. O DELETE tira a compra cancelada desses resultados sem introduzir
  filtros divergentes em cada consumidor.
- `cancel_credit_purchase` valida statements fechados/pagos e pagamentos antes
  da exclusão, marca a compra cancelada e registra atomicamente o snapshot.
  O registro da compra permanece consultável; a RPC `list_cancelled_credit_purchases`
  lê essa linha cancelada.

O `before_data.purchase` guarda a linha integral de `credit_purchases`; o
`before_data.installments` guarda cada linha integral da agenda, incluindo
identificador, número e quantidade, valor em centavos, competência, cartão,
statement e timestamps. Isso permite reconstruir compra e cronograma originais.
O snapshot não incorpora o vínculo de orçamento; esse vínculo permanece na
tabela `budget_transaction_links` e a função de usage exclui a compra quando
`credit_purchases.cancelled_at` não é nulo. A auditoria visual do frontend
resume as parcelas por número, valor e mês, enquanto os dados completos seguem
disponíveis no JSON de auditoria.

O teste de integração cancela uma compra de 100 centavos em três parcelas e
confirma `34 + 33 + 33`, a compra ainda presente e cancelada, zero linhas
operacionais de parcelas, snapshot integral e lista de canceladas funcional.
Também confirma que a fatura e a consulta de parcelas futuras não incluem o
cronograma removido, e que uma compra ligada a orçamento deixa de consumir
usage enquanto o vínculo histórico permanece.

## Testes e validação

`test/phase3.integration-spec.ts` cobre cards e ciclo de vida, ownership A/B,
criação/rateio `100/3`, meses consecutivos, ausência de EXPENSE na compra,
listagens de fatura/parcelas, compra em andamento, correção estrutural e de
detalhes, auditoria, regra de budget, cancelamento e snapshot, pagamentos
parciais, pagamento completo, overpayment e ausência de EXPENSE duplicada.
OpenAPI verifica rotas no documento JSON. A suíte integrada também executa
Fases 1, 2A e 2B.

## NEEDS_VALIDATION restantes

- `Idempotency-Key` permanece pendente arquitetural fora desta fase.
- `TransactionRepository.listForMonth` permanece ausente da interface frontend,
  conforme nota da Fase 2A.
- Os retornos escalares de RPC vs envelope da proposta REST permanecem pendentes
  conforme nota da Fase 2B.
- Nenhum endpoint de dashboard foi implementado; as funções do dashboard só
  foram inspecionadas para identificar usos reais.
