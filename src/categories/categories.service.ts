import { Injectable } from '@nestjs/common';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CategoriesRepository } from './categories.repository';

@Injectable()
export class CategoriesService {
  constructor(private readonly repository: CategoriesRepository) {}

  list(userId: string, activeOnly: boolean) {
    return this.repository.list(userId, activeOnly);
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
