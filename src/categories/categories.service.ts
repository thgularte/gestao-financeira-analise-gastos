import { Injectable } from '@nestjs/common';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CategoriesRepository } from './categories.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly repository: CategoriesRepository) {}

  list(userId: string, activeOnly: boolean) {
    return this.repository.list(userId, activeOnly);
  }
  listPage(userId: string, query: PaginationQueryDto, activeOnly: boolean) {
    return this.repository.listPage(userId, query, activeOnly);
  }
  create(userId: string, dto: CreateCategoryDto) {
    return this.repository.create(userId, dto);
  }
  update(userId: string, id: string, dto: UpdateCategoryDto) {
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
