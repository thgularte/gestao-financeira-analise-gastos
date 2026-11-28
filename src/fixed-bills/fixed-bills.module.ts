import { Module } from '@nestjs/common';
import {
  FixedBillsController,
  FixedBillOccurrencesController,
} from './fixed-bills.controller';
import { FixedBillsRepository } from './fixed-bills.repository';
import { FixedBillsService } from './fixed-bills.service';

@Module({
  controllers: [FixedBillsController, FixedBillOccurrencesController],
  providers: [FixedBillsRepository, FixedBillsService],
})
export class FixedBillsModule {}
