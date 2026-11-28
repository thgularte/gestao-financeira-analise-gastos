# Especificação: reservas para contas a pagar

## Objetivo

Permitir reservar parte do saldo de uma conta para uma despesa futura, registrar o
valor efetivamente pago por meio de transações e liberar a sobra quando a conta for
encerrada.

## Regras de domínio

- Cada reserva pertence a um usuário e a uma conta ativa do mesmo usuário.
- A reserva guarda descrição, valor reservado, vencimento, categoria e observação.
- Somente transações `EXPENSE`, não pagas por `CREDIT`, podem usar uma reserva.
- A conta de origem da transação deve ser a mesma conta da reserva.
- Somente transações `CONFIRMED` compõem o valor pago.
- Enquanto a reserva estiver `OPEN`, o restante positivo continua indisponível.
- Ao mudar a reserva para `SETTLED`, o restante positivo é a sobra liberada.
- Uma reserva `CANCELLED` não compromete saldo e não aceita novos pagamentos.
- O valor pago pode superar o reservado; nesse caso o restante e a sobra são zero
  e o excesso é informado separadamente.

## Valores calculados

```text
paidAmount = soma das transações confirmadas vinculadas
remainingAmount = max(reservedAmount - paidAmount, 0)
reservedBalance = status OPEN ? remainingAmount : 0
releasedAmount = status SETTLED ? remainingAmount : 0
overpaidAmount = max(paidAmount - reservedAmount, 0)
availableBalance = currentBalance - reservas abertas restantes
```

O saldo atual é o saldo inicial acrescido de receitas e transferências recebidas e
reduzido por despesas e transferências enviadas, considerando apenas transações
confirmadas.

## Contrato

- CRUD autenticado em `/expense-reservations`.
- `Transaction` recebe `expenseReservationId` opcional.
- As respostas de conta incluem `currentBalance`, `reservedBalance` e
  `availableBalance`.
- A interface desktop oferece uma tela de reservas, permite vincular uma reserva
  aberta ao criar uma despesa e apresenta os três saldos nas contas.
