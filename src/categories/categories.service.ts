import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateCategoryDto) {
    if (dto.parentId) await this.findOne(userId, dto.parentId);
    return this.prisma.category.create({
      data: { ...dto, userId },
    });
  }

  findAll(userId: string) {
    return this.prisma.category.findMany({
      where: { userId },
      include: { children: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const category = await this.prisma.category.findFirst({
      where: { id, userId },
    });
    if (!category) throw new NotFoundException('Categoria não encontrada');
    return category;
  }

  async update(userId: string, id: string, dto: UpdateCategoryDto) {
    await this.findOne(userId, id);
    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException(
          'Uma categoria não pode ser pai de si mesma',
        );
      }
      let parent = await this.findOne(userId, dto.parentId);
      while (parent.parentId) {
        if (parent.parentId === id) {
          throw new BadRequestException(
            'A hierarquia de categorias não pode conter ciclos',
          );
        }
        parent = await this.findOne(userId, parent.parentId);
      }
    }
    return this.prisma.category.update({
      where: { id },
      data: dto,
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    const references = await this.prisma.category.findUnique({
      where: { id },
      select: { _count: { select: { transactions: true, children: true } } },
    });
    const count = references?._count;
    return count && count.transactions + count.children > 0
      ? this.prisma.category.update({ where: { id }, data: { active: false } })
      : this.prisma.category.delete({ where: { id } });
  }
}
