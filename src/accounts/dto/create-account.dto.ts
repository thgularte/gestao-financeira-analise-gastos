import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { AccountType } from '../../common/enums/financial.enums';

export class CreateAccountDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  institution?: string;

  @IsEnum(AccountType)
  type: AccountType;

  @IsOptional()
  @IsInt()
  initialBalance?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  initialBalanceDate?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
