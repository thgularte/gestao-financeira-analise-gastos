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

export class CreateLoanDto {
  @ApiProperty() @IsString() @IsNotEmpty() personName!: string;
  @ApiProperty() @IsString() @IsNotEmpty() description!: string;
  @ApiProperty({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  originalAmountCents!: number;
  @ApiProperty({ format: 'date' }) @IsCivilDate() loanDate!: string;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  @IsOptional()
  @IsCivilDate()
  expectedPaymentDate?: string | null;
  @ApiProperty({ format: 'uuid' }) @IsUUID() sourceAccountId!: string;
}

export class RecordLoanRepaymentDto {
  @ApiProperty({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;
  @ApiProperty({ format: 'date' }) @IsCivilDate() paymentDate!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() destinationAccountId!: string;
}

export class UndoLoanRepaymentDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

export class LoanRepaymentResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() amountCents!: number;
  @ApiProperty({ format: 'date' }) paymentDate!: string;
}

export class LoanResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() personName!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ format: 'date' }) loanDate!: string;
  @ApiProperty() originalAmountCents!: number;
  @ApiProperty({ type: String, format: 'date', nullable: true, example: null })
  expectedPaymentDate!: string | null;
  @ApiProperty({ enum: ['OPEN', 'PARTIALLY_PAID', 'PAID'] }) status!: string;
  @ApiProperty() disbursementTransactionId!: string;
  @ApiProperty({ type: [LoanRepaymentResponseDto] })
  loanRepayments!: LoanRepaymentResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
