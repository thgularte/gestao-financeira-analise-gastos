import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';
import { ExpensePaymentMethod } from './transaction.enums';

export class ReserveUseDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  reserveId!: string;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 5000,
    description: 'Valor usado da reserva em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  reserveUseCents!: number;
}

export class CreateExpenseDto {
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  @IsCivilDate()
  transactionDate!: string;

  @ApiProperty({ example: 'Mercado' })
  @IsString()
  description!: string;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 12345,
    description: 'Valor da despesa em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiProperty()
  @IsBoolean()
  isEssential!: boolean;

  @ApiProperty({ enum: ExpensePaymentMethod })
  @IsEnum(ExpensePaymentMethod)
  paymentMethod!: ExpensePaymentMethod;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceAccountId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  budgetPeriodId?: string | null;

  @ApiPropertyOptional({ type: ReserveUseDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => ReserveUseDto)
  reserveUse?: ReserveUseDto | null;
}

export class CorrectExpenseDto extends CreateExpenseDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}
