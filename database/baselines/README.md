# Baseline e ledger de migrations

`db_finance_app_teste.schema.sql` registra o schema estrutural do PostgreSQL local `db_finance_app_teste`, obtido com PostgreSQL/pg_dump 18.3 em 13/12/2026. `migration-baseline.json` contém o SHA-256 desse snapshot, a versão de corte `0020` e os hashes dos arquivos SQL `0001`–`0020` disponíveis no workspace.

Esse baseline descreve apenas o efeito estrutural agregado conferido no banco de teste. Ele **não** declara que cada migration `0001`–`0020` foi executada individualmente, nem reconstrói um histórico de aplicação inexistente.

## Primeiro bootstrap

O snapshot contém apenas o schema `public`. No PostgreSQL descartável do CI, os dois workflows carregam primeiro `ci-user-context.sql`, que reproduz a função `app.current_user_id()` da instância de referência. Ela lê o identificador definido na transação pelo NestJS. Não execute esse preparo sobre uma base já inicializada. O cluster vazio já possui `public`, portanto o CI torna somente a criação desse schema condicional no fluxo enviado ao psql. O arquivo do snapshot permanece intacto.

O Git usa LF para os SQLs. O validador reconstrói em memória os finais originais do manifesto (CRLF no snapshot e em 0001–0003, LF em 0004–0020). O dump efetivo ignora os marcadores aleatórios de restrição do pg_dump. O ledger aceita os dois finais históricos de 0021 e grava novas migrations em LF. Tanto `status` quanto `up` verificam todas as versões aplicadas antes de prosseguir. Rode `npm run test:migration-target` para conferir os dois formatos e os casos de alteração indevida.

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
