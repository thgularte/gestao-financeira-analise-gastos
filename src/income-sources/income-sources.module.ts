import { Module } from '@nestjs/common';
import { IncomeSourcesController } from './income-sources.controller';
import { IncomeSourcesRepository } from './income-sources.repository';
import { IncomeSourcesService } from './income-sources.service';

@Module({
  controllers: [IncomeSourcesController],
  providers: [IncomeSourcesService, IncomeSourcesRepository],
})
export class IncomeSourcesModule {}
