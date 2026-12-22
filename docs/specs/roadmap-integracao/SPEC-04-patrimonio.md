# Patrimônio e investimentos · Backend

[Índice, regras de teste e evidências](README.md) · Especificações propostas em 22/12/2026. Os critérios abaixo aguardam execução.

<a id="t01"></a>

## T01 · Conciliar contas e posição líquida

**P1** · Depende de [M04](SPEC-02-movimentacoes.md#m04) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-04-patrimonio.md#t01)

**Contrato.** [`src/accounts/accounts.repository.ts`](../../../src/accounts/accounts.repository.ts) fornece `GET /accounts/balance-transactions` e a variante `/page` para transações não canceladas do titular. O cliente aplica a data inicial da conta. Não criar outra fonte persistida de saldo.

1. Preparar conta com `initialBalanceCents` e `initialBalanceDate` conhecidos e transações antes, no dia e depois do corte, além de uma cancelada. Conferir dados civis, centavos, tipo, origem e destino retornados e o cálculo inclusivo do app.
2. Conciliar o conjunto completo com a união das páginas. Simular a transferência de 2000 de M04. Incluir conta `INVESTMENT`, um recebível e uma dívida como controles.
3. Comparar contas ativas líquidas, `GET /loans`, `GET /debts` e `GET /dashboard/summary` explicitando as diferenças entre caixa, disponível e posição líquida. Repetir com outro usuário.

**Aceite e teste.** Em [`test/balance-transactions-pagination.integration-spec.ts`](../../../test/balance-transactions-pagination.integration-spec.ts) e [`test/phase5a.integration-spec.ts`](../../../test/phase5a.integration-spec.ts), obter a mesma posição pelo conjunto completo e por páginas. Contas líquidas mais recebíveis menos dívidas reproduzem o Patrimônio. A transferência mantém o consolidado e o investimento permanece separado.

---

<a id="t02"></a>

## T02 · Validar empréstimos, dívidas e estornos

**P1** · Depende de [T01](SPEC-04-patrimonio.md#t01) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-04-patrimonio.md#t02)

**Identificadores.** Em [`src/loans/loans.repository.ts`](../../../src/loans/loans.repository.ts) e [`src/debts/debts.repository.ts`](../../../src/debts/debts.repository.ts), conferir o principal, a baixa e a transação associada. O ID usado para desfazer deve ser o da baixa.

| Principal | Baixa por POST | Desfazer por POST | Coleção retornada |
|---|---|---|---|
| `/loans` | `/loans/{id}/repayments` | `/loans/repayments/{id}/undo` | `loanRepayments` |
| `/debts` | `/debts/{id}/payments` | `/debts/payments/{id}/undo` | `debtPayments` |

1. Criar cada principal com 50000 centavos. Registrar o efeito de abertura conforme a regra de cada domínio. Usar como referência de caixa o instante após a abertura.
2. Receber 15000 no empréstimo e pagar 15000 na dívida. Comparar separadamente pendência, conta, lançamento e auditoria. Desfazer cada baixa e verificar resposta 204 sem corpo e histórico preservado.
3. Testar ID de baixa pertencente a outro usuário e repetição da mesma intenção. Comparar saldo e registros antes e depois da rejeição ou repetição.

**Aceite e teste.** Em [`test/phase5a.integration-spec.ts`](../../../test/phase5a.integration-spec.ts), cada pendência varia de 50000 para 35000 e retorna a 50000. Recebimento soma 15000 ao caixa e pagamento subtrai 15000. O estorno recompõe cada conta uma única vez, sem baixa ativa residual.

---

<a id="t03"></a>

## T03 · Validar investimentos e avaliações

**P1** · Depende de [T01](SPEC-04-patrimonio.md#t01) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-04-patrimonio.md#t03)

**Contrato.** Em [`src/investments/investments.repository.ts`](../../../src/investments/investments.repository.ts), conferir titular, conta ativa `INVESTMENT` e vínculos das movimentações. Separar avaliação de valor observado e transferência de caixa.

1. Criar posição via `POST /investments`. Fazer aporte e resgate em `POST /investments/movements` e corrigir via `PUT /investments/movements/{id}`. Comparar contas de origem e destino e transações ativas por ID.
2. Incluir avaliação em `POST /investments/{id}/valuations` e alterar em `PUT /investments/valuations/{id}`. Comparar contagem de transações e saldos de caixa antes e depois.
3. Conciliar `GET /investments?active=true`, `/investments/valuations/active` e `/investments/movements/active` com os detalhes. Repetir leitura isolada após falha de uma coleção. Testar conta inválida ou alheia e conferir ausência de gravação parcial.

**Aceite e teste.** Em [`test/phase4b.integration-spec.ts`](../../../test/phase4b.integration-spec.ts) e [`test/investment-movements-pagination.integration-spec.ts`](../../../test/investment-movements-pagination.integration-spec.ts), verificar um efeito líquido por movimento corrigido e nenhum efeito de caixa por avaliação. A consulta repetida recupera o conjunto correto sem nova mutação.
