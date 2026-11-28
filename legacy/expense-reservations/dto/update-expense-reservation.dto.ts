import { PartialType } from '@nestjs/mapped-types';
import { IsEnum, IsOptional } from 'class-validator';
import { ExpenseReservationStatus } from '../../common/enums/financial.enums';
import { CreateExpenseReservationDto } from './create-expense-reservation.dto';

export class UpdateExpenseReservationDto extends PartialType(
  CreateExpenseReservationDto,
) {
  @IsOptional()
  @IsEnum(ExpenseReservationStatus)
  status?: ExpenseReservationStatus;
}
