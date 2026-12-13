import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import {
  CreateReserveDto,
  ReserveMovementDto,
  UpdateReserveDto,
} from './dto/reserve.dto';
import {
  mapReserveMovement,
  mapReserveRow,
  ReserveMovementRow,
  ReserveRow,
} from './mappers/reserve.mapper';

const reserveColumns =
  'id,user_id,name,description,target_amount_cents,is_active,created_at,updated_at,archived_at';
const movementColumns =
  'id,reserve_id,movement_type,amount_cents,movement_date,notes,created_at,cancelled_at';

@Injectable()
export class ReservesRepository {
  constructor(private readonly database: DatabaseService) {}

  list(userId: string, active?: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<ReserveRow>(
        `SELECT ${reserveColumns} FROM public.reserves WHERE user_id=$1 AND ($2::boolean IS NULL OR is_active=$2) ORDER BY is_active DESC,created_at DESC`,
        [userId, active ?? null],
      );
      const reserves = result.rows.map(mapReserveRow);
      if (!reserves.length) return [];
      const movements = await client.query<ReserveMovementRow>(
        `SELECT ${movementColumns} FROM public.reserve_movements WHERE user_id=$1 AND reserve_id=ANY($2::uuid[]) ORDER BY movement_date,created_at,id`,
        [userId, reserves.map((r) => r.id)],
      );
      const grouped = new Map<
        string,
        ReturnType<typeof mapReserveMovement>[]
      >();
      for (const row of movements.rows) {
        const list = grouped.get(row.reserve_id) ?? [];
        list.push(mapReserveMovement(row));
        grouped.set(row.reserve_id, list);
      }
      return reserves.map((reserve) => {
        const all = grouped.get(reserve.id) ?? [];
        let balance = 0;
        for (const movement of all) {
          if (movement.cancelledAt) continue;
          balance +=
            movement.movementType === 'ADD'
              ? movement.amountCents
              : -movement.amountCents;
          if (!Number.isSafeInteger(balance))
            throw new RangeError('Reserve balance exceeds safe integer range');
        }
        return { ...reserve, balanceCents: balance, movements: all };
      });
    });
  }

  listPage(userId: string, query: PaginationQueryDto, active?: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const filter = active ?? null;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.reserves
         WHERE user_id=$1 AND ($2::boolean IS NULL OR is_active=$2)`,
        [userId, filter],
      );
      const result = await client.query<ReserveRow>(
        `SELECT ${reserveColumns} FROM public.reserves
         WHERE user_id=$1 AND ($2::boolean IS NULL OR is_active=$2)
         ORDER BY is_active DESC,created_at DESC,id ASC LIMIT $3 OFFSET $4`,
        [userId, filter, query.pageSize, offset],
      );
      const reserves = result.rows.map(mapReserveRow);
      const movements = reserves.length
        ? await client.query<ReserveMovementRow>(
            `SELECT ${movementColumns} FROM public.reserve_movements
             WHERE user_id=$1 AND reserve_id=ANY($2::uuid[])
             ORDER BY movement_date,created_at,id`,
            [userId, reserves.map((reserve) => reserve.id)],
          )
        : { rows: [] as ReserveMovementRow[] };
      const grouped = new Map<
        string,
        ReturnType<typeof mapReserveMovement>[]
      >();
      for (const row of movements.rows) {
        const items = grouped.get(row.reserve_id) ?? [];
        items.push(mapReserveMovement(row));
        grouped.set(row.reserve_id, items);
      }
      const entries = reserves.map((reserve) => {
        const all = grouped.get(reserve.id) ?? [];
        let balance = 0;
        for (const movement of all) {
          if (movement.cancelledAt) continue;
          balance +=
            movement.movementType === 'ADD'
              ? movement.amountCents
              : -movement.amountCents;
          if (!Number.isSafeInteger(balance))
            throw new RangeError('Reserve balance exceeds safe integer range');
        }
        return { ...reserve, balanceCents: balance, movements: all };
      });
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries,
      };
    });
  }

  create(userId: string, dto: CreateReserveDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<ReserveRow>(
        `INSERT INTO public.reserves(user_id,name,description,target_amount_cents) VALUES($1,btrim($2),nullif(btrim($3),''),$4::bigint) RETURNING ${reserveColumns}`,
        [
          userId,
          dto.name,
          dto.description ?? null,
          dto.targetAmountCents ?? null,
        ],
      );
      return mapReserveRow(r.rows[0]);
    });
  }

  update(userId: string, id: string, dto: UpdateReserveDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<ReserveRow>(
        `UPDATE public.reserves SET name=btrim($3),description=nullif(btrim($4),''),target_amount_cents=$5::bigint WHERE id=$1 AND user_id=$2 RETURNING ${reserveColumns}`,
        [
          id,
          userId,
          dto.name,
          dto.description ?? null,
          dto.targetAmountCents ?? null,
        ],
      );
      if (!r.rows[0]) throw new NotFoundException('Reserva não encontrada.');
      return mapReserveRow(r.rows[0]);
    });
  }

  async action(
    userId: string,
    functionName:
      | 'archive_reserve'
      | 'reactivate_reserve'
      | 'delete_reserve_if_unused',
    id: string,
  ) {
    await this.database.withUserTransaction(userId, async (client) => {
      const owned = await client.query(
        'SELECT id FROM public.reserves WHERE id=$1 AND user_id=$2',
        [id, userId],
      );
      if (!owned.rowCount)
        throw new NotFoundException('Reserva não encontrada.');
      await client.query(`SELECT public.${functionName}($1::uuid)`, [id]);
    });
  }

  async movementAction(
    userId: string,
    functionName: 'add_reserve_funds' | 'release_reserve_funds',
    id: string,
    dto: ReserveMovementDto,
  ) {
    await this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        `SELECT public.${functionName}($1::uuid,$2::bigint,$3::date,$4::text)`,
        [id, dto.amountCents, dto.movementDate, dto.notes ?? null],
      );
    });
  }

  listMovements(userId: string, reserveId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owner = await client.query(
        'SELECT id FROM public.reserves WHERE user_id=$1 AND id=$2',
        [userId, reserveId],
      );
      if (!owner.rowCount)
        throw new NotFoundException('Reserva não encontrada.');
      const r = await client.query<ReserveMovementRow>(
        `SELECT ${movementColumns} FROM public.reserve_movements WHERE user_id=$1 AND reserve_id=$2 ORDER BY movement_date DESC,created_at DESC`,
        [userId, reserveId],
      );
      return r.rows.map(mapReserveMovement);
    });
  }

  listMovementsPage(
    userId: string,
    reserveId: string,
    query: PaginationQueryDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const owner = await client.query(
        'SELECT id FROM public.reserves WHERE user_id=$1 AND id=$2',
        [userId, reserveId],
      );
      if (!owner.rowCount)
        throw new NotFoundException('Reserva não encontrada.');
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.reserve_movements
           WHERE user_id=$1 AND reserve_id=$2`,
          [userId, reserveId],
        ),
        client.query<ReserveMovementRow>(
          `SELECT ${movementColumns} FROM public.reserve_movements
           WHERE user_id=$1 AND reserve_id=$2
           ORDER BY movement_date DESC,created_at DESC,id ASC
           LIMIT $3 OFFSET $4`,
          [userId, reserveId, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapReserveMovement),
      };
    });
  }

  async correctMovement(
    userId: string,
    id: string,
    dto: ReserveMovementDto & { reason?: string },
  ) {
    await this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        'SELECT public.correct_reserve_movement($1::uuid,$2::bigint,$3::date,$4::text,$5::text)',
        [
          id,
          dto.amountCents,
          dto.movementDate,
          dto.notes ?? null,
          dto.reason ?? null,
        ],
      );
    });
  }

  async cancelMovement(userId: string, id: string, reason?: string | null) {
    await this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        'SELECT public.cancel_reserve_movement($1::uuid,$2::text)',
        [id, reason ?? null],
      );
    });
  }
}
