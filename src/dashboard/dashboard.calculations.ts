import { UnprocessableEntityException } from '@nestjs/common';
import { calculateNextMonthProjection } from './next-month-projection';

export type DashboardAccount = ReturnType<
  typeof import('./dashboard.mapper').mapDashboardAccount
>;
export type DashboardTransaction = ReturnType<
  typeof import('./dashboard.mapper').mapDashboardTransaction
>;
export type DashboardCategory = {
  categoryId: string;
  categoryName: string;
  amountCents: number;
};

function addSafe(left: number, right: number, label = 'O total calculado') {
  const total = left + right;
  if (!Number.isSafeInteger(total)) {
    throw new UnprocessableEntityException(
      `${label} excede a faixa segura de centavos inteiros.`,
    );
  }
  return total;
}

function nextMonthStart(month: string) {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  return monthNumber === 12
    ? `${String(year + 1).padStart(4, '0')}-01-01`
    : `${String(year).padStart(4, '0')}-${String(monthNumber + 1).padStart(2, '0')}-01`;
}

export function calculateDashboardSummary(
  accounts: readonly DashboardAccount[],
  transactions: readonly DashboardTransaction[],
  month: string,
  commitments: {
    fixedBillCents: number;
    budgetCents: number;
    reserveCents: number;
    statementCents: number;
  },
  installments: { essentialCents: number; nonEssentialCents: number },
  categoryRows: readonly DashboardCategory[],
) {
  const monthEndExclusive = nextMonthStart(month);
  const cardInstallmentExpensesCents = addSafe(
    installments.essentialCents,
    installments.nonEssentialCents,
    'As parcelas',
  );
  const immediateTransactions = transactions.filter(
    (row) =>
      row.transaction_date >= month && row.transaction_date < monthEndExclusive,
  );
  const incomeCents = immediateTransactions
    .filter((row) => row.transaction_type === 'INCOME')
    .reduce((total, row) => addSafe(total, row.amount_cents, 'As receitas'), 0);
  const immediateExpensesCents = immediateTransactions
    .filter((row) => row.transaction_type === 'EXPENSE')
    .reduce(
      (total, row) => addSafe(total, row.amount_cents, 'As despesas imediatas'),
      0,
    );
  const expensesCents = addSafe(
    immediateExpensesCents,
    cardInstallmentExpensesCents,
    'As despesas reconhecidas',
  );
  const essentialImmediateExpensesCents = immediateTransactions
    .filter((row) => row.transaction_type === 'EXPENSE')
    .reduce((total, row) => {
      if (row.is_essential === true)
        return addSafe(total, row.amount_cents, 'As despesas essenciais');
      if (row.is_essential === false) return total;
      throw new UnprocessableEntityException(
        'Toda despesa reconhecida deve possuir classificação essencial.',
      );
    }, 0);
  const nonEssentialImmediateExpensesCents =
    immediateExpensesCents - essentialImmediateExpensesCents;
  const essentialExpenseCents = addSafe(
    essentialImmediateExpensesCents,
    installments.essentialCents,
    'As despesas essenciais',
  );
  const nonEssentialExpenseCents = addSafe(
    nonEssentialImmediateExpensesCents,
    installments.nonEssentialCents,
    'As despesas não essenciais',
  );
  if (
    addSafe(essentialExpenseCents, nonEssentialExpenseCents) !== expensesCents
  ) {
    throw new UnprocessableEntityException(
      'A classificação de gastos não reconcilia com as despesas reconhecidas.',
    );
  }
  const seen = new Set<string>();
  const categorySpending = [...categoryRows]
    .map((row) => {
      if (
        !row.categoryId ||
        !row.categoryName.trim() ||
        seen.has(row.categoryId) ||
        !Number.isSafeInteger(row.amountCents) ||
        row.amountCents <= 0
      ) {
        throw new UnprocessableEntityException(
          'Os gastos por categoria retornados pelo banco são inválidos.',
        );
      }
      seen.add(row.categoryId);
      return { ...row };
    })
    .sort(
      (left, right) =>
        right.amountCents - left.amountCents ||
        left.categoryName.localeCompare(right.categoryName),
    );
  const categoryTotal = categorySpending.reduce(
    (total, row) => addSafe(total, row.amountCents, 'Os gastos por categoria'),
    0,
  );
  if (categoryTotal !== expensesCents) {
    throw new UnprocessableEntityException(
      'Os gastos por categoria não reconciliam com as despesas reconhecidas.',
    );
  }

  const accountRows = accounts.map((account) => {
    let balance = account.initial_balance_cents;
    for (const tx of transactions) {
      if (tx.transaction_date <= account.initial_balance_date) continue;
      const source = tx.source_account_id === account.id;
      const destination = tx.destination_account_id === account.id;
      if (
        ['INCOME', 'LOAN_REPAYMENT'].includes(tx.transaction_type) &&
        destination
      )
        balance = addSafe(balance, tx.amount_cents, 'O saldo da conta');
      else if (
        [
          'EXPENSE',
          'CARD_PAYMENT',
          'LOAN_DISBURSEMENT',
          'DEBT_PAYMENT',
        ].includes(tx.transaction_type) &&
        source
      )
        balance = addSafe(balance, -tx.amount_cents, 'O saldo da conta');
      else if (
        ['TRANSFER', 'INVESTMENT_TRANSFER'].includes(tx.transaction_type)
      ) {
        const delta =
          (destination ? tx.amount_cents : 0) - (source ? tx.amount_cents : 0);
        balance = addSafe(balance, delta, 'O saldo da conta');
      }
    }
    return {
      id: account.id,
      name: account.name,
      accountType: account.account_type,
      balanceCents: balance,
    };
  });
  const cashBalanceCents = accountRows.reduce(
    (total, account) =>
      account.accountType === 'INVESTMENT'
        ? total
        : addSafe(total, account.balanceCents, 'O saldo em caixa'),
    0,
  );
  const totalCommittedCents = [
    commitments.fixedBillCents,
    commitments.budgetCents,
    commitments.reserveCents,
    commitments.statementCents,
  ].reduce((total, amount) => addSafe(total, amount, 'Os compromissos'), 0);
  const availableBalanceCents = cashBalanceCents - totalCommittedCents;
  if (!Number.isSafeInteger(availableBalanceCents))
    throw new UnprocessableEntityException(
      'O saldo disponível excede a faixa segura de centavos.',
    );
  const resultCents = incomeCents - expensesCents;
  if (!Number.isSafeInteger(resultCents))
    throw new UnprocessableEntityException(
      'O resultado excede a faixa segura de centavos.',
    );
  const essentialExpensePercent =
    expensesCents > 0
      ? Math.round((essentialExpenseCents / expensesCents) * 1000) / 10
      : null;
  const recentMovements = [...transactions]
    .sort(
      (left, right) =>
        right.transaction_date.localeCompare(left.transaction_date) ||
        right.created_at.localeCompare(left.created_at),
    )
    .slice(0, 5)
    .map((row) => ({
      id: row.id,
      description: row.description,
      transactionType: row.transaction_type,
      transactionDate: row.transaction_date,
      amountCents: row.amount_cents,
    }));

  return {
    monthStart: month,
    monthEndExclusive,
    cashBalanceCents,
    availableBalanceCents,
    incomeCents,
    expensesCents,
    immediateExpensesCents,
    cardInstallmentExpensesCents,
    essentialExpenseCents,
    nonEssentialExpenseCents,
    essentialExpensePercent,
    nonEssentialExpensePercent:
      essentialExpensePercent === null ? null : 100 - essentialExpensePercent,
    categorySpending,
    resultCents,
    fixedBillCommitmentCents: commitments.fixedBillCents,
    budgetCommitmentCents: commitments.budgetCents,
    reserveCommitmentCents: commitments.reserveCents,
    statementCommitmentCents: commitments.statementCents,
    totalCommittedCents,
    accounts: accountRows,
    recentMovements,
  };
}

export { calculateNextMonthProjection };
