# Regressão e entrega · Backend

[Índice, regras de teste e evidências](README.md) · Especificações propostas em 22/12/2026. Os critérios abaixo aguardam execução.

<a id="q01"></a>

## Q01 · Automatizar o primeiro fluxo integrado

**P1** · Depende de [A02](SPEC-01-ambiente.md#a02), [M04](SPEC-02-movimentacoes.md#m04), [C01](../../../../finance-app/specs/roadmap-integracao/SPEC-03-cartoes-planejamento.md#c01) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q01)

**Responsabilidade da API.** Oferecer ambiente real reproduzível ao Playwright do app e validar o mesmo schema em [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml). Distinguir o job de integração NestJS do job que testa a interface.

1. Confirmar o serviço PostgreSQL descartável e preflight de A02, versão do dump e status do ledger. No alvo isolado, preparar schema pelo fluxo versionado de CI. Falha de preflight deve interromper a jornada.
2. Iniciar a API da revisão registrada, habilitar a origem Web de teste e aguardar `GET /health/ready` com 200. Conferir autenticação, perfil, contas e categoria sintéticos. Não usar sessão ou conta compartilhada entre execuções.
3. Permitir que a jornada crie fonte e receita sobre a despesa de M04. Comparar `GET /transactions/history`, `/dashboard/summary` e `/accounts/balance-transactions` antes e depois da nova leitura. Em fixture separada devolver fatura atual paga e próxima aberta com datas civis.

**Aceite e teste.** A integração da API passa e a jornada real Web executa sem salto. Após a receita, caixa 13766 e resultado 3766 permanecem iguais após recarregar. Anexar links dos jobs, SHAs e evidência Android correspondente do front. Se o ambiente impedir a execução, registrar a etapa bloqueada.

---

<a id="q02"></a>

## Q02 · Cobrir falhas, repetição e troca de usuário

**P1** · Depende de [Q01](SPEC-05-regressao.md#q01), [C02](SPEC-03-cartoes-planejamento.md#c02), [P02](SPEC-03-cartoes-planejamento.md#p02), [P03](SPEC-03-cartoes-planejamento.md#p03), [T02](SPEC-04-patrimonio.md#t02), [T03](SPEC-04-patrimonio.md#t03) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q02)

**Recuperação e isolamento.** Seguir [`src/common/idempotency/idempotency.controller.ts`](../../../src/common/idempotency/idempotency.controller.ts) e [`test/idempotency.integration-spec.ts`](../../../test/idempotency.integration-spec.ts). Identificar rotas cobertas antes de repetir qualquer escrita. Não supor que toda rota compartilha a mesma política.

1. Simular perda da resposta após commit. Reenviar mesmo método, recurso, corpo e `Idempotency-Key` no mesmo titular. Consultar `GET /idempotency/{key}`. Para `COMPLETED`, comparar `status`, `hasBody` e `body` com a operação original, inclusive 204. Distinguir `PENDING`, `UNKNOWN` e `EXPIRED` sem tratá-los como autorização de repetir com nova chave.
2. Exercitar concorrência e divergência de payload. Comparar IDs financeiros, saldo e quantidade de eventos com uma execução única. Simular erro antes do commit para provar reversão atômica.
3. Expirar sessão entre requisições e testar `POST /auth/refresh`. Usar outro titular para consultar resultado, extrato e `GET /financial-change-log` do primeiro. Não expor resposta armazenada, entradas ou totais privados.
4. Devolver mês vazio válido e simular falha secundária no ambiente de teste. Comparar o erro sanitizado com a coleção vazia e repetir somente a leitura.

**Aceite e teste.** Uma intenção confirmada produz um único efeito. Troca de usuário não revela dados e nova tentativa de leitura recupera o conteúdo. Guardar resultados sem chaves, tokens ou corpos privados.

---

<a id="q03"></a>

## Q03 · Medir listas e limitar leituras caras

**P2** · Depende de [Q02](SPEC-05-regressao.md#q02) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q03)

**Medição.** Em conjunto estável e extenso, registrar volume, tempo de consulta, tempo HTTP, bytes, quantidade de requisições e cardinalidade por usuário antes e depois. Usar as mesmas condições de cache e número de repetições.

| Leitura | Comparação |
|---|---|
| `GET /accounts/balance-transactions/page` | Reconciliar todas as páginas com a leitura integral e o saldo por conta |
| `GET /card-statements/page` | Fixar `today` e conferir competências e valores |
| `GET /investments/page`, `/investments/valuations/active/page`, `/investments/movements/active/page` | Manter os mesmos filtros e vínculos dos conjuntos completos |
| `GET /financial-change-log` | Fixar entidade e usuário, conferir `entries`, `total`, `page` e `pageSize` |

1. Em [`src/financial-change-log/financial-change-log.repository.ts`](../../../src/financial-change-log/financial-change-log.repository.ts), verificar a ordem `created_at DESC, id DESC` com eventos empatados e 0, 100 e 101 registros. Comparar os IDs de todas as páginas com a referência integral. Verificar página além do fim.
2. Repetir com [`test/card-statements-pagination.integration-spec.ts`](../../../test/card-statements-pagination.integration-spec.ts), [`test/investments-pagination.integration-spec.ts`](../../../test/investments-pagination.integration-spec.ts) e a suíte de T01. Avaliar consultas caras apenas após medir. Preservar arrays legados e a definição dos agregados.

**Aceite e teste.** Nenhuma omissão ou duplicação em conjunto estável. A auditoria de 101 eventos entrega 100 e 1. Totais globais conferem com a referência integral. Anexar medições comparáveis e registrar se a otimização se justificou.

---

<a id="q04"></a>

## Q04 · Registrar evidências e preparar a integração das branches

**P1** · Depende de [A03](SPEC-01-ambiente.md#a03), [Q02](SPEC-05-regressao.md#q02) · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-05-regressao.md#q04)

**Fechamento.** Consolidar evidências para a tarefa 11 de `finance-app/specs/EXECUTION.md` e o checkpoint do app sem manter uma segunda fila de status conflitante.

1. Conferir revisão efetiva e acesso de leitura em [`.github/workflows/openapi-contract.yml`](../../../.github/workflows/openapi-contract.yml) e [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml). Comparar com os workflows do front. Distinguir as branches atuais com prefixo literal `origin/` dos destinos `main` no back e `master` no front.
2. Associar links dos jobs de ambos os projetos, SHAs, resultado de A02, integração PostgreSQL, contrato e evidências Web e Android. Relacionar testes pulados, alterações locais fora do SHA e divergências.
3. Documentar ordem proposta de atualização de referências, compatibilidade e riscos residuais antes da incorporação. Manter medições P2 e hospedagem separadas. Não executar merge, push ou deploy nesta etapa.

**Aceite e teste.** Os quatro workflows passam para revisões compatíveis e cada jornada tem resultado rastreável. A fila e o checkpoint devem distinguir evidência nova, histórica e pendente.
