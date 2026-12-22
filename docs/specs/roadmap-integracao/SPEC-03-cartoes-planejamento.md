# Cartões e planejamento · Backend

[Índice, regras de teste e evidências](README.md) · Especificações propostas em 22/12/2026. Os critérios abaixo aguardam execução.

<a id="c02"></a>

## C02 · Conferir compra, parcelas e pagamento

**P1** · Depende de [C01](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#c01), [M04](SPEC-02-movimentacoes.md#m04) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#c02)

**Contrato.** Em [`src/cards/cards.controller.ts`](../../../src/cards/cards.controller.ts) e [`src/cards/cards.repository.ts`](../../../src/cards/cards.repository.ts), preservar `statementMonth` como primeiro dia civil, separado de `dueDate`. C01 corrige a comparação no cliente.

1. Criar cartão e `POST /cards/{cardId}/purchases` de 10000 centavos em três parcelas. Conferir a distribuição atual de 3334, 3333 e 3333 em competências consecutivas. Testar `/in-progress` preservando a numeração original das parcelas pendentes.
2. Em cenários distintos, executar `PUT /cards/purchases/{id}/structure`, `PATCH /cards/purchases/{id}/details` e `POST /cards/purchases/{id}/cancel` quando permitido. Comparar parcelas, uso de orçamento, faturas, histórico e auditoria. Uma correção recusada preserva o estado anterior.
3. Ler `GET /card-statements?today=…` e `GET /dashboard/card-installments`. Em fatura isolada de 3334, pagar 1000 e depois 2334 via `POST /card-statements/{id}/payments` com `sourceAccountId`, `amountCents` e `paymentDate`. Esperar 200 e conferir pendências de 2334 e zero.
4. Reenviar cada pagamento com o mesmo corpo e a mesma `Idempotency-Key` da respectiva intenção. Comparar resposta, transação da conta, valor pago e log persistido. Testar conta de outro titular.

**Aceite e teste.** Em [`test/phase3.integration-spec.ts`](../../../test/phase3.integration-spec.ts) e [`test/idempotency.integration-spec.ts`](../../../test/idempotency.integration-spec.ts), provar soma exata de 10000, uma baixa por intenção e débito total de 3334 nessa fatura. A repetição não duplica efeito, e a rejeição não gera lançamento.

---

<a id="p01"></a>

## P01 · Conferir o ciclo mensal e orçamentos

**P1** · Depende de [M04](SPEC-02-movimentacoes.md#m04) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#p01)

**Hipótese.** [`src/financial-months/financial-months.repository.ts`](../../../src/financial-months/financial-months.repository.ts) chama `bootstrap_financial_month`. O snapshot [`database/baselines/db_finance_app_teste.schema.sql`](../../../database/baselines/db_finance_app_teste.schema.sql) contém geração de períodos e ocorrências para meses novos. Conferir também a definição efetiva após migrations, sem concluir que chamadas adicionais duplicam dados.

1. Medir `POST /financial-months/bootstrap` e os `POST` em `/budget-periods/generate`, `/fixed-bill-occurrences/generate` e `/recurring-income-occurrences/generate` com os mesmos meses do app. Registrar chamadas, duração e contagens por usuário, origem e competência.
2. Ensaiar entrada direta, bootstrap até o mês seguinte, reabertura, cadastro tardio, avanço de mês e repetição. Distinguir quantidade de chamadas de quantidade de registros. Só propor supressão se a segunda estratégia produzir os mesmos períodos e ocorrências em todos os casos.
3. Em [`src/budgets/budgets.repository.ts`](../../../src/budgets/budgets.repository.ts), separar definição de período. Consultar `GET /budget-periods` e `GET /budget-periods/usage` para um limite de 30000, despesa vinculada de 5000, outra sem vínculo e cancelamento da vinculada.

**Aceite e teste.** Em [`test/phase2b.integration-spec.ts`](../../../test/phase2b.integration-spec.ts) e [`test/phase4a.integration-spec.ts`](../../../test/phase4a.integration-spec.ts), comprovar consumo de 5000 e restante de 25000, depois consumo zero e restante de 30000. Mesma origem e competência não ganham duplicatas. Cadastros elegíveis criados após o bootstrap devem ser contemplados.

---

<a id="p02"></a>

## P02 · Conferir contas e receitas recorrentes

**P1** · Depende de [P01](SPEC-03-cartoes-planejamento.md#p01) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#p02)

**Ciclo.** Usar [`src/fixed-bills/fixed-bills.repository.ts`](../../../src/fixed-bills/fixed-bills.repository.ts) e [`src/recurring-incomes/recurring-incomes.repository.ts`](../../../src/recurring-incomes/recurring-incomes.repository.ts). Fixar uma conta de pagamento, uma de recebimento e as duas competências em teste.

| Recurso | Efetivação por POST | Reversão por POST | Variação de caixa |
|---|---|---|---|
| Conta fixa | `/fixed-bill-occurrences/{id}/payments` | `/fixed-bill-occurrences/{id}/undo-payment` | Débito e depois recomposição |
| Receita | `/recurring-income-occurrences/{id}/receipts` | `/recurring-income-occurrences/{id}/undo-receipt` | Crédito e depois remoção do crédito |

1. Gerar e listar ocorrências pelo usuário. Comparar previsões com `GET /dashboard/next-month` e provar que a geração sozinha não cria realizado.
2. Efetivar, reconsultar e desfazer separadamente. Comparar ID da ocorrência, transação vinculada, status, saldo, extrato e auditoria. Testar repetição da mesma intenção e rejeição de vínculo alheio.
3. Repetir geração e avançar a competência. Conferir que a projeção seguinte não reapresenta uma baixa passada como novo realizado.

**Aceite e teste.** Em [`test/phase4a.integration-spec.ts`](../../../test/phase4a.integration-spec.ts) e [`test/phase5b.integration-spec.ts`](../../../test/phase5b.integration-spec.ts), verificar um efeito por confirmação, estado e saldo recompostos após reversão e ausência de duplicação por nova geração.

---

<a id="p03"></a>

## P03 · Conciliar reservas entre todas as telas

**P1** · Depende de [M04](SPEC-02-movimentacoes.md#m04) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#p03)

**Vínculos.** Rastrear [`src/reserves/reserves.repository.ts`](../../../src/reserves/reserves.repository.ts) e [`src/transactions/transactions.repository.ts`](../../../src/transactions/transactions.repository.ts). O extrato relaciona o movimento `USE` ativo por usuário e `related_transaction_id`. Separar reserva de caixa realizado.

1. Criar reserva, aportar via `POST /reserves/{id}/movements/add` e liberar via `/reserves/{id}/movements/release`. Chegar a 10000 centavos e conferir que a liberação não é receita.
2. Criar despesa de 3000 integralmente vinculada. Comparar `GET /reserves`, variante ativa, `GET /reserves/{id}/movements`, histórico, conta e dashboard. Esperar 7000 reservados e um débito de 3000.
3. Em uma fixture, corrigir valor ou vínculo e conferir movimentos antigo e novo. Em outra, cancelar a despesa original e repetir a mesma intenção. Testar reserva de outro titular e falha de vínculo sem gravação parcial.

**Aceite e teste.** Em [`test/phase4b.integration-spec.ts`](../../../test/phase4b.integration-spec.ts), verificar retorno a 10000 e reversão única do débito, sem uso ativo órfão. Conservar trilha de alterações e conciliar leituras do Início e Planejamento.
