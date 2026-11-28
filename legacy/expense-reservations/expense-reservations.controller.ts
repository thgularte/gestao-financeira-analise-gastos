import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { CreateExpenseReservationDto } from './dto/create-expense-reservation.dto';
import { UpdateExpenseReservationDto } from './dto/update-expense-reservation.dto';
import { ExpenseReservationsService } from './expense-reservations.service';

@Controller('expense-reservations')
export class ExpenseReservationsController {
  constructor(private readonly service: ExpenseReservationsService) {}

  @Post()
  create(
    @CurrentUserId() userId: string,
    @Body() dto: CreateExpenseReservationDto,
  ) {
    return this.service.create(userId, dto);
  }

  @Get()
  findAll(@CurrentUserId() userId: string) {
    return this.service.findAll(userId);
  }

  @Get(':id')
  findOne(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.findOne(userId, id);
  }

  @Patch(':id')
  update(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseReservationDto,
  ) {
    return this.service.update(userId, id, dto);
  }

  @Delete(':id')
  remove(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(userId, id);
  }
}
