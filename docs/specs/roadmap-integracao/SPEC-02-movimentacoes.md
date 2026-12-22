# Movimentações e cadastros · Backend

[Índice, regras de teste e evidências](README.md) · Especificações propostas em 22/12/2026. Os critérios abaixo aguardam execução.

<a id="m03"></a>

## M03 · Validar cadastros e acesso às telas

**P1** · Depende de [A01](SPEC-01-ambiente.md#a01) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m03)

**Contrato.** Em [`test/phase1.integration-spec.ts`](../../../test/phase1.integration-spec.ts), cobrir `GET /auth/me`, `GET /me/profile`, criação de perfil e listas de `accounts`, `categories` e `income-sources`. Complementar cartões em [`test/phase3.integration-spec.ts`](../../../test/phase3.integration-spec.ts). Distinguir coleção completa de `?active=true`.

1. Comparar usuário migrado com perfil, fuso e cadastros ativos contra usuário recém-cadastrado antes e depois de `POST /me/profile` e da criação de conta e categoria.
2. Exercitar criação e `PATCH` de conta, categoria, fonte e cartão. Conferir persistência por ID, nome e estado após nova autenticação. Para recursos com arquivo e reativação, conferir a seleção de ativos a cada transição.
3. Testar exclusão permitida de cadastro sem uso e tentativa com referência existente onde houver `DELETE`. Verificar a restrição própria de cada recurso e que uma rejeição mantém histórico e vínculos. Repetir com ID de outro usuário.

**Aceite e teste.** As leituras fornecem os pré-requisitos corretos para cada etapa do onboarding e os nomes atualizados. Nenhuma consulta ou alteração atravessa titulares. Registrar status, corpo quando houver e estado persistido, inclusive rejeições.

---

<a id="m04"></a>

## M04 · Fechar a jornada de caixa e histórico

**P1** · Depende de [A04](SPEC-01-ambiente.md#a04), [M01](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m01), [M02](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m02), [M03](SPEC-02-movimentacoes.md#m03) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m04)

**Contrato de caixa.** [`src/transactions/transactions.controller.ts`](../../../src/transactions/transactions.controller.ts) expõe `POST /transactions/expenses`, `POST /transactions/incomes` e `POST /transactions/transfers` (201), correções por `PUT` no recurso com ID (200) e `POST` no sufixo `/{id}/cancel` (200). Comparar `amountCents`, `transactionDate`, origem, destino, motivo quando informado e vínculo de auditoria.

Valores em centavos. O resultado mensal exclui saldos iniciais e transferências internas.

| Etapa | A | B | Consolidado | Resultado do mês |
|---|---:|---:|---:|---:|
| Saldos iniciais | 10000 | 0 | 10000 | 0 |
| Despesa de 1234 em A | 8766 | 0 | 8766 | -1234 |
| Receita de 5000 em A | 13766 | 0 | 13766 | 3766 |
| Transferência de 2000 de A para B | 11766 | 2000 | 13766 | 3766 |
| Correção da despesa para 1000 | 12000 | 2000 | 14000 | 4000 |
| Cancelamento da despesa corrigida | 13000 | 2000 | 15000 | 5000 |

1. Em [`test/phase2a.integration-spec.ts`](../../../test/phase2a.integration-spec.ts), preparar duas contas líquidas na mesma competência, sem outros lançamentos. Conferir por etapa resposta, transações ativas, saldos reconstruídos de `GET /accounts/balance-transactions`, resumo e `GET /financial-change-log`. Reconsultar após autenticar novamente.
2. Em [`src/transactions/transactions.repository.ts`](../../../src/transactions/transactions.repository.ts), `history` aplica usuário e intervalo semiaberto, considera origem ou destino no filtro de conta e devolve `entries`, `total`, `accounts` e `categories`. Verificar cancelados identificados no extrato e excluídos dos totais ativos. Testar filtros de conta, categoria e mês e datas 31/12 e 01/01.
3. Criar 26 linhas em conjunto estável, inclusive empate de data e instante de criação. A ordenação atual usa `transaction_date DESC, created_at DESC`. Validar desempate determinístico por ID para garantir páginas estáveis. Conferir 25 + 1, total 26, sem interseção. Aplicar o mesmo filtro à contagem e às linhas.
4. Em [`test/phase5b.integration-spec.ts`](../../../test/phase5b.integration-spec.ts), conferir ação, entidade, valores anteriores e posteriores e motivo. Induzir operação rejeitada e provar ausência de efeito financeiro e log de sucesso parcial.

**Aceite e teste.** Cada saldo e resultado coincide com a tabela e com o cliente. A transferência não altera o resultado. O cancelamento mantém rastreabilidade. Anexar as seis leituras, as páginas e a comparação de usuários sem dados pessoais.
