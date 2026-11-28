import { Injectable } from '@nestjs/common';
import { CreateIncomeSourceDto } from './dto/create-income-source.dto';
import { UpdateIncomeSourceDto } from './dto/update-income-source.dto';
import { IncomeSourcesRepository } from './income-sources.repository';

@Injectable()
export class IncomeSourcesService {
  constructor(private readonly repository: IncomeSourcesRepository) {}
  list(userId: string, activeOnly: boolean) {
    return this.repository.list(userId, activeOnly);
  }
  create(userId: string, dto: CreateIncomeSourceDto) {
    return this.repository.create(userId, dto);
  }
  update(userId: string, id: string, dto: UpdateIncomeSourceDto) {
    return this.repository.update(userId, id, dto);
  }
  archive(userId: string, id: string) {
    return this.repository.setActive(userId, id, false);
  }
  reactivate(userId: string, id: string) {
    return this.repository.setActive(userId, id, true);
  }
  deleteIfUnused(userId: string, id: string) {
    return this.repository.deleteIfUnused(userId, id);
  }
}
