import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class CreateDebtDto {
  @ApiProperty() @IsString() @IsNotEmpty() creditorName!: string;
  @ApiProperty() @IsString() @IsNotEmpty() description!: string;
  @ApiProperty({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  originalAmountCents!: number;
  @ApiProperty({ format: 'date' }) @IsCivilDate() debtDate!: string;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @IsCivilDate()
  expectedPaymentDate?: string | null;
}

export class RecordDebtPaymentDto {
  @ApiProperty({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;
  @ApiProperty({ format: 'date' }) @IsCivilDate() paymentDate!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() sourceAccountId!: string;
}

export class UndoDebtPaymentDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

export class DebtPaymentResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() amountCents!: number;
  @ApiProperty({ format: 'date' }) paymentDate!: string;
}

export class DebtResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() creditorName!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ format: 'date' }) debtDate!: string;
  @ApiProperty() originalAmountCents!: number;
  @ApiProperty({ type: String, format: 'date', nullable: true, example: null })
  expectedPaymentDate!: string | null;
  @ApiProperty({ enum: ['OPEN', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'] })
  status!: string;
  @ApiProperty({ type: [DebtPaymentResponseDto] })
  debtPayments!: DebtPaymentResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
