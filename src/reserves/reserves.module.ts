import { Module } from '@nestjs/common';
import {
  ReservesController,
  ReserveMovementsController,
} from './reserves.controller';
import { ReservesRepository } from './reserves.repository';
import { ReservesService } from './reserves.service';

@Module({
  controllers: [ReservesController, ReserveMovementsController],
  providers: [ReservesRepository, ReservesService],
})
export class ReservesModule {}
