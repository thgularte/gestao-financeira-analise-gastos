# API de gestão financeira

API REST em NestJS e TypeScript para o banco PostgreSQL do Finance App. O runtime usa `pg` com consultas SQL e funções do banco; Prisma e SQLite permanecem apenas no material legado e nos scripts de importação.

> A API e o frontend ainda são projetos separados. Os documentos em `docs/` registram que o frontend consultado durante a implementação continua no Supabase; sua migração para esta API não faz parte deste repositório.

## Recursos

As rotas autenticadas em `/api/v1` cobrem perfil, contas, categorias, fontes de renda, transações, orçamentos, meses financeiros, cartões e faturas, contas fixas, receitas recorrentes, reservas, investimentos, empréstimos, dívidas, dashboard e histórico de alterações. A documentação OpenAPI fica em `/api/docs`. As rotas de saúde ficam em `/api/v1/health` e `/api/v1/health/ready`.

Os valores monetários da API são inteiros em centavos. Datas civis são strings no formato `YYYY-MM-DD`. O usuário é identificado pelo JWT, sem aceitar um identificador de usuário fornecido pelo cliente como autoridade para as operações.

## Configuração

1. Instale as dependências com `npm ci`.
2. Copie `.env.example` para `.env` e configure as credenciais do PostgreSQL local e um `JWT_SECRET` de pelo menos 32 caracteres.
3. Prepare o schema Finance App no banco configurado e aplique as migrations de `database/migrations/` na ordem numérica. Elas acrescentam recursos necessários à API; não criam o schema completo.
4. Inicie com `npm run start:dev`.

O banco e suas funções SQL são necessários para usar as rotas de domínio. O acesso ao banco é verificado em `/health/ready`.

## Verificação

```bash
npm run typecheck
npm run lint
npm test -- --runInBand
npm run build
```

`npm run test:integration` executa testes contra o PostgreSQL configurado e cria dados de teste. Use um banco de teste preparado para isso. As suítes estão em `test/phase*.integration-spec.ts`.

## Documentação e histórico

- [Especificações de integração do Finance App](docs/specs/roadmap-integracao/README.md) com as responsabilidades da API, dependências e cenários de teste do roadmap de 22/12/2026.

- `docs/DECISIONS.md`: decisões da arquitetura PostgreSQL.
- `docs/API_IMPLEMENTATION_PHASE_*.md`: contratos, comportamento e limitações de cada fase.
- `legacy/README.md`: documentação da API anterior baseada em Prisma e SQLite.

Os arquivos em `legacy/` e as migrations em `prisma/` preservam o histórico da implementação SQLite; eles não são carregados pela API PostgreSQL.
