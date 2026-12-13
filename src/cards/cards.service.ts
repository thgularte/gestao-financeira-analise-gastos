import { BadRequestException, Injectable } from '@nestjs/common';
import { assertSafeCents } from '../common/money/money';
import { CardsRepository } from './cards.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateCardDto, UpdateCardMetadataDto } from './dto/card.dto';
import {
  CancelCreditPurchaseDto,
  CorrectCreditPurchaseStructureDto,
  CreditPurchaseDto,
  InProgressCreditPurchaseDto,
  PurchaseDetailsDto,
} from './dto/credit-purchase.dto';

@Injectable()
export class CardsService {
  constructor(private readonly repository: CardsRepository) {}
  list(userId: string, active?: boolean) {
    return this.repository.list(userId, active);
  }
  listPage(userId: string, query: PaginationQueryDto, active?: boolean) {
    return this.repository.listPage(userId, query, active);
  }
  create(userId: string, d: CreateCardDto) {
    if (d.creditLimitCents !== null && d.creditLimitCents !== undefined)
      assertSafeCents(d.creditLimitCents, 'creditLimitCents');
    return this.repository.create(userId, d);
  }
  update(userId: string, id: string, d: UpdateCardMetadataDto) {
    return this.repository.update(userId, id, d);
  }
  archive(userId: string, id: string) {
    return this.repository.setActive(userId, id, false);
  }
  reactivate(userId: string, id: string) {
    return this.repository.setActive(userId, id, true);
  }
  createPurchase(userId: string, cardId: string, d: CreditPurchaseDto) {
    this.validateSchedule(d.totalAmountCents, d.installmentCount);
    return this.repository.createPurchase(userId, cardId, d);
  }
  createInProgress(
    userId: string,
    cardId: string,
    d: InProgressCreditPurchaseDto,
  ) {
    this.validateSchedule(d.totalAmountCents, d.installmentCount);
    if (d.paidInstallmentCount >= d.installmentCount)
      throw new BadRequestException(
        'Todas as parcelas já foram pagas; não há parcelas pendentes para acompanhar.',
      );
    return this.repository.createInProgress(userId, cardId, d);
  }
  correctStructure(
    userId: string,
    id: string,
    d: CorrectCreditPurchaseStructureDto,
  ) {
    this.validateSchedule(d.totalAmountCents, d.installmentCount);
    return this.repository.correctStructure(userId, id, d);
  }
  cancelPurchase(userId: string, id: string, d: CancelCreditPurchaseDto) {
    return this.repository.cancelPurchase(userId, id, d);
  }
  updatePurchaseDetails(userId: string, id: string, d: PurchaseDetailsDto) {
    return this.repository.updatePurchaseDetails(userId, id, d);
  }
  listCancelled(userId: string) {
    return this.repository.listCancelled(userId);
  }
  listCancelledPage(userId: string, query: PaginationQueryDto) {
    return this.repository.listCancelledPage(userId, query);
  }
  listInstallments(userId: string, month: string) {
    return this.repository.listInstallments(userId, month);
  }
  listStatements(userId: string, today: string) {
    return this.repository.listStatements(userId, today);
  }
  listStatementsPage(userId: string, today: string, query: PaginationQueryDto) {
    return this.repository.listStatements(userId, today, query);
  }
  payStatement(
    userId: string,
    id: string,
    sourceAccountId: string,
    amountCents: number,
    paymentDate: string,
  ) {
    assertSafeCents(amountCents);
    return this.repository.payStatement(
      userId,
      id,
      sourceAccountId,
      amountCents,
      paymentDate,
    );
  }
  private validateSchedule(total: number, count: number) {
    assertSafeCents(total, 'totalAmountCents');
    if (!Number.isSafeInteger(count) || count < 1 || count > total)
      throw new BadRequestException(
        'A quantidade de parcelas deve ser positiva e não pode exceder o valor em centavos.',
      );
  }
}
