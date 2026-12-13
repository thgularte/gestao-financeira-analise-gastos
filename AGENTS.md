# Instruções do projeto

- Trabalhe sozinho. Não delegue, não ative skills sem solicitação explícita e não faça auditoria global por rotina.
- Execute somente a tarefa/requisito solicitado. Leia a seção pertinente da spec e os arquivos diretamente envolvidos; siga imports apenas quando necessário.
- Confira branch e `git status --short`; preserve alterações locais. Não faça push, reset, deploy ou commit sem autorização. Commits autorizados em português.
- Nunca acesse produção, exponha segredos ou aplique migrations sem autorização explícita. Antes de testes com escrita, confirme o destino efetivo `db_finance_app_teste` e a segurança das fixtures.
- Documente causa e proposta antes de corrigir; se houver decisão arquitetural, mudança de contrato ou migration não aprovada, pare e peça autorização.
- Preserve centavos inteiros seguros, datas civis, isolamento por usuário, atomicidade e auditoria; não duplique efeitos financeiros. Não altere regras de negócio fora do escopo.
- Rode testes diretamente afetados. Regressão completa na conclusão do marco ou quando risco financeiro/segurança exigir; não repita resultados antigos como novos. Limite logs ao necessário.
- Atualize somente a spec afetada e seu status no índice quando mudar. Não crie relatórios/ADRs extras sem necessidade; registre decisões relevantes na documentação existente ou ADR solicitado.
- Entregue resumo curto: alterações, testes executados e resultados, pendências e próxima ação. Se ficar bloqueado, registre a causa e encerre em vez de expandir escopo.

## Backend
- NestJS/PostgreSQL é a fonte de verdade. Confira controllers, DTOs, serviços, repositories, SQL e testes diretamente afetados. Frontend: `finance-app`, specs em sua pasta `specs/`.
- Preserve contrato REST `/api/v1`, autorização por usuário, transações e Financial Change Log. Proteja mutações de duplicidade e concorrência conforme decisões aprovadas.
- Use o mecanismo transacional existente; não introduza dependências sem necessidade. Testes de integração somente com banco isolado confirmado; não execute scripts que apliquem migrations sem autorização.

## Autorização contínua do usuário (2026-12-13)
- Para a fila de specs ativa nos projetos `finance-app` e `gestao-financeira-analise-gastos`, estão autorizados implementação, testes/fixtures financeiras e commits locais em português, sequencialmente, preservando alterações preexistentes. Não pedir autorização novamente para essas operações rotineiras.
- Banco de escrita permitido somente PostgreSQL local `db_finance_app_teste`, após preflight da conexão efetiva. Migrations versionadas também estão autorizadas apenas nesse alvo. Sem produção, push, deploy ou operações destrutivas sobre dados existentes.
- Decisões técnicas reversíveis dentro da SPEC estão autorizadas; documentar decisões e evidências. Pausar somente por risco real, conflito, decisão indispensável ou impossibilidade técnica.
