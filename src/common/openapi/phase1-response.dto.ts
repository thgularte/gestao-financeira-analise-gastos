import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'email' }) email!: string;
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
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ example: 'BRL' }) currencyCode!: string;
  @ApiProperty({ example: 'America/Sao_Paulo' }) timezone!: string;
}

export class AccountResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) institutionName!: string | null;
  @ApiProperty({ enum: ['CHECKING', 'DIGITAL', 'CASH', 'INVESTMENT'] })
  accountType!: string;
  @ApiProperty({ type: 'integer', format: 'int64', example: 12500 })
  initialBalanceCents!: number;
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  initialBalanceDate!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
}

export class BalanceTransactionResponseDto {
  @ApiProperty({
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
  @ApiProperty({ format: 'date' }) transactionDate!: string;
  @ApiProperty({ type: 'integer', format: 'int64' }) amountCents!: number;
  @ApiPropertyOptional({ format: 'uuid', nullable: true }) sourceAccountId!:
    | string
    | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  destinationAccountId!: string | null;
}

export class CategoryResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) description!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
}

export class IncomeSourceResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true }) archivedAt!:
    | string
    | null;
}
