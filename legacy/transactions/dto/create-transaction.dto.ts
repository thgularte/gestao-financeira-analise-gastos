import {
  IsString,
  IsEnum,
  IsOptional,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsPositive,
  IsUUID,
} from 'class-validator';
import {
  ExpenseClassification,
  PaymentMethod,
  TransactionStatus,
  TransactionType,
} from '../../common/enums/financial.enums';

export class CreateTransactionDto {
  @IsString()
  @IsNotEmpty()
  description: string;

  @IsInt()
  @IsPositive()
  amount: number;

  @IsEnum(TransactionType)
  type: TransactionType;

  @IsISO8601({ strict: true })
  occurredAt: string;

  @IsISO8601({ strict: true })
  competenceDate: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsEnum(ExpenseClassification)
  classification?: ExpenseClassification;

  @IsOptional()
  @IsUUID()
  incomeSourceId?: string;

  @IsOptional()
  @IsUUID()
  originAccountId?: string;

  @IsOptional()
  @IsUUID()
  destinationAccountId?: string;

  @IsOptional()
  @IsUUID()
  cardId?: string;

  @IsOptional()
  @IsUUID()
  expenseReservationId?: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsEnum(TransactionStatus)
  status?: TransactionStatus;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  notes?: string;
}
