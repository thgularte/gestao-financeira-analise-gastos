import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ExpenseReservationsController } from './expense-reservations.controller';
import { ExpenseReservationsService } from './expense-reservations.service';

@Module({
  imports: [PrismaModule],
  controllers: [ExpenseReservationsController],
  providers: [ExpenseReservationsService],
  exports: [ExpenseReservationsService],
})
export class ExpenseReservationsModule {}
