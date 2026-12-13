import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class CreditPurchaseDto {
  @ApiProperty({ format: 'date' }) @IsCivilDate() purchaseDate!: string;
  @ApiProperty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  description!: string;
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  totalAmountCents!: number;
  @ApiProperty({ format: 'uuid' }) @IsUUID() categoryId!: string;
  @ApiProperty() @IsBoolean() isEssential!: boolean;
  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  installmentCount!: number;
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  firstStatementMonth!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class InProgressCreditPurchaseDto extends OmitType(CreditPurchaseDto, [
  'firstStatementMonth',
] as const) {
  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  paidInstallmentCount!: number;
  @ApiProperty({ format: 'date', example: '2026-12-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  firstPendingStatementMonth!: string;
}

export class CorrectCreditPurchaseStructureDto extends OmitType(
  CreditPurchaseDto,
  ['description', 'categoryId', 'isEssential', 'notes'] as const,
) {
  @ApiProperty({ format: 'uuid' }) @IsUUID() cardId!: string;
  @ApiProperty({ type: 'integer', minimum: 1 })
  @IsInt()
  @Min(1)
  trackingStartInstallment!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}

export class PurchaseDetailsDto {
  @ApiProperty()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  description!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;
  @ApiProperty({ format: 'uuid' }) @IsUUID() categoryId!: string;
  @ApiProperty() @IsBoolean() isEssential!: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}

export class CancelCreditPurchaseDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}
