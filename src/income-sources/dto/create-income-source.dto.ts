import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import {
  IncomeFrequency,
  IncomeSourceType,
} from '../../common/enums/financial.enums';

export class CreateIncomeSourceDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsEnum(IncomeSourceType)
  type: IncomeSourceType;

  @IsOptional()
  @IsInt()
  @IsPositive()
  expectedAmount?: number;

  @IsBoolean()
  recurring: boolean;

  @IsOptional()
  @IsEnum(IncomeFrequency)
  frequency?: IncomeFrequency;

  @IsOptional()
  @IsISO8601({ strict: true })
  startDate?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
