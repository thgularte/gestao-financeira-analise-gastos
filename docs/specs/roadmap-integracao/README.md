# Integração do Finance App · Especificações da API

**Proposta de 22/12/2026** derivada do [roadmap do app](../../../../finance-app/Roadmap-Finance-App.md). A API responde por 17 dos 20 IDs. A02 e A04 são exclusivos do backend. M01, M02 e C01 ficam no app. Os 15 demais combinam evidências dos dois lados. Os links para o [frontend](../../../../finance-app/specs/roadmap-integracao/README.md) pressupõem repositórios irmãos.

As referências de partida são `65af3231` na API e `a9003cc4` no app. Há alterações locais no backend.

**[SPEC-01 em andamento](SPEC-01-ambiente.md)** · Atualização de 23/12/2026. As quatro falhas do Backend CI foram corrigidas nos testes e validadas em cópia limpa com PostgreSQL descartável, com 107/107 testes aprovados. A02 aguarda a nova execução remota de integração. A03 passou no OpenAPI contract remoto. A referência migrada de A01/A04 continua pendente.

## Marcos e dependências

- Começar por A01, A02 e A03. A04 depende da reprodução e separa vínculo de dados migrados de falha de leitura. A02 protege o histórico SQL e desbloqueia o CI descartável.
- M04 fecha a jornada numérica com o app. C02, P01, P03 e T01 derivam dessa referência. Q01 automatiza a primeira entrega após A02, M04 e C01.
- Q02 reúne os cenários de recuperação. Q04 exige Q02 e A03. Medir Q03 à parte, sem torná-la pré-condição de Q04.

## Matriz de execução

| ID | Prioridade | Entrega | Depende de | API | App |
|---|---|---|---|---|---|
| A01 | P0 | Reproduzir a divergência no mesmo ambiente | nenhuma | [Backend](SPEC-01-ambiente.md#a01) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-01-ambiente.md#a01) |
| A02 | P0 | Tornar a verificação do schema reproduzível | nenhuma | [Backend](SPEC-01-ambiente.md#a02) | — |
| A03 | P0 | Recuperar os dois workflows de contrato | nenhuma | [Backend](SPEC-01-ambiente.md#a03) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-01-ambiente.md#a03) |
| A04 | P0 | Conciliar a cópia migrada por usuário e período | A01 | [Backend](SPEC-01-ambiente.md#a04) | — |
| M01 | P0 | Atualizar extrato e resumo após salvar | A01 | — | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m01) |
| M02 | P0 | Exibir a fonte de renda recém-criada | nenhuma | — | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m02) |
| M03 | P1 | Validar cadastros e acesso às telas | A01 | [Backend](SPEC-02-movimentacoes.md#m03) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m03) |
| M04 | P1 | Fechar a jornada de caixa e histórico | A04, M01, M02, M03 | [Backend](SPEC-02-movimentacoes.md#m04) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-02-movimentacoes.md#m04) |
| C01 | P0 | Corrigir o agrupamento e a seleção de faturas | nenhuma | — | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#c01) |
| C02 | P1 | Conferir compra, parcelas e pagamento | C01, M04 | [Backend](SPEC-03-cartoes-planejamento.md#c02) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#c02) |
| P01 | P1 | Conferir o ciclo mensal e orçamentos | M04 | [Backend](SPEC-03-cartoes-planejamento.md#p01) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#p01) |
| P02 | P1 | Conferir contas e receitas recorrentes | P01 | [Backend](SPEC-03-cartoes-planejamento.md#p02) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#p02) |
| P03 | P1 | Conciliar reservas entre todas as telas | M04 | [Backend](SPEC-03-cartoes-planejamento.md#p03) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#p03) |
| T01 | P1 | Conciliar contas e posição líquida | M04 | [Backend](SPEC-04-patrimonio.md#t01) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-04-patrimonio.md#t01) |
| T02 | P1 | Validar empréstimos, dívidas e estornos | T01 | [Backend](SPEC-04-patrimonio.md#t02) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-04-patrimonio.md#t02) |
| T03 | P1 | Validar investimentos e avaliações | T01 | [Backend](SPEC-04-patrimonio.md#t03) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-04-patrimonio.md#t03) |
| Q01 | P1 | Automatizar o primeiro fluxo integrado | A02, M04, C01 | [Backend](SPEC-05-regressao.md#q01) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q01) |
| Q02 | P1 | Cobrir falhas, repetição e troca de usuário | Q01, C02, P02, P03, T02, T03 | [Backend](SPEC-05-regressao.md#q02) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q02) |
| Q03 | P2 | Medir listas e limitar leituras caras | Q02 | [Backend](SPEC-05-regressao.md#q03) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q03) |
| Q04 | P1 | Registrar evidências e preparar a integração das branches | A03, Q02 | [Backend](SPEC-05-regressao.md#q04) | [Frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q04) |

## Condições para executar

- API NestJS com prefixo `/api/v1`. Validar controllers, DTOs, serviços, repositories e SQL vigente. Preservar autorização por titular, datas civis, centavos inteiros seguros, transações e Financial Change Log. Preservar 204 sem corpo. Conferir idempotência por operação. Não alterar contrato ou schema com base apenas em hipótese.
- A conciliação de dados migrados é somente leitura em cópia autorizada. Nunca usar produção. Antes de qualquer escrita de teste, confirmar host local ou serviço descartável isolado, porta e `current_database()` exatamente `db_finance_app_teste` na conexão efetiva, além da segurança das fixtures sintéticas. Interromper em caso de dúvida. Não restaurar snapshots sobre bancos existentes.
- Rodar primeiro a suíte focada. Para o marco, usar `npm run typecheck`, `npm run lint`, `npm run build`, `npm test -- --runInBand` e, apenas após preflight, `npm run test:integration`. Ver scripts em [`package.json`](../../../package.json). As especificações não executam migrations, não autorizam mudança em produção e não declaram aprovação funcional.
- Registrar uma linha por cenário com e sem dados. Vincular à tarefa 11 no frontend na etapa Q04. Usar PASS, FAIL, BLOCKED ou NOT RUN. Remover identificadores pessoais, credenciais, tokens e chaves. Manter apenas IDs abreviados e o primeiro desvio.

| ID e cenário | SHAs API/app e alterações locais | Plataforma e alvo confirmado | Usuário sintético e competência | HTTP, total e ID abreviado | Esperado e observado em centavos ou estado | Resultado e evidência |
|---|---|---|---|---|---|---|
| A preencher | — | — | — | — | — | NOT RUN |
