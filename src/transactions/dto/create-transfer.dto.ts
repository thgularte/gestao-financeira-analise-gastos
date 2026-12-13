import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export class CreateTransferDto {
  @ApiProperty({ format: 'date', example: '2026-11-21' })
  @IsCivilDate()
  transactionDate!: string;

  @ApiProperty({ example: 'Transferência' })
  @IsString()
  description!: string;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 10000,
    description: 'Valor da transferência em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceAccountId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  destinationAccountId!: string;
}

export class CorrectTransferDto extends CreateTransferDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  reason?: string | null;
}
