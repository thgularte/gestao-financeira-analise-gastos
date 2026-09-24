import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  create(userId: string, dto: CreateAccountDto) {
    return this.prisma.account.create({
      data: {
        userId,
        name: dto.name,
        institution: dto.institution,
        type: dto.type,
        initialBalance: dto.initialBalance,
        initialBalanceDate: dto.initialBalanceDate
          ? new Date(dto.initialBalanceDate)
          : undefined,
        active: dto.active,
      },
    });
  }

  findAll(userId: string) {
    return this.prisma.account.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
    });
    if (!account) throw new NotFoundException('Conta não encontrada');
    return account;
  }

  async update(userId: string, id: string, dto: UpdateAccountDto) {
    await this.findOne(userId, id);
    return this.prisma.account.update({
      where: { id },
      data: {
        ...dto,
        initialBalanceDate: dto.initialBalanceDate
          ? new Date(dto.initialBalanceDate)
          : undefined,
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    const references = await this.prisma.account.findUnique({
      where: { id },
      select: {
        _count: {
          select: {
            originTransactions: true,
            destinationTransactions: true,
            defaultForCards: true,
          },
        },
      },
    });
    const count = references?._count;
    if (
      count &&
      count.originTransactions +
        count.destinationTransactions +
        count.defaultForCards >
        0
    ) {
      return this.prisma.account.update({
        where: { id },
        data: { active: false },
      });
    }
    return this.prisma.account.delete({ where: { id } });
  }
}
