import { Injectable } from '@nestjs/common';
import { ReservesRepository } from './reserves.repository';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  CreateReserveDto,
  ReserveMovementDto,
  UpdateReserveDto,
} from './dto/reserve.dto';

@Injectable()
export class ReservesService {
  constructor(private readonly repository: ReservesRepository) {}
  list(userId: string, active?: boolean) {
    return this.repository.list(userId, active);
  }
  listPage(userId: string, query: PaginationQueryDto, active?: boolean) {
    return this.repository.listPage(userId, query, active);
  }
  create(userId: string, dto: CreateReserveDto) {
    return this.repository.create(userId, dto);
  }
  update(userId: string, id: string, dto: UpdateReserveDto) {
    return this.repository.update(userId, id, dto);
  }
  archive(userId: string, id: string) {
    return this.repository.action(userId, 'archive_reserve', id);
  }
  reactivate(userId: string, id: string) {
    return this.repository.action(userId, 'reactivate_reserve', id);
  }
  delete(userId: string, id: string) {
    return this.repository.action(userId, 'delete_reserve_if_unused', id);
  }
  add(userId: string, id: string, dto: ReserveMovementDto) {
    return this.repository.movementAction(userId, 'add_reserve_funds', id, dto);
  }
  release(userId: string, id: string, dto: ReserveMovementDto) {
    return this.repository.movementAction(
      userId,
      'release_reserve_funds',
      id,
      dto,
    );
  }
  movements(userId: string, id: string) {
    return this.repository.listMovements(userId, id);
  }
  movementsPage(userId: string, id: string, query: PaginationQueryDto) {
    return this.repository.listMovementsPage(userId, id, query);
  }
  correct(
    userId: string,
    id: string,
    dto: ReserveMovementDto & { reason?: string },
  ) {
    return this.repository.correctMovement(userId, id, dto);
  }
  cancel(userId: string, id: string, reason?: string | null) {
    return this.repository.cancelMovement(userId, id, reason);
  }
}
