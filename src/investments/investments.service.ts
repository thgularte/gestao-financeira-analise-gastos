import { BadRequestException, Injectable } from '@nestjs/common';
import { InvestmentsRepository } from './investments.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  CreateInvestmentMovementDto,
  CreateValuationDto,
  CorrectInvestmentMovementDto,
  InvestmentCreateDto,
  InvestmentMetadataDto,
  UpdateValuationDto,
} from './dto/investment.dto';

@Injectable()
export class InvestmentsService {
  constructor(private readonly repository: InvestmentsRepository) {}
  listActive(uid: string, active?: string) {
    if (active !== undefined && active !== 'true') {
      throw new BadRequestException(
        'Somente investimentos ativos podem ser listados.',
      );
    }
    return this.repository.listActive(uid);
  }
  listPage(uid: string, query: PaginationQueryDto) {
    return this.repository.listPage(uid, query);
  }
  create(uid: string, dto: InvestmentCreateDto) {
    return this.repository.create(uid, dto);
  }
  update(uid: string, id: string, dto: InvestmentMetadataDto) {
    return this.repository.update(uid, id, dto);
  }
  delete(uid: string, id: string) {
    return this.repository.deleteIfUnused(uid, id);
  }
  valuations(uid: string, id: string) {
    return this.repository.listValuations(uid, id);
  }
  valuationsPage(uid: string, id: string, query: PaginationQueryDto) {
    return this.repository.listValuationsPage(uid, id, query);
  }
  activeValuations(uid: string) {
    return this.repository.listActiveValuations(uid);
  }
  activeValuationsPage(uid: string, query: PaginationQueryDto) {
    return this.repository.listActiveValuationsPage(uid, query);
  }
  activeMovements(uid: string) {
    return this.repository.listActiveMovements(uid);
  }
  activeMovementsPage(uid: string, query: PaginationQueryDto) {
    return this.repository.listActiveMovementsPage(uid, query);
  }
  createValuation(uid: string, id: string, dto: CreateValuationDto) {
    return this.repository.createValuation(uid, id, dto);
  }
  updateValuation(uid: string, id: string, dto: UpdateValuationDto) {
    return this.repository.updateValuation(uid, id, dto);
  }
  deleteValuation(uid: string, id: string, reason?: string) {
    return this.repository.deleteValuation(uid, id, reason);
  }
  createMovement(uid: string, dto: CreateInvestmentMovementDto) {
    return this.repository.createMovement(uid, dto);
  }
  correctMovement(uid: string, id: string, dto: CorrectInvestmentMovementDto) {
    return this.repository.correctMovement(uid, id, dto);
  }
  cancelMovement(uid: string, id: string, reason?: string) {
    return this.repository.cancelMovement(uid, id, reason);
  }
}
