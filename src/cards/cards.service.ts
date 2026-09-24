import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCardDto } from './dto/create-card.dto';
import { UpdateCardDto } from './dto/update-card.dto';

@Injectable()
export class CardsService {
  constructor(private readonly prisma: PrismaService) {}

  private async validateDefaultAccount(userId: string, accountId?: string) {
    if (!accountId) return;
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, userId },
      select: { id: true },
    });
    if (!account) throw new NotFoundException('Conta padrão não encontrada');
  }

  async create(userId: string, dto: CreateCardDto) {
    await this.validateDefaultAccount(userId, dto.defaultPaymentAccountId);
    return this.prisma.card.create({
      data: { ...dto, userId },
    });
  }

  findAll(userId: string) {
    return this.prisma.card.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const card = await this.prisma.card.findFirst({ where: { id, userId } });
    if (!card) throw new NotFoundException('Cartão não encontrado');
    return card;
  }

  async update(userId: string, id: string, dto: UpdateCardDto) {
    await this.findOne(userId, id);
    await this.validateDefaultAccount(userId, dto.defaultPaymentAccountId);
    return this.prisma.card.update({
      where: { id },
      data: dto,
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    const transactionCount = await this.prisma.transaction.count({
      where: { userId, cardId: id },
    });
    return transactionCount > 0
      ? this.prisma.card.update({ where: { id }, data: { active: false } })
      : this.prisma.card.delete({ where: { id } });
  }
}
