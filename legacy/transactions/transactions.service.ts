import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { PrismaService } from '../prisma/prisma.service';
import {
  CategoryType,
  ExpenseClassification,
  PaymentMethod,
  TransactionStatus,
  TransactionType,
  ExpenseReservationStatus,
} from '../common/enums/financial.enums';

@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService) {}

  private async validateOwnedRelations(
    userId: string,
    dto: CreateTransactionDto,
    existingExpenseReservationId?: string,
  ) {
    if (dto.categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: dto.categoryId, userId },
      });
      if (!category) throw new NotFoundException('Categoria não encontrada');
      if (!category.active)
        throw new BadRequestException('A categoria está inativa');
      if (
        dto.type === TransactionType.INCOME &&
        (category.type as CategoryType) === CategoryType.EXPENSE
      ) {
        throw new BadRequestException(
          'Categoria de despesa não pode ser usada em receita',
        );
      }
      if (
        dto.type === TransactionType.EXPENSE &&
        (category.type as CategoryType) === CategoryType.INCOME
      ) {
        throw new BadRequestException(
          'Categoria de receita não pode ser usada em despesa',
        );
      }
    }

    await Promise.all([
      this.validateAccount(userId, dto.originAccountId, 'Conta de origem'),
      this.validateAccount(
        userId,
        dto.destinationAccountId,
        'Conta de destino',
      ),
      this.validateCard(userId, dto.cardId),
      this.validateIncomeSource(userId, dto.incomeSourceId),
      this.validateExpenseReservation(
        userId,
        dto,
        existingExpenseReservationId,
      ),
    ]);
  }

  private async validateExpenseReservation(
    userId: string,
    dto: CreateTransactionDto,
    existingExpenseReservationId?: string,
  ) {
    if (!dto.expenseReservationId) return;
    const reservation = await this.prisma.expenseReservation.findFirst({
      where: { id: dto.expenseReservationId, userId },
    });
    if (!reservation) throw new NotFoundException('Reserva não encontrada');
    if (
      (reservation.status as ExpenseReservationStatus) !==
        ExpenseReservationStatus.OPEN &&
      reservation.id !== existingExpenseReservationId
    ) {
      throw new BadRequestException(
        'Somente reservas abertas aceitam pagamentos',
      );
    }
    if (dto.type !== TransactionType.EXPENSE) {
      throw new BadRequestException(
        'Somente despesas podem ser vinculadas a uma reserva',
      );
    }
    if (dto.paymentMethod === PaymentMethod.CREDIT) {
      throw new BadRequestException(
        'Pagamento no crédito não pode usar reserva de uma conta',
      );
    }
    if (dto.originAccountId !== reservation.accountId) {
      throw new BadRequestException(
        'A conta de origem deve ser a mesma conta da reserva',
      );
    }
  }

  private async validateAccount(
    userId: string,
    id: string | undefined,
    label: string,
  ) {
    if (!id) return;
    const account = await this.prisma.account.findFirst({
      where: { id, userId },
    });
    if (!account) throw new NotFoundException(`${label} não encontrada`);
    if (!account.active) throw new BadRequestException(`${label} está inativa`);
  }

  private async validateCard(userId: string, id?: string) {
    if (!id) return;
    const card = await this.prisma.card.findFirst({ where: { id, userId } });
    if (!card) throw new NotFoundException('Cartão não encontrado');
    if (!card.active) throw new BadRequestException('O cartão está inativo');
  }

  private async validateIncomeSource(userId: string, id?: string) {
    if (!id) return;
    const source = await this.prisma.incomeSource.findFirst({
      where: { id, userId },
    });
    if (!source) throw new NotFoundException('Fonte de renda não encontrada');
    if (!source.active)
      throw new BadRequestException('A fonte de renda está inativa');
  }

  private validateInvariants(dto: CreateTransactionDto) {
    if (dto.type === TransactionType.INCOME) {
      if (!dto.destinationAccountId) {
        throw new BadRequestException('Receita exige destinationAccountId');
      }
      if (dto.classification) {
        throw new BadRequestException(
          'Receita não aceita classificação de despesa',
        );
      }
      if (dto.cardId || dto.paymentMethod === PaymentMethod.CREDIT) {
        throw new BadRequestException(
          'Receita não pode utilizar cartão de crédito',
        );
      }
    }

    if (dto.type === TransactionType.EXPENSE) {
      if (!dto.paymentMethod) {
        throw new BadRequestException('Despesa exige paymentMethod');
      }
      if (dto.incomeSourceId) {
        throw new BadRequestException('Despesa não aceita incomeSourceId');
      }
      if (
        dto.expenseReservationId &&
        dto.paymentMethod === PaymentMethod.CREDIT
      ) {
        throw new BadRequestException(
          'Pagamento no crédito não pode usar reserva de uma conta',
        );
      }
      if (dto.paymentMethod === PaymentMethod.CREDIT && !dto.cardId) {
        throw new BadRequestException('Pagamento CREDIT exige cardId');
      }
      if (dto.paymentMethod !== PaymentMethod.CREDIT && !dto.originAccountId) {
        throw new BadRequestException(
          'Despesa sem crédito exige originAccountId',
        );
      }
    }

    if (dto.type === TransactionType.TRANSFER) {
      if (!dto.originAccountId || !dto.destinationAccountId) {
        throw new BadRequestException(
          'Transferência exige originAccountId e destinationAccountId',
        );
      }
      if (dto.originAccountId === dto.destinationAccountId) {
        throw new BadRequestException(
          'Contas de origem e destino devem ser diferentes',
        );
      }
      if (
        dto.categoryId ||
        dto.classification ||
        dto.incomeSourceId ||
        dto.cardId ||
        dto.expenseReservationId
      ) {
        throw new BadRequestException(
          'Transferência não aceita categoria, classificação, fonte de renda ou cartão',
        );
      }
      if (dto.paymentMethod === PaymentMethod.CREDIT) {
        throw new BadRequestException('Transferência não pode utilizar CREDIT');
      }
    }

    if (dto.cardId && dto.paymentMethod !== PaymentMethod.CREDIT) {
      throw new BadRequestException(
        'cardId só pode ser usado com pagamento CREDIT',
      );
    }
    if (dto.incomeSourceId && dto.type !== TransactionType.INCOME) {
      throw new BadRequestException(
        'incomeSourceId só pode ser usado em receitas',
      );
    }
    if (dto.categoryId && dto.type === TransactionType.TRANSFER) {
      throw new BadRequestException('Transferência não aceita categoria');
    }
  }

  async create(userId: string, dto: CreateTransactionDto) {
    this.validateInvariants(dto);
    await this.validateOwnedRelations(userId, dto);
    return this.prisma.transaction.create({
      data: {
        ...dto,
        userId,
        occurredAt: new Date(dto.occurredAt),
        competenceDate: new Date(dto.competenceDate),
        status: dto.status ?? TransactionStatus.CONFIRMED,
      },
    });
  }

  findAll(userId: string) {
    return this.prisma.transaction.findMany({
      where: { userId },
      orderBy: { occurredAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });
    if (!transaction) throw new NotFoundException('Transação não encontrada');
    return transaction;
  }

  async update(userId: string, id: string, dto: UpdateTransactionDto) {
    const current = await this.findOne(userId, id);
    const candidate: CreateTransactionDto = {
      description: dto.description ?? current.description,
      amount: dto.amount ?? current.amount,
      type: (dto.type ?? current.type) as TransactionType,
      occurredAt: dto.occurredAt ?? current.occurredAt.toISOString(),
      competenceDate:
        dto.competenceDate ?? current.competenceDate.toISOString(),
      categoryId: dto.categoryId ?? current.categoryId ?? undefined,
      classification: (dto.classification ??
        current.classification ??
        undefined) as ExpenseClassification | undefined,
      incomeSourceId: dto.incomeSourceId ?? current.incomeSourceId ?? undefined,
      originAccountId:
        dto.originAccountId ?? current.originAccountId ?? undefined,
      destinationAccountId:
        dto.destinationAccountId ?? current.destinationAccountId ?? undefined,
      cardId: dto.cardId ?? current.cardId ?? undefined,
      paymentMethod: (dto.paymentMethod ??
        current.paymentMethod ??
        undefined) as PaymentMethod | undefined,
      status: (dto.status ?? current.status) as TransactionStatus,
      notes: dto.notes ?? current.notes ?? undefined,
      expenseReservationId:
        dto.expenseReservationId ?? current.expenseReservationId ?? undefined,
    };
    this.validateInvariants(candidate);
    await this.validateOwnedRelations(
      userId,
      candidate,
      current.expenseReservationId ?? undefined,
    );
    return this.prisma.transaction.update({
      where: { id },
      data: {
        ...dto,
        occurredAt: dto.occurredAt ? new Date(dto.occurredAt) : undefined,
        competenceDate: dto.competenceDate
          ? new Date(dto.competenceDate)
          : undefined,
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    return this.prisma.transaction.delete({ where: { id } });
  }
}
