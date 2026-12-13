import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class CreateIncomeDto {
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  @IsCivilDate()
  transactionDate!: string;

  @ApiProperty({ example: 'Salário' })
  @IsString()
  description!: string;

  @ApiProperty({
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 500000,
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  destinationAccountId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  incomeSourceId!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  workProject?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class CorrectIncomeDto extends CreateIncomeDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}
