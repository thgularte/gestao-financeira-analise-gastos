# Baseline e ledger de migrations

`db_finance_app_teste.schema.sql` registra o schema estrutural do PostgreSQL local `db_finance_app_teste`, obtido com PostgreSQL/pg_dump 18.3 em 13/12/2026. `migration-baseline.json` contém o SHA-256 desse snapshot, a versão de corte `0020` e os hashes dos arquivos SQL `0001`–`0020` disponíveis no workspace.

Esse baseline descreve apenas o efeito estrutural agregado conferido no banco de teste. Ele **não** declara que cada migration `0001`–`0020` foi executada individualmente, nem reconstrói um histórico de aplicação inexistente.

## Primeiro bootstrap

1. Configure a conexão local do backend para `db_finance_app_teste`.
2. Rode `npm run migrations:status` e confira o banco informado.
3. Rode `npm run migrations:baseline` uma única vez. O comando recusa outro banco/host, verifica os hashes das migrations históricas e compara o dump estrutural efetivo com o snapshot antes de qualquer escrita.

O bootstrap cria `public.schema_migrations`, insere somente um marcador `BASELINE` até `0020` e registra a migration real `0021_create_schema_migrations.sql`. Não insere linhas de aplicação fictícias para `0001`–`0020` e não reaplica esses arquivos.

## Alterações futuras

- Adicione uma migration SQL sequencial (`0022_*.sql`, `0023_*.sql` etc.).
- Não edite migrations históricas; o runner valida seus checksums contra o manifesto.
- Não inclua `BEGIN`/`COMMIT` no arquivo: `scripts/migrate.js` envolve cada migration e o respectivo registro de checksum na mesma transação.
- Execute `npm run migrations:status` para conferir pendências e `npm run migrations:up` para aplicar. O runner usa lock advisory, valida arquivo/checksum e recusa destinos fora do PostgreSQL local `db_finance_app_teste`.

O baseline foi capturado sem dados de negócio; nenhum fixture financeiro está no snapshot.
