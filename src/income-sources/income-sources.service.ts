import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateIncomeSourceDto } from './dto/create-income-source.dto';
import { UpdateIncomeSourceDto } from './dto/update-income-source.dto';

@Injectable()
export class IncomeSourcesService {
  constructor(private readonly prisma: PrismaService) {}

  private validateDates(startDate?: string, endDate?: string) {
    if (startDate && endDate && new Date(endDate) < new Date(startDate)) {
      throw new BadRequestException(
        'endDate não pode ser anterior a startDate',
      );
    }
  }

  create(userId: string, dto: CreateIncomeSourceDto) {
    this.validateDates(dto.startDate, dto.endDate);
    if (dto.frequency && !dto.recurring) {
      throw new BadRequestException(
        'frequency só é permitida para uma fonte recorrente',
      );
    }
    return this.prisma.incomeSource.create({
      data: {
        ...dto,
        userId,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      },
    });
  }

  findAll(userId: string) {
    return this.prisma.incomeSource.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const source = await this.prisma.incomeSource.findFirst({
      where: { id, userId },
    });
    if (!source) throw new NotFoundException('Fonte de renda não encontrada');
    return source;
  }

  async update(userId: string, id: string, dto: UpdateIncomeSourceDto) {
    const current = await this.findOne(userId, id);
    const startDate = dto.startDate ?? current.startDate?.toISOString();
    const endDate = dto.endDate ?? current.endDate?.toISOString();
    this.validateDates(startDate, endDate);
    const recurring = dto.recurring ?? current.recurring;
    const frequency = dto.frequency ?? current.frequency;
    if (frequency && !recurring) {
      throw new BadRequestException(
        'frequency só é permitida para uma fonte recorrente',
      );
    }
    return this.prisma.incomeSource.update({
      where: { id },
      data: {
        ...dto,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    const transactionCount = await this.prisma.transaction.count({
      where: { userId, incomeSourceId: id },
    });
    return transactionCount > 0
      ? this.prisma.incomeSource.update({
          where: { id },
          data: { active: false },
        })
      : this.prisma.incomeSource.delete({ where: { id } });
  }
}
