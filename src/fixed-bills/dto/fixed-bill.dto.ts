import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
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
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

@ValidatorConstraint({ name: 'fixedBillEndAfterStart', async: false })
class FixedBillEndAfterStart implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    if (value == null) return true;
    const start = (args.object as CreateFixedBillDto).startsOn;
    return (
      typeof value === 'string' && typeof start === 'string' && value >= start
    );
  }
  defaultMessage() {
    return 'endsOn não pode anteceder startsOn.';
  }
}

export class CreateFixedBillDto {
  @ApiProperty({ example: 'Aluguel' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 125000,
    description: 'Valor estimado em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  estimatedAmountCents!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 31,
    nullable: true,
    example: 10,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  expectedDay!: number | null;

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
  @Validate(FixedBillEndAfterStart)
  endsOn?: string | null;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;
}

export class FixedBillUpdateDto extends OmitType(CreateFixedBillDto, [
  'isActive',
] as const) {
  @ApiPropertyOptional({
    description:
      'Compatibility field; configuration update does not change activation.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class MonthDto {
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}

export class FixedBillActionReasonDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Correção solicitada.',
  })
  @IsOptional()
  @IsString()
  reason?: string | null;
}

export class PayFixedBillDto {
  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 125000,
    description: 'Valor pago em centavos.',
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  amountCents!: number;

  @ApiProperty({ format: 'date', example: '2026-11-10' })
  @IsCivilDate()
  paymentDate!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  sourceAccountId!: string;

  @ApiProperty({ enum: ['PIX', 'DEBIT', 'BOLETO', 'CASH', 'OTHER'] })
  @IsString()
  @Matches(/^(PIX|DEBIT|BOLETO|CASH|OTHER)$/)
  paymentMethod!: 'PIX' | 'DEBIT' | 'BOLETO' | 'CASH' | 'OTHER';

  @ApiProperty({ example: true })
  @IsBoolean()
  isEssential!: boolean;
}
