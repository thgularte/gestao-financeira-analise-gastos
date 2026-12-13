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

@ValidatorConstraint({ name: 'isOnOrAfterStart', async: false })
class IsOnOrAfterStartConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    if (value === null || value === undefined) return true;
    const start = (args.object as CreateBudgetDto).startsOn;
    return (
      typeof value === 'string' && typeof start === 'string' && value >= start
    );
  }

  defaultMessage() {
    return 'endsOn não pode anteceder startsOn.';
  }
}

export class CreateBudgetDto {
  @ApiProperty({ example: 'Mercado' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '33333333-3333-4333-8333-333333333333',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    example: 20000,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  monthlyAmountCents!: number;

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
  @Validate(IsOnOrAfterStartConstraint)
  endsOn?: string | null;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;
}

export class FinancialMonthQueryDto {
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}

export class FinancialMonthBodyDto {
  @ApiProperty({ format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}
