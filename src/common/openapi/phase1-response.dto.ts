import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  id!: string;
  @ApiProperty({ format: 'email', example: 'pessoa@example.test' })
  email!: string;
}

export class ApiErrorBodyDto {
  @ApiProperty() code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  details!: Record<string, unknown>;
}

export class ApiErrorEnvelopeDto {
  @ApiProperty({ type: ApiErrorBodyDto }) error!: ApiErrorBodyDto;
}

export class SignUpResponseDto {
  @ApiProperty({ type: UserResponseDto }) user!: UserResponseDto;
}

export class TokenResponseDto {
  @ApiProperty({ type: UserResponseDto }) user!: UserResponseDto;
  @ApiProperty() accessToken!: string;
  @ApiProperty() refreshToken!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
}

export class ProfileResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '55555555-5555-4555-8555-555555555555',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Pessoa Exemplo' }) name!: string;
  @ApiProperty({ example: 'BRL' }) currencyCode!: string;
  @ApiProperty({ example: 'America/Sao_Paulo' }) timezone!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
}

export class AccountResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '11111111-1111-4111-8111-111111111111',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Conta principal' }) name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Banco Exemplo',
  })
  institutionName!: string | null;
  @ApiProperty({
    enum: ['CHECKING', 'DIGITAL', 'CASH', 'INVESTMENT'],
    example: 'CHECKING',
  })
  accountType!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 0,
    example: 125000,
    description: 'Saldo inicial em centavos inteiros.',
  })
  initialBalanceCents!: number;
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  initialBalanceDate!: string;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  archivedAt!: string | null;
}

export class BalanceTransactionResponseDto {
  @ApiProperty({
    example: 'EXPENSE',
    enum: [
      'INCOME',
      'EXPENSE',
      'TRANSFER',
      'CARD_PAYMENT',
      'INVESTMENT_TRANSFER',
      'LOAN_DISBURSEMENT',
      'LOAN_REPAYMENT',
      'DEBT_PAYMENT',
    ],
  })
  transactionType!: string;
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  transactionDate!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 0,
    example: 12500,
    description: 'Valor em centavos.',
  })
  amountCents!: number;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  sourceAccountId!: string | null;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  destinationAccountId!: string | null;
}

export class CategoryResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '33333333-3333-4333-8333-333333333333',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Alimentação' }) name!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Mercado e refeições',
  })
  description!: string | null;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  archivedAt!: string | null;
}

export class IncomeSourceResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '44444444-4444-4444-8444-444444444444',
  })
  id!: string;
  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
  })
  userId!: string;
  @ApiProperty({ example: 'Salário' }) name!: string;
  @ApiProperty({ example: true }) isActive!: boolean;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  createdAt!: string;
  @ApiProperty({ format: 'date-time', example: '2026-11-01T12:00:00.000Z' })
  updatedAt!: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  archivedAt!: string | null;
}
