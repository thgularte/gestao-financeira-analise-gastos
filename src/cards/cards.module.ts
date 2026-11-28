import { Module } from '@nestjs/common';
import { CardsController, CardStatementsController } from './cards.controller';
import { CardsRepository } from './cards.repository';
import { CardsService } from './cards.service';

@Module({
  controllers: [CardsController, CardStatementsController],
  providers: [CardsService, CardsRepository],
})
export class CardsModule {}
