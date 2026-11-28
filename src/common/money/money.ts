import { BadRequestException } from '@nestjs/common';

export const MAX_SAFE_CENTS = Number.MAX_SAFE_INTEGER;

export function safeBigintToNumber(
  value: unknown,
  field = 'amountCents',
): number {
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) {
    throw new Error(`Invalid bigint received for ${field}`);
  }
  const parsed = BigInt(value);
  if (parsed > BigInt(MAX_SAFE_CENTS) || parsed < BigInt(-MAX_SAFE_CENTS)) {
    throw new Error(
      `Bigint outside JavaScript safe integer range for ${field}`,
    );
  }
  return Number(parsed);
}

export function assertSafeCents(
  value: number,
  field = 'amountCents',
  allowZero = false,
) {
  if (
    !Number.isSafeInteger(value) ||
    (allowZero ? value < 0 : value <= 0) ||
    value > MAX_SAFE_CENTS
  ) {
    throw new BadRequestException({
      code: 'INVALID_MONEY',
      message: `${field} deve ser um inteiro seguro em centavos.`,
    });
  }
  return value;
}
