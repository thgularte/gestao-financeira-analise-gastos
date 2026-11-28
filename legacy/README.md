# API de Gestão Financeira

API REST para organização financeira pessoal construída com NestJS, TypeScript, Prisma e SQLite.

O núcleo do domínio é `Transaction`, que representa receitas, despesas e transferências entre contas. Cada recurso pertence ao usuário autenticado e a API nunca aceita `userId` do cliente para definir ownership.

## Escopo atual

A API suporta:

- usuários e autenticação JWT;
- contas financeiras;
- categorias hierárquicas;
- fontes de renda;
- cartões de crédito;
- receitas, despesas e transferências;
- reservas para contas a pagar, pagamentos vinculados e sobra liberada;
- formas de pagamento e classificação de despesas;
- preservação do histórico por desativação de recursos em uso.

Ainda não fazem parte deste projeto:

- faturas;
- parcelamentos;
- recorrências automáticas;
- investimentos;
- empréstimos;
- tags;
- relatórios e dashboards avançados.

## Tecnologias

- NestJS 11
- TypeScript
- Prisma 5
- SQLite
- JWT e Passport
- bcrypt
- class-validator e class-transformer
- Jest e Supertest

## Domínio

```text
User
 ├── Account
 ├── Category
 ├── IncomeSource
 ├── Card
 └── Transaction
```

### Valores monetários

Todo dinheiro é recebido pela API e persistido em centavos, usando números inteiros.

```text
R$ 0,10    -> 10
R$ 107,54  -> 10754
R$ 2.100,00 -> 210000
```

Não envie valores decimais como `107.54`. Envie `10754`.

Os seguintes campos utilizam centavos:

- `Account.initialBalance`;
- `IncomeSource.expectedAmount`;
- `Card.limit`;
- `Transaction.amount`.
- `ExpenseReservation.reservedAmount`.

### Enums da aplicação

O SQLite usado pelo projeto não possui enums nativos compatíveis com o Prisma 5. Por isso, os valores são armazenados como texto e validados pelos DTOs e pelas regras de domínio.

Principais valores aceitos:

```text
AccountType:
CHECKING_ACCOUNT | SAVINGS | PAYMENT_ACCOUNT | WALLET | CASH

CategoryType:
INCOME | EXPENSE | BOTH

IncomeSourceType:
SALARY | SCHOLARSHIP | FREELANCE | GIFT | DAILY_ALLOWANCE
SALE | REFUND | OTHER

IncomeFrequency:
WEEKLY | BIWEEKLY | MONTHLY | QUARTERLY | SEMIANNUAL | ANNUAL | OTHER

TransactionType:
INCOME | EXPENSE | TRANSFER

TransactionStatus:
PENDING | CONFIRMED | CANCELLED

ExpenseReservationStatus:
OPEN | SETTLED | CANCELLED

ExpenseClassification:
ESSENTIAL | NON_ESSENTIAL

PaymentMethod:
PIX | DEBIT | CREDIT | CASH | BANK_TRANSFER | BOLETO | OTHER
```

## Instalação

### 1. Instale as dependências

```bash
npm install
```

### 2. Configure o ambiente

Crie um arquivo `.env` na raiz:

```env
DATABASE_URL="file:./dev.db"
JWT_SECRET="substitua-por-um-segredo-longo-e-aleatorio"
PORT=3000
```

`JWT_SECRET` é obrigatório. A aplicação falha durante a inicialização se ele estiver ausente ou vazio.

### 3. Gere o Prisma Client

```bash
npx prisma generate
```

### 4. Aplique as migrations existentes

Antes de aplicar migrations em um banco que já possua dados, faça backup do arquivo SQLite.

```bash
npx prisma migrate deploy
```

Não é necessário e não deve ser usado `prisma migrate reset` para atualizar um banco existente.

### 5. Inicie a API

```bash
npm run start:dev
```

A aplicação utiliza a porta `3000` por padrão.

## Autenticação

As únicas operações públicas de domínio são o cadastro e o login. As demais rotas exigem um token JWT no cabeçalho:

```http
Authorization: Bearer <access_token>
```

### Cadastro

```http
POST /users
Content-Type: application/json
```

```json
{
  "name": "Maria",
  "email": "maria@example.com",
  "password": "senha-segura"
}
```

### Login

```http
POST /auth/login
Content-Type: application/json
```

```json
{
  "email": "maria@example.com",
  "password": "senha-segura"
}
```

Resposta:

```json
{
  "access_token": "..."
}
```

Senhas e hashes nunca são retornados pelas respostas HTTP.

## Endpoints

Todas as rotas abaixo, exceto cadastro e login, são privadas.

| Método   | Rota                  | Descrição                                     |
| -------- | --------------------- | --------------------------------------------- |
| `POST`   | `/users`              | Cadastra um usuário                           |
| `GET`    | `/users/me`           | Retorna o perfil autenticado                  |
| `PATCH`  | `/users/me`           | Atualiza o perfil autenticado                 |
| `DELETE` | `/users/me`           | Exclui o usuário autenticado quando permitido |
| `POST`   | `/auth/login`         | Realiza login                                 |
| `POST`   | `/accounts`           | Cria uma conta                                |
| `GET`    | `/accounts`           | Lista as contas do usuário                    |
| `GET`    | `/accounts/:id`       | Consulta uma conta do usuário                 |
| `PATCH`  | `/accounts/:id`       | Atualiza uma conta do usuário                 |
| `DELETE` | `/accounts/:id`       | Exclui ou desativa uma conta                  |
| `POST`   | `/categories`         | Cria uma categoria                            |
| `GET`    | `/categories`         | Lista categorias e filhos                     |
| `GET`    | `/categories/:id`     | Consulta uma categoria                        |
| `PATCH`  | `/categories/:id`     | Atualiza uma categoria                        |
| `DELETE` | `/categories/:id`     | Exclui ou desativa uma categoria              |
| `POST`   | `/income-sources`     | Cria uma fonte de renda                       |
| `GET`    | `/income-sources`     | Lista fontes de renda                         |
| `GET`    | `/income-sources/:id` | Consulta uma fonte de renda                   |
| `PATCH`  | `/income-sources/:id` | Atualiza uma fonte de renda                   |
| `DELETE` | `/income-sources/:id` | Exclui ou desativa uma fonte                  |
| `POST`   | `/cards`              | Cria um cartão de crédito                     |
| `GET`    | `/cards`              | Lista cartões de crédito                      |
| `GET`    | `/cards/:id`          | Consulta um cartão                            |
| `PATCH`  | `/cards/:id`          | Atualiza um cartão                            |
| `DELETE` | `/cards/:id`          | Exclui ou desativa um cartão                  |
| `POST`   | `/transactions`       | Registra uma movimentação                     |
| `GET`    | `/transactions`       | Lista o histórico de movimentações            |
| `GET`    | `/transactions/:id`   | Consulta uma movimentação                     |
| `PATCH`  | `/transactions/:id`   | Atualiza uma movimentação                     |
| `DELETE` | `/transactions/:id`   | Exclui uma movimentação                       |
| `POST`   | `/expense-reservations` | Cria uma reserva para uma conta a pagar     |
| `GET`    | `/expense-reservations` | Lista reservas com valores pagos e restantes |
| `GET`    | `/expense-reservations/:id` | Consulta uma reserva                     |
| `PATCH`  | `/expense-reservations/:id` | Edita, encerra ou cancela uma reserva     |
| `DELETE` | `/expense-reservations/:id` | Exclui uma reserva sem pagamentos          |

## Exemplos

### Conta financeira

```json
{
  "name": "Banco do Brasil",
  "institution": "Banco do Brasil",
  "type": "CHECKING_ACCOUNT",
  "initialBalance": 10000,
  "initialBalanceDate": "2026-09-01"
}
```

### Categoria hierárquica

Categoria pai:

```json
{
  "name": "Transportation",
  "type": "EXPENSE"
}
```

Subcategoria:

```json
{
  "name": "Fuel",
  "type": "EXPENSE",
  "parentId": "uuid-da-categoria-transportation"
}
```

### Fonte de renda

```json
{
  "name": "Bolsa Mestrado",
  "type": "SCHOLARSHIP",
  "expectedAmount": 210000,
  "recurring": true,
  "frequency": "MONTHLY",
  "startDate": "2026-09-01"
}
```

Uma fonte representa a origem ou expectativa da renda. O recebimento efetivo deve ser registrado como uma transação `INCOME`.

### Cartão de crédito

```json
{
  "name": "Nubank",
  "institution": "Nubank",
  "limit": 500000,
  "closingDay": 20,
  "dueDay": 27,
  "defaultPaymentAccountId": "uuid-da-conta"
}
```

`Card` representa somente cartão de crédito. Pagamentos em débito utilizam `paymentMethod: "DEBIT"` e uma conta de origem.

### Reserva para uma conta a pagar

```json
{
  "description": "Conta de energia",
  "reservedAmount": 30000,
  "dueDate": "2026-09-20",
  "accountId": "uuid-da-conta",
  "categoryId": "uuid-da-categoria"
}
```

O pagamento é uma transação `EXPENSE` normal com
`expenseReservationId`. Se forem reservados R$ 300,00 e pagos R$ 247,50,
`remainingAmount` será R$ 52,50. Enquanto a reserva estiver `OPEN`, essa
diferença continua reservada; ao mudar o status para `SETTLED`, ela aparece em
`releasedAmount` e volta ao saldo disponível.

As respostas de conta incluem `currentBalance`, `reservedBalance` e
`availableBalance`. Somente transações confirmadas alteram esses valores.

### Receita

```json
{
  "type": "INCOME",
  "description": "Bolsa Mestrado",
  "amount": 210000,
  "occurredAt": "2026-09-02",
  "competenceDate": "2026-09-01",
  "destinationAccountId": "uuid-da-conta",
  "incomeSourceId": "uuid-da-fonte",
  "categoryId": "uuid-da-categoria",
  "status": "CONFIRMED"
}
```

### Despesa no crédito

```json
{
  "type": "EXPENSE",
  "description": "ChatGPT",
  "amount": 10754,
  "occurredAt": "2026-09-03",
  "competenceDate": "2026-09-01",
  "categoryId": "uuid-da-categoria-software",
  "classification": "ESSENTIAL",
  "paymentMethod": "CREDIT",
  "cardId": "uuid-do-cartao",
  "status": "CONFIRMED"
}
```

### Despesa no débito

```json
{
  "type": "EXPENSE",
  "description": "Gasolina",
  "amount": 5000,
  "occurredAt": "2026-09-04",
  "competenceDate": "2026-09-01",
  "categoryId": "uuid-da-categoria-fuel",
  "classification": "ESSENTIAL",
  "paymentMethod": "DEBIT",
  "originAccountId": "uuid-da-conta",
  "status": "CONFIRMED"
}
```

### Transferência

```json
{
  "type": "TRANSFER",
  "description": "Transferência entre contas",
  "amount": 50000,
  "occurredAt": "2026-09-05",
  "competenceDate": "2026-09-01",
  "originAccountId": "uuid-da-conta-de-origem",
  "destinationAccountId": "uuid-da-conta-de-destino",
  "paymentMethod": "BANK_TRANSFER",
  "status": "CONFIRMED"
}
```

Transferências permanecem com tipo próprio e não representam receita nem despesa.

## Regras de transação

### Receita

- `amount` deve ser inteiro e positivo;
- exige `destinationAccountId`;
- pode possuir `incomeSourceId` e categoria compatível;
- não aceita cartão ou classificação de despesa.

### Despesa

- `amount` deve ser inteiro e positivo;
- exige `paymentMethod`;
- `CREDIT` exige `cardId`;
- métodos diferentes de `CREDIT` exigem `originAccountId`;
- pode possuir categoria e classificação `ESSENTIAL` ou `NON_ESSENTIAL`.
- pode possuir `expenseReservationId`; nesse caso não aceita `CREDIT` e a conta
  de origem deve ser a mesma conta da reserva aberta.

### Reserva

- exige conta ativa do usuário, valor positivo e vencimento;
- aceita categoria de despesa ou de ambos os tipos;
- pagamentos confirmados reduzem o restante reservado;
- `SETTLED` libera a diferença entre o valor reservado e o total pago;
- `CANCELLED` deixa de comprometer saldo;
- reservas com pagamentos são preservadas e não podem ser excluídas.

### Transferência

- exige conta de origem e destino;
- origem e destino devem ser diferentes;
- não aceita cartão, categoria, classificação ou fonte de renda;
- não pode utilizar `CREDIT`.

Todas as contas, categorias, fontes e cartões relacionados devem pertencer ao usuário autenticado e estar ativos.

## Validação e erros

A validação global utiliza:

```ts
ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
```

Campos extras são rejeitados. Emails, UUIDs, datas, enums, inteiros positivos e dias do mês são validados nos DTOs.

Principais respostas de erro:

| Status | Situação                                           |
| ------ | -------------------------------------------------- |
| `400`  | Payload inválido ou regra de domínio violada       |
| `401`  | Token ausente, inválido ou credenciais incorretas  |
| `404`  | Recurso inexistente ou pertencente a outro usuário |
| `409`  | Duplicidade ou conflito de integridade             |

Erros internos e mensagens do Prisma não são expostos ao cliente.

## Exclusão e histórico

Contas, categorias, fontes de renda e cartões sem referências podem ser excluídos fisicamente. Quando o recurso já participa do histórico financeiro, `DELETE` altera `active` para `false`.

Recursos inativos continuam preservados para contextualizar transações antigas, mas não podem ser usados em novas movimentações.

## Migrations e dados legados

A migration `20260923000000_financial_foundation`:

- converte valores `REAL` para centavos com `ROUND(valor * 100)`;
- transforma `fixed_income` em uma `IncomeSource` mensal, sem criar recebimentos fictícios;
- preserva transações, categorias e cartões existentes;
- mantém `dueDay` nulo em cartões antigos, pois esse dado não existia anteriormente;
- copia a data antiga da transação para `occurredAt` e `competenceDate`.

Transações antigas podem permanecer sem conta ou classificação porque essas informações não existiam no modelo anterior.

## Estrutura principal

```text
src/
├── accounts/
├── auth/
├── cards/
├── categories/
├── common/
│   ├── decorators/
│   ├── enums/
│   └── filters/
├── income-sources/
├── prisma/
├── transactions/
└── users/
```

## Testes e qualidade

### Typecheck

```bash
npx tsc --noEmit --incremental false
```

### Testes unitários

```bash
npm test -- --runInBand --no-cache
```

### Testes E2E

```bash
npm run test:e2e -- --runInBand --no-cache
```

Os testes E2E criam um SQLite temporário, aplicam todas as migrations e removem o arquivo ao final. O banco de desenvolvimento não é alterado.

### Lint sem alterações automáticas

O script `npm run lint` atual contém `--fix`. Para apenas verificar o código, utilize:

```bash
npx eslint "{src,test}/**/*.ts"
```
