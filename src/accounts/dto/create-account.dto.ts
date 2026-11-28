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
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  institutionName?: string | null;

  @IsEnum(AccountType)
  accountType!: AccountType;

  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  initialBalanceCents!: number;

  @IsCivilDate()
  initialBalanceDate!: string;
}
