# Diagnóstico e ambiente · Backend

[Índice, regras de teste e evidências](README.md) · **IN_PROGRESS** · 22/12/2026

## Execução e limitações

### Revisão após CI positivo · 23/12/2026

Ambiente e contrato validados remotamente. [Frontend CI 51351652736](https://github.com/thgularte/finance-app/actions/runs/51351652736) e [OpenAPI do frontend 51351652762](https://github.com/thgularte/finance-app/actions/runs/51351652762) passaram em `5d30f08`. [Backend CI 51362170543](https://github.com/thgularte/gestao-financeira-analise-gastos/actions/runs/51362170543) e [OpenAPI do backend 51362170739](https://github.com/thgularte/gestao-financeira-analise-gastos/actions/runs/51362170739) passaram em `6123a85`.

A02 está VALIDATED e A03 está VALIDATED para essas revisões. A01 permanece PASS sintético com reprodução migrada pendente e A04 permanece pendente na cópia migrada. O status global continua parcial. A SPEC-02 pode avançar nas correções demonstradas e na jornada sintética, registrando separadamente o aceite migrado. Os resultados abaixo preservam a evidência histórica.

### Correção das quatro falhas de integração · 23/12/2026

O run Backend CI 51360000414 chegou ao Jest e falhou nas fases 1, 4A, 4B e 5B. A proposta é incorporar as correções locais de limpeza dos logs antes dos usuários, expectativa CREATE/UPDATE/CANCEL e competências futuras na fase 4A. Na fase 5B, substituir dezembro/janeiro fixos por um mês futuro e seu sucessor, incluindo compra, pagamentos, períodos e fatos SQL da projeção. O contrato e as regras de negócio permanecem os existentes. A validação será feita em PostgreSQL 18.3 descartável com destino efetivo db_finance_app_teste confirmado e apenas os quatro testes corrigidos sobre a revisão publicada.

**Implementado e validado localmente em 23/12.** A cópia limpa de `e2b773e` recebeu somente os quatro arquivos de teste corrigidos. Node 22.13.0 com `npm ci`, PostgreSQL/pg_dump 18.3 em contêiner exclusivo, sem porta publicada. O preflight confirmou `db_finance_app_teste`, `127.0.0.1:5432`, versão 18.3 e zero tabelas antes da restauração. O manifesto foi validado antes da escrita. Contexto SQL, snapshot e ledger foram preparados conforme o CI, com zero migrations pendentes. As demais alterações locais de testes ficaram fora dessa execução.

| Cenário | Esperado e observado | Resultado |
|---|---|---|
| Fase 1, limpeza | Logs dos usuários sintéticos removidos antes dos usuários, sem violação de FK | PASS |
| Fase 4A, recorrências | Primeira geração cria uma ocorrência e repetição cria zero nas competências futuras | PASS |
| Fase 4B, auditoria | CREATE, UPDATE e CANCEL para o movimento de investimento | PASS |
| Fase 5B, dashboard | Caixa 1360000, despesas 10400, compromissos 192400 e projeção -123400 centavos | PASS |
| Fase 5B, competências | Fevereiro/2027 e projeção março/2027 nesta execução, derivados automaticamente do relógio da suíte | PASS |

Comandos executados no ambiente isolado.

- `npm run test:integration -- --runTestsByPath test/phase1.integration-spec.ts test/phase4a.integration-spec.ts test/phase4b.integration-spec.ts test/phase5b.integration-spec.ts` — 4/4 suítes e 28/28 testes PASS.
- `npm run test:integration -- --coverage --coverageDirectory=coverage/integration` — 31/31 suítes e 107/107 testes PASS. Cobertura de instruções 94,58% e linhas 94,94%.
- `npm run typecheck` e `npm run lint` — PASS. O lint foi repetido após corrigir a formatação das duas funções de competência.
- `npm run build` e `npm test -- --runInBand` — PASS, com 4/4 testes unitários.

As correções integram esta entrega local. A nova execução do Backend CI no GitHub continua pendente. O [OpenAPI contract 51360000404](https://github.com/thgularte/gestao-financeira-analise-gastos/actions/runs/51360000404) já passou remotamente em 23/12, inclusive acesso privado, exportação e comparação.

API `65af3231e711ca7fd100deafa1d49fbfb88f5d8f` com mudanças locais de ambiente e testes. App `a9003cc4b38f154f1c49f3ef9c666d0914a07e63` com ajustes de workflows e Playwright. A árvore da API já continha alterações nos testes de integração, Docker, configuração e documentação. Não houve publicação ou aplicação de migrations no banco existente.

**A01 e A04 · PASS sintético, BLOCKED na cópia migrada.** Em Windows, o preflight conferiu PostgreSQL 18.3 local em loopback na porta 5432 e `current_database() = db_finance_app_teste`. O teste NestJS em `127.0.0.1:3100/api/v1` conferiu `/health`, `/health/ready`, identidade, perfil e dados via HTTP com os vínculos SQL de dois usuários criados para o teste. Fuso `America/Sao_Paulo`. O [registro do app](../../../../finance-app/specs/roadmap-integracao/SPEC-01-ambiente.md) detalha a navegação. A primeira carga não apresentou divergência nesse conjunto.

**A02 · PASS local, CI remoto pendente.**

1. O Git contém LF. A conferência do manifesto reproduziu CRLF no snapshot, fingerprint e 0001–0003 e LF em 0004–0020. A cópia limpa com CRLF falhou em 0004 antes da correção. [Runner](../../../scripts/migrate.js) e [testes](../../../scripts/migrate.test.cjs) preservam os hashes originais e recusam alteração de conteúdo, remoção, troca de nome e checksum desconhecido. O status também confere migrations posteriores já registradas.
2. A restauração Linux expôs dois bloqueios além dos finais de linha. O cluster vazio já tinha `public` e o dump continha apenas esse schema, sem a função `app.current_user_id()` usada pelas RPCs. A definição foi conferida por leitura na instância de referência e reproduzida em [ci-user-context.sql](../../../database/baselines/ci-user-context.sql). Os dois CIs carregam o contexto e o snapshot em uma transação, tornando condicional somente a criação de `public`. Não houve edição de snapshot, histórico ou manifesto.
3. Linux local em Docker sem rede externa, Node 22.13.0, PostgreSQL e pg_dump 18.3. Antes da restauração, zero tabelas de negócio, ledger ausente e corte 0020. Após a restauração, `--baseline` criou o marcador e 0021. `up` e `--status` indicaram zero pendências. A função devolveu nulo antes do contexto, o ID configurado durante a transação e nulo após rollback. Windows com Node 22.22.2 e ledger anterior também retornou zero pendências. Testes de destino e integridade passaram 6/6 nos dois sistemas.
4. A porta alternativa 5433 foi recusada por 20 suítes de paginação. O workflow da API executa o Jest na rede do serviço descartável, usando `127.0.0.1:5432`. As guardas foram mantidas. No alvo correto, `npm run test:integration -- --coverage --coverageDirectory=coverage/integration` passou em 35 suítes e 159 testes, com 94,79% de instruções e 95,03% de linhas. A execução usou as dependências locais e o binário de desenvolvimento Linux do resolver conferido contra o lockfile.
5. Controle com os testes de `65af3231` sem as alterações locais prévias teve 4 suítes com falha em 31. A fase 1 falhou na limpeza por referência do log, 4A na geração de ocorrência, 4B no evento CREATE e 5B na compra de cartão. Adicionar apenas as versões locais preexistentes de `test/phase1.integration-spec.ts`, `test/phase4a.integration-spec.ts`, `test/phase4b.integration-spec.ts` e `test/phase5b.integration-spec.ts` fez passar 31/31 suítes e 107/107 testes. Revisar essas mudanças antes de incorporar os workflows. O resultado local depende delas.

**A03 · PASS local, BLOCKED no aceite remoto.** A branch privada foi localizada no GitHub. O [run anterior do backend](https://github.com/thgularte/gestao-financeira-analise-gastos/actions/runs/51110183360) parou na autenticação do checkout. O job agora testa acesso a metadados, conteúdo e ref antes de buscar o SHA resolvido. Simulações de 401, 403, 404 e sucesso passaram. A autorização do segredo real permanece sem confirmação. Os dois workflows de contrato registram SHAs, testam o comparador e verificam diferenças nos artefatos gerados.

O [exportador](../../../scripts/export-openapi.ts) propaga a falha de boot com etapa e mensagem sanitizada. Um teste negativo de configuração retornou código 1 com indicação do requisito de tamanho do segredo, sem imprimir o valor. O export válido e a comparação passaram em Windows e em instalações Linux limpas. Validação local dos quatro YAMLs, blocos Bash e scripts Node embutidos passou. Também passaram `npm run typecheck`, `npm run lint`, `npm run build` e `npm test -- --runInBand` (4/4).

<a id="a01"></a>

## A01 · Reproduzir a divergência no mesmo ambiente

**P0** · Sem dependências · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-01-ambiente.md#a01)

**Objetivo.** Delimitar a primeira diferença entre sessão, consulta e resposta no ambiente em que a despesa falta. Trabalhar em leitura, sem inicializar competências durante o diagnóstico.

1. Registrar SHA, estado local, host sanitizado e origem permitida em [`src/main.ts`](../../../src/main.ts). `GET /health/ready` em [`src/health/health.module.ts`](../../../src/health/health.module.ts) executa `SELECT 1` e distingue 200 de 503. Isso comprova disponibilidade, sem identificar a base ou o proprietário dos dados.
2. Validar `GET /auth/me` e `GET /me/profile` com a mesma sessão do Início. Comparar ID abreviado, fuso, competência e disponibilidade de contas e categorias ativas. Distinguir falha de autenticação de ausência de perfil.
3. Em [`src/transactions/dto/transaction-queries.dto.ts`](../../../src/transactions/dto/transaction-queries.dto.ts) e [`src/transactions/transactions.repository.ts`](../../../src/transactions/transactions.repository.ts), rastrear `GET /transactions/history?month=2026-12-01&page=0&pageSize=25` sem filtros opcionais. Ajustar ao mês real e percorrer as páginas. Conferir `user_id`, intervalo civil e presença do ID em `entries[].transaction`. Comparar o agregado de `GET /dashboard/summary` no mesmo recorte.

**Aceite e teste.** Fornecer à captura do app status, total, quantidade, competência, centavos e presença do ID em cada camada. Repetir na primeira outra tela com divergência. Em 400/404 conferir método, versão e DTO, em 401/403 sessão e autorização, em 500/503 erro sanitizado e disponibilidade. Encaminhar ausência no conjunto persistido ou na resposta para A04. Se a API devolver o ID, continuar no adapter e na tela.

---

<a id="a02"></a>

## A02 · Tornar a verificação do schema reproduzível

**P0** · Sem dependências

**Problema.** Os runs `49344762896` e `51110183221` pararam na conferência do snapshot. Em [`scripts/migrate.js`](../../../scripts/migrate.js), `readBaseline` verifica bytes e fingerprint, `normalizeSchemaDump` remove marcadores do dump e `dumpCurrentSchema` compara o schema efetivo. O manifesto também identifica o marcador `BASELINE`. O roadmap reproduziu snapshot e SQLs 0001–0003 com CRLF e 0004–0020 com LF. Confirmar isso em checkout limpo antes de alterar o validador.

**Proposta de compatibilidade.**

1. Inventariar, sem escrita, hashes brutos e variantes exclusivamente de fim de linha para [`database/baselines/db_finance_app_teste.schema.sql`](../../../database/baselines/db_finance_app_teste.schema.sql) e cada arquivo de [`database/baselines/migration-baseline.json`](../../../database/baselines/migration-baseline.json). Comparar versão, conjunto, nomes e ordem. Recusar conteúdo desconhecido antes de qualquer restauração.
2. Definir LF para novos checkouts SQL e documentar a política de arquivos de texto. Para o histórico, reconstruir em memória a convenção original de cada grupo validado e conferir o hash original. Não normalizar espaços, comandos ou linhas finais extras. Comparar também o fingerprint do dump após a remoção restrita dos marcadores já previstos, aplicando a mesma regra ao dump efetivo.
3. Preservar o checksum original do marcador agregado até 0020. Tratar o ledger 0021 e migrations posteriores separadamente. Antes de alterar finais de linha desses arquivos, validar compatibilidade com checksums já gravados. Não reescrever linhas aplicadas, aceitar hash arbitrário, trocar o manifesto às cegas nem reaplicar 0001–0020.
4. Exercitar o preflight dos dois workflows. Na base descartável vazia, `npm run migrations:status` deve reconhecer ledger ausente, versão `0020` e necessidade de bootstrap. Só no ambiente de teste autorizado, seguir o fluxo existente de restauração, baseline e pendências. Em base inicializada, conferir status e manter o marcador existente sem executar bootstrap novamente.

| Caso em Windows e Linux | Resultado exigido |
|---|---|
| Mesmos textos em LF e CRLF | Hash histórico e fingerprint válidos, mesmo status |
| Um comando SQL modificado, arquivo removido ou renomeado | Rejeição antes de aplicar SQL |
| Dump efetivo com diferença estrutural | Bootstrap recusado |
| Marcador anterior válido e ledger 0021 compatível | Status legível, sem regravar histórico |
| Checksum desconhecido no ledger ou migration aplicada alterada | Validação de integridade recusa prosseguir |
| Host ou banco fora do alvo | Interrupção antes de escrita |

**Aceite e teste.** Adicionar testes isolados de arquivos e executar `npm run test:migration-target`. Guardar os resultados de Windows e Linux, versão de `pg_dump`, preflight e status. Os dois CIs devem ultrapassar a preparação do PostgreSQL e iniciar suas suítes. Um status bem-sucedido sozinho não comprova o caminho de restauração.

---

<a id="a03"></a>

## A03 · Recuperar os dois workflows de contrato

**P0** · Sem dependências · [Parte do frontend](../../../../finance-app/specs/roadmap-integracao/SPEC-01-ambiente.md#a03)

**Evidência.** O run `51110183360` falhou no checkout privado do front. [`.github/workflows/openapi-contract.yml`](../../../.github/workflows/openapi-contract.yml) já testa presença de `FINANCE_APP_READ_TOKEN` e usa `persist-credentials: false`. Presença não comprova leitura do repositório ou existência da referência.

1. Verificar disponibilidade da credencial no evento, autorização mínima de leitura e resolução de `origin/nova-estrutura-backend` em `thgularte/finance-app`. Distinguir credencial ausente, acesso recusado e ref inexistente sem imprimir o valor. Não expor segredo a código de origem não confiável.
2. Conferir SHAs após checkout e reproduzir instalações com Node e lockfiles equivalentes ao CI. Comparar variáveis necessárias ao boot em [`scripts/export-openapi.ts`](../../../scripts/export-openapi.ts) com o outro job. O export cria a aplicação com logger desligado. Se a inicialização for a origem da falha, propagar o erro sanitizado e o código de saída sem conectar a produção.
3. Validar `npm run openapi:export` com destino temporário e, no front irmão, `npm run api:check-contract` e `npm run api:test-contract-check`. Conferir que baseline e tipos gerados permanecem compatíveis.

**Aceite e teste.** Anexar os dois links de contrato para o mesmo par de revisões, com checkout, exportação, comparação e verificação de tipos concluídos. Confirmar que uma quebra simulada é rejeitada. Se o acesso privado continuar indisponível, registrar a etapa bloqueada sem atribuir causa específica sem evidência.

---

<a id="a04"></a>

## A04 · Conciliar a cópia migrada por usuário e período

**P0** · Depende de [A01](SPEC-01-ambiente.md#a01)

**Escopo.** Reconciliar a cópia migrada autorizada em leitura. Não reparar dados, remover o filtro de proprietário, disparar geradores ou executar onboarding nessa cópia. Se a cópia não estiver disponível, distinguir a lacuna de dados reais do resultado com fixtures.

1. Conferir identidade de `GET /auth/me` contra `app_users.id`, `profiles.user_id` e proprietário de cada vínculo. Seguir [`src/auth/auth.service.ts`](../../../src/auth/auth.service.ts) e [`src/profiles/profiles.repository.ts`](../../../src/profiles/profiles.repository.ts). Investigar perfis ausentes, referências órfãs ou cruzadas sem expor identificadores completos.
2. Por usuário e competência, levantar contagens e somas de inteiros antes e depois dos filtros da API. Separar ativos, arquivados e cancelados conforme o domínio. Usar o intervalo desde o primeiro dia inclusive até o mês seguinte exclusivo quando a data do lançamento definir o recorte. Distinguir competência, vencimento e data de pagamento.
3. Comparar registros persistidos, resultado do repository, DTO e todas as páginas. Conferir contas, categorias, fontes, transações, cartões e faturas, orçamento e períodos, recorrências, reservas, empréstimos, dívidas, investimentos e auditoria. Para cadastros sem valor ou mês, usar “não aplicável”. Evitar somar principal com parcelas ou transferências como receita.

| Domínio e recorte | Usuário abreviado | Mês e estado | Banco (quantidade e centavos) | API (quantidade e centavos) | Primeiro desvio | Causa ou reprodução |
|---|---|---|---|---|---|---|
| Identidade, perfil, conta e categoria | A `3d48d810`, B `0f53a02a` | Ativos onde aplicável | 1 de cada por titular | Mesmos IDs | Nenhum | Identidade e perfil conferidos com vínculos do lançamento |
| Despesa ativa | A | 2026-12 | 1 / 1234 | 1 / 1234 | Nenhum | ID `3b4d082b`, saldo 8766 |
| Despesa ativa | B | 2026-12 | 1 / 1234 | 1 / 1234 | Nenhum | ID `34413c35`, saldo 8766 |
| Fontes, cartões, faturas, orçamentos, períodos | A e B | 2026-12 quando aplicável | 0 por domínio | 0 por domínio | Nenhum | Controle vazio |
| Contas fixas, receitas recorrentes e ocorrências | A e B | 2026-12 quando aplicável | 0 por domínio | 0 por domínio | Nenhum | Controle vazio |
| Reservas, empréstimos, dívidas, investimentos e avaliações | A e B | Coleções da amostra | 0 por domínio | 0 por domínio | Nenhum | Controle vazio |
| Auditoria | A e B | Antes da navegação | 2 eventos por titular | Mesmos 2 IDs | Nenhum | Filtro pela despesa alheia retornou zero |
| Cópia migrada | Não identificada | Pendente | NOT RUN | NOT RUN | Indeterminado | Falta a referência autorizada do registro original |

O histórico de dezembro respondeu 200 com uma entrada por titular na página 0 de tamanho 25. Ambos os usuários receberam zero ao filtrar por conta ou categoria do outro. Janeiro de 2025 foi o controle vazio. Esses resultados não comprovam vínculos de registros migrados, arquivados ou cancelados fora da amostra.

**Aceite e teste.** Cada diferença ganha causa demonstrada ou reprodução mínima e próximo responsável. No banco de testes isolado criar dois usuários sintéticos com lançamentos semelhantes na mesma data. Listas, detalhes, filtros, totais e auditoria de um nunca revelam o outro. Registrar o resultado da conciliação migrada separadamente.
