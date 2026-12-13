import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  Validate,
} from 'class-validator';
import {
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

@ValidatorConstraint({ name: 'recurringIncomeEndAfterStart', async: false })
class EndAfterStart implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    if (value == null) return true;
    const start = (args.object as CreateRecurringIncomeDto).startsOn;
    return (
      typeof value === 'string' && typeof start === 'string' && value >= start
    );
  }
  defaultMessage() {
    return 'endsOn não pode anteceder startsOn.';
  }
}

export class CreateRecurringIncomeDto {
  @ApiProperty({ example: 'Salário' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 500000,
    description: 'Valor recorrente em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;

  @ApiProperty({
    format: 'uuid',
    example: '44444444-4444-4444-8444-444444444444',
  })
  @IsUUID()
  incomeSourceId!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  @IsOptional()
  @IsString()
  sourceName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: null })
  @IsOptional()
  @IsString()
  workName?: string | null;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 31,
    nullable: true,
    example: 5,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  expectedDay!: number | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '11111111-1111-4111-8111-111111111111',
  })
  @IsOptional()
  @IsUUID()
  destinationAccountId?: string | null;

  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  startsOn!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    example: null,
  })
  @IsOptional()
  @IsCivilDate()
  @Validate(EndAfterStart)
  endsOn?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class RecurringIncomeActionDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Correção solicitada.',
  })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

export class RecurringMonthDto {
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}

export class ConfirmReceiptDto {
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 500000,
    description: 'Valor recebido em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;

  @ApiProperty({ format: 'date', example: '2026-11-05' })
  @IsCivilDate()
  receivedDate!: string;

  @ApiProperty({
    format: 'uuid',
    example: '11111111-1111-4111-8111-111111111111',
  })
  @IsUUID()
  destinationAccountId!: string;
}
