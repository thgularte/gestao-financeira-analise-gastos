import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CategoryType,
  ExpenseReservationStatus,
  TransactionStatus,
  TransactionType,
} from '../common/enums/financial.enums';
import { CreateExpenseReservationDto } from './dto/create-expense-reservation.dto';
import { UpdateExpenseReservationDto } from './dto/update-expense-reservation.dto';

type ReservationWithTransactions = Prisma.ExpenseReservationGetPayload<{
  include: {
    transactions: { select: { amount: true; status: true; type: true } };
  };
}>;

@Injectable()
export class ExpenseReservationsService {
  constructor(private readonly prisma: PrismaService) {}

  private decorate(reservation: ReservationWithTransactions) {
    const paidAmount = reservation.transactions
      .filter(
        (transaction) =>
          (transaction.type as TransactionType) === TransactionType.EXPENSE &&
          (transaction.status as TransactionStatus) ===
            TransactionStatus.CONFIRMED,
      )
      .reduce((total, transaction) => total + transaction.amount, 0);
    const remainingAmount = Math.max(
      reservation.reservedAmount - paidAmount,
      0,
    );
    const status = reservation.status as ExpenseReservationStatus;
    const { transactions, ...data } = reservation;
    return {
      ...data,
      paidAmount,
      remainingAmount,
      reservedBalance:
        status === ExpenseReservationStatus.OPEN ? remainingAmount : 0,
      releasedAmount:
        status === ExpenseReservationStatus.SETTLED ? remainingAmount : 0,
      overpaidAmount: Math.max(paidAmount - reservation.reservedAmount, 0),
      paymentCount: transactions.length,
    };
  }

  private async validateRelations(
    userId: string,
    accountId: string,
    categoryId?: string,
    requireActive = true,
  ) {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, userId },
    });
    if (!account) throw new NotFoundException('Conta não encontrada');
    if (requireActive && !account.active)
      throw new BadRequestException('A conta está inativa');

    if (categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: categoryId, userId },
      });
      if (!category) throw new NotFoundException('Categoria não encontrada');
      if (requireActive && !category.active)
        throw new BadRequestException('A categoria está inativa');
      if ((category.type as CategoryType) === CategoryType.INCOME) {
        throw new BadRequestException(
          'Reserva exige uma categoria de despesa ou de ambos os tipos',
        );
      }
    }
  }

  async create(userId: string, dto: CreateExpenseReservationDto) {
    await this.validateRelations(userId, dto.accountId, dto.categoryId);
    const reservation = await this.prisma.expenseReservation.create({
      data: {
        ...dto,
        userId,
        dueDate: new Date(dto.dueDate),
      },
      include: {
        transactions: {
          select: { amount: true, status: true, type: true },
        },
      },
    });
    return this.decorate(reservation);
  }

  async findAll(userId: string) {
    const reservations = await this.prisma.expenseReservation.findMany({
      where: { userId },
      include: {
        transactions: {
          select: { amount: true, status: true, type: true },
        },
      },
      orderBy: { dueDate: 'asc' },
    });
    return reservations.map((reservation) => this.decorate(reservation));
  }

  async findOneRecord(userId: string, id: string) {
    const reservation = await this.prisma.expenseReservation.findFirst({
      where: { id, userId },
      include: {
        transactions: {
          select: { amount: true, status: true, type: true },
        },
      },
    });
    if (!reservation) throw new NotFoundException('Reserva não encontrada');
    return reservation;
  }

  async findOne(userId: string, id: string) {
    return this.decorate(await this.findOneRecord(userId, id));
  }

  async update(userId: string, id: string, dto: UpdateExpenseReservationDto) {
    const current = await this.findOneRecord(userId, id);
    const accountId = dto.accountId ?? current.accountId;
    const categoryId = dto.categoryId ?? current.categoryId ?? undefined;
    const relationsChanged =
      (dto.accountId !== undefined && dto.accountId !== current.accountId) ||
      (dto.categoryId !== undefined && dto.categoryId !== current.categoryId);
    await this.validateRelations(
      userId,
      accountId,
      categoryId,
      relationsChanged,
    );

    if (
      current.transactions.length > 0 &&
      dto.accountId &&
      dto.accountId !== current.accountId
    ) {
      throw new BadRequestException(
        'A conta da reserva não pode ser alterada depois de registrar pagamentos',
      );
    }

    const nextStatus = (dto.status ??
      current.status) as ExpenseReservationStatus;
    const reservation = await this.prisma.expenseReservation.update({
      where: { id },
      data: {
        ...dto,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        settledAt:
          nextStatus === ExpenseReservationStatus.SETTLED
            ? (current.settledAt ?? new Date())
            : null,
      },
      include: {
        transactions: {
          select: { amount: true, status: true, type: true },
        },
      },
    });
    return this.decorate(reservation);
  }

  async remove(userId: string, id: string) {
    const reservation = await this.findOneRecord(userId, id);
    if (reservation.transactions.length > 0) {
      throw new ConflictException(
        'Reserva com pagamentos deve ser encerrada ou cancelada, não excluída',
      );
    }
    return this.prisma.expenseReservation.delete({ where: { id } });
  }
}
