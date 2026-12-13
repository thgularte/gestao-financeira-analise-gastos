import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class InvestmentCreateDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() accountId!: string;
  @ApiProperty() @IsString() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;
}
export class InvestmentMetadataDto {
  @ApiProperty() @IsString() name!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;
}
export class CreateValuationDto {
  @ApiProperty({ format: 'date' }) @IsCivilDate() valuationDate!: string;
  @ApiProperty({ type: 'integer', format: 'int64' })
  @Type(() => Number)
  @IsInt()
  @Min(-Number.MAX_SAFE_INTEGER)
  @Max(Number.MAX_SAFE_INTEGER)
  observedBalanceCents!: number;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;
}
export class UpdateValuationDto extends CreateValuationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}
export class CreateInvestmentMovementDto {
  @ApiProperty({ format: 'date' }) @IsCivilDate() transactionDate!: string;
  @ApiProperty() @IsString() description!: string;
  @ApiProperty({ type: 'integer', format: 'int64' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;
  @ApiProperty({ format: 'uuid' }) @IsUUID() sourceAccountId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() destinationAccountId!: string;
}
export class CorrectInvestmentMovementDto extends CreateInvestmentMovementDto {
  @ApiPropertyOptional() @IsOptional() @IsString() reason?: string;
}
export class InvestmentActionDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

export class InvestmentListQueryDto {
  @IsOptional()
  @IsIn(['true'])
  active?: string;
}
