import { BadRequestException } from '@nestjs/common';

function safeSum(
  rows: readonly { cents: number; include?: boolean }[],
  label: string,
) {
  return rows.reduce((total, row) => {
    if (row.include === false) return total;
    if (!Number.isSafeInteger(row.cents) || row.cents < 0)
      throw new BadRequestException(
        `${label} deve usar centavos inteiros não negativos.`,
      );
    const next = total + row.cents;
    if (!Number.isSafeInteger(next))
      throw new BadRequestException(
        `${label} excede a faixa segura de centavos.`,
      );
    return next;
  }, 0);
}

export function calculateNextMonthProjection(input: {
  periodMonth: string;
  incomeOccurrences: readonly { expectedAmountCents: number; status: string }[];
  fixedBillOccurrences: readonly {
    reservedAmountCents: number;
    status: string;
  }[];
  budgetPeriods: readonly { reservedAmountCents: number }[];
  installments: readonly { statementMonth: string; amountCents: number }[];
}) {
  const expectedIncomeCents = safeSum(
    input.incomeOccurrences.map((row) => ({
      cents: row.expectedAmountCents,
      include: row.status === 'EXPECTED',
    })),
    'As receitas esperadas',
  );
  const expectedFixedBillsCents = safeSum(
    input.fixedBillOccurrences.map((row) => ({
      cents: row.reservedAmountCents,
      include: row.status === 'PENDING',
    })),
    'As contas previstas',
  );
  const budgetCents = safeSum(
    input.budgetPeriods.map((row) => ({ cents: row.reservedAmountCents })),
    'Os orçamentos projetados',
  );
  const contractedInstallmentsCents = safeSum(
    input.installments.map((row) => ({
      cents: row.amountCents,
      include: row.statementMonth === input.periodMonth,
    })),
    'As parcelas contratadas',
  );
  const projectedResultCents =
    expectedIncomeCents -
    expectedFixedBillsCents -
    budgetCents -
    contractedInstallmentsCents;
  if (!Number.isSafeInteger(projectedResultCents))
    throw new BadRequestException(
      'O resultado projetado excede a faixa segura de centavos.',
    );
  return {
    periodMonth: input.periodMonth,
    expectedIncomeCents,
    expectedFixedBillsCents,
    budgetCents,
    contractedInstallmentsCents,
    projectedResultCents,
  };
}
