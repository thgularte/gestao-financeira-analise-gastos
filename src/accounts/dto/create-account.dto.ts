import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { IsCivilDate } from '../../common/dates/civil-date';

export enum AccountType {
  CHECKING = 'CHECKING',
  DIGITAL = 'DIGITAL',
  CASH = 'CASH',
  INVESTMENT = 'INVESTMENT',
}

export class CreateAccountDto {
  @ApiProperty({ example: 'Conta principal', maxLength: 120 })
  @IsString()
  @Length(1, 120)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    example: 'Banco Exemplo',
    maxLength: 120,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  institutionName?: string | null;

  @ApiProperty({ enum: AccountType, example: AccountType.CHECKING })
  @IsEnum(AccountType)
  accountType!: AccountType;

  @ApiProperty({
    type: 'integer',
    format: 'int64',
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 125000,
  })
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  initialBalanceCents!: number;

  @ApiProperty({ type: 'string', format: 'date', example: '2026-11-01' })
  @IsCivilDate()
  initialBalanceDate!: string;
}
