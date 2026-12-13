import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../common/database/database.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { safeBigintToNumber } from '../common/money/money';
import { CreateCardDto, UpdateCardMetadataDto } from './dto/card.dto';
import {
  CancelCreditPurchaseDto,
  CorrectCreditPurchaseStructureDto,
  CreditPurchaseDto,
  InProgressCreditPurchaseDto,
  PurchaseDetailsDto,
} from './dto/credit-purchase.dto';
import {
  CardRow,
  CancelledPurchaseRow,
  InstallmentRow,
  mapCard,
  mapCancelledPurchase,
  mapMonthlyInstallment,
} from './mappers/cards.mapper';

const cardColumns = `id,user_id,name,institution_name,closing_day,due_day,credit_limit_cents,is_active,created_at,updated_at,archived_at`;
type StatementRow = {
  id: string;
  card_id: string;
  card_name: string;
  statement_month: string;
  closing_date: string;
  due_date: string;
  status: 'OPEN' | 'CLOSED' | 'PAID';
  total_amount_cents: string | number;
  paid_amount_cents: string | number;
};
type StatementInstallmentRow = {
  statement_id: string;
  credit_purchase_id: string;
  installment_number: number;
  installment_count: number;
  amount_cents: string | number;
  category_id: string | null;
  category_name: string | null;
  notes: string | null;
  is_essential: boolean | null;
  description: string | null;
  tracking_start_installment: number | null;
  purchase_date: string | null;
  total_amount_cents: string | number | null;
  card_id: string | null;
  first_statement_month: string | null;
};
type PaymentResultRow = {
  payment_id: string;
  transaction_id: string;
  statement_id: string;
  amount_cents: string | number;
  pending_amount_cents: string | number;
  status: 'OPEN' | 'CLOSED' | 'PAID';
};

@Injectable()
export class CardsRepository {
  constructor(private readonly database: DatabaseService) {}

  async list(userId: string, active?: boolean) {
    const result = await this.database.query<CardRow>(
      `SELECT ${cardColumns} FROM public.cards WHERE user_id=$1 ${active === undefined ? '' : 'AND is_active=$2'} ORDER BY is_active DESC,name`,
      active === undefined ? [userId] : [userId, active],
    );
    return result.rows.map(mapCard);
  }
  listPage(userId: string, query: PaginationQueryDto, active?: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const filter = active ?? null;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM public.cards
         WHERE user_id=$1 AND ($2::boolean IS NULL OR is_active=$2)`,
        [userId, filter],
      );
      const result = await client.query<CardRow>(
        `SELECT ${cardColumns} FROM public.cards
         WHERE user_id=$1 AND ($2::boolean IS NULL OR is_active=$2)
         ORDER BY is_active DESC,name ASC,id ASC LIMIT $3 OFFSET $4`,
        [userId, filter, query.pageSize, offset],
      );
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapCard),
      };
    });
  }
  async create(userId: string, dto: CreateCardDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<CardRow>(
        `INSERT INTO public.cards(user_id,name,institution_name,closing_day,due_day,credit_limit_cents) VALUES($1,btrim($2),nullif(btrim($3),''),$4,$5,$6::bigint) RETURNING ${cardColumns}`,
        [
          userId,
          dto.name,
          dto.institutionName ?? null,
          dto.closingDay,
          dto.dueDay,
          dto.creditLimitCents ?? null,
        ],
      );
      return mapCard(r.rows[0]);
    });
  }
  async update(userId: string, id: string, dto: UpdateCardMetadataDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<CardRow>(
        `UPDATE public.cards SET name=btrim($3),institution_name=nullif(btrim($4),'') WHERE user_id=$1 AND id=$2 RETURNING ${cardColumns}`,
        [userId, id, dto.name, dto.institutionName ?? null],
      );
      if (!r.rowCount)
        throw new NotFoundException('O cartão não foi encontrado.');
      return mapCard(r.rows[0]);
    });
  }
  async setActive(userId: string, id: string, active: boolean) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query(
        `UPDATE public.cards SET is_active=$3,archived_at=CASE WHEN $3 THEN NULL ELSE statement_timestamp() END WHERE user_id=$1 AND id=$2 AND is_active<>$3 RETURNING id`,
        [userId, id, active],
      );
      if (!r.rowCount)
        throw new NotFoundException(
          `O cartão não foi encontrado ou já está ${active ? 'ativo' : 'arquivado'}.`,
        );
    });
  }
  async createPurchase(userId: string, cardId: string, d: CreditPurchaseDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<{ id: string }>(
        `SELECT public.create_credit_purchase(
        $1::uuid,$2::date,$3::text,$4::bigint,$5::uuid,$6::boolean,$7::integer,$8::date,$9::text,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('installmentNumber',n,'amountCents',($4::bigint/$7::integer + CASE WHEN n <= ($4::bigint%$7::integer) THEN 1 ELSE 0 END),'statementMonth',($8::date+make_interval(months=>n-1))::date) ORDER BY n),'[]'::jsonb) FROM generate_series(1,$7::integer) n)
      ) AS id`,
        [
          cardId,
          d.purchaseDate,
          d.description,
          d.totalAmountCents,
          d.categoryId,
          d.isEssential,
          d.installmentCount,
          d.firstStatementMonth,
          d.notes ?? null,
        ],
      );
      return { id: r.rows[0].id };
    });
  }
  async createInProgress(
    userId: string,
    cardId: string,
    d: InProgressCreditPurchaseDto,
  ) {
    const trackingStart = d.paidInstallmentCount + 1;
    if (
      !Number.isSafeInteger(trackingStart) ||
      trackingStart <= 1 ||
      trackingStart > d.installmentCount ||
      d.installmentCount > d.totalAmountCents
    )
      throw new BadRequestException(
        'A quantidade de parcelas pagas ou pendentes é inválida.',
      );
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<{ id: string }>(
        `SELECT public.create_in_progress_credit_purchase(
        $1::uuid,$2::date,$3::text,$4::bigint,$5::uuid,$6::boolean,$7::integer,$8::integer,
        ($9::date-make_interval(months=>$8-1))::date,$9::date,$10::text,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('installmentNumber',n,'installmentCount',$7::integer,'amountCents',($4::bigint/$7::integer + CASE WHEN n <= ($4::bigint%$7::integer) THEN 1 ELSE 0 END),'statementMonth',($9::date+make_interval(months=>n-$8))::date) ORDER BY n),'[]'::jsonb) FROM generate_series($8::integer,$7::integer) n)
      ) AS id`,
        [
          cardId,
          d.purchaseDate,
          d.description,
          d.totalAmountCents,
          d.categoryId,
          d.isEssential,
          d.installmentCount,
          trackingStart,
          d.firstPendingStatementMonth,
          d.notes ?? null,
        ],
      );
      return { id: r.rows[0].id };
    });
  }
  async correctStructure(
    userId: string,
    id: string,
    d: CorrectCreditPurchaseStructureDto,
  ) {
    if (
      d.trackingStartInstallment > d.installmentCount ||
      d.installmentCount > d.totalAmountCents
    )
      throw new BadRequestException('A estrutura de parcelas é inválida.');
    return this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        `SELECT public.correct_credit_purchase_structure($1::uuid,$2::uuid,$3::date,$4::bigint,$5::integer,$6::date,$7::integer,
        (SELECT coalesce(jsonb_agg(jsonb_build_object('installmentNumber',n,'installmentCount',$5::integer,'amountCents',($4::bigint/$5::integer + CASE WHEN n <= ($4::bigint%$5::integer) THEN 1 ELSE 0 END),'statementMonth',($6::date+make_interval(months=>n-1))::date) ORDER BY n),'[]'::jsonb) FROM generate_series($7::integer,$5::integer) n),$8::text)`,
        [
          id,
          d.cardId,
          d.purchaseDate,
          d.totalAmountCents,
          d.installmentCount,
          d.firstStatementMonth,
          d.trackingStartInstallment,
          d.reason?.trim() || null,
        ],
      );
    });
  }
  async cancelPurchase(userId: string, id: string, d: CancelCreditPurchaseDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        `SELECT public.cancel_credit_purchase($1::uuid,$2::text)`,
        [id, d.reason?.trim() || null],
      );
    });
  }
  async updatePurchaseDetails(
    userId: string,
    id: string,
    d: PurchaseDetailsDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        `SELECT public.update_credit_purchase_details($1::uuid,$2::text,$3::text,$4::uuid,$5::boolean,$6::text)`,
        [
          id,
          d.description,
          d.notes ?? null,
          d.categoryId,
          d.isEssential,
          d.reason?.trim() || null,
        ],
      );
    });
  }
  async listCancelled(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<CancelledPurchaseRow>(
        `SELECT * FROM public.list_cancelled_credit_purchases()`,
      );
      return r.rows.map(mapCancelledPurchase);
    });
  }
  async listCancelledPage(userId: string, query: PaginationQueryDto) {
    return this.database.withUserTransaction(userId, async (client) => {
      const offset = query.page * query.pageSize;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(
          `SELECT COUNT(*)::text AS total FROM public.credit_purchases
           WHERE user_id=$1 AND cancelled_at IS NOT NULL`,
          [userId],
        ),
        client.query<CancelledPurchaseRow>(
          `SELECT id AS purchase_id,description,cancelled_at
           FROM public.credit_purchases
           WHERE user_id=$1 AND cancelled_at IS NOT NULL
           ORDER BY cancelled_at DESC,id ASC LIMIT $2 OFFSET $3`,
          [userId, query.pageSize, offset],
        ),
      ]);
      return {
        page: query.page,
        pageSize: query.pageSize,
        total: Number(count.rows[0].total),
        entries: result.rows.map(mapCancelledPurchase),
      };
    });
  }
  async listInstallments(userId: string, month: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<InstallmentRow>(
        `SELECT statement_month,amount_cents FROM public.credit_installments WHERE user_id=$1 AND statement_month=$2::date ORDER BY statement_month,created_at`,
        [userId, month],
      );
      return r.rows.map(mapMonthlyInstallment);
    });
  }
  async listStatements(
    userId: string,
    today: string,
    query?: PaginationQueryDto,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const statementSql = `SELECT s.id,s.card_id,c.name AS card_name,s.statement_month,s.closing_date,s.due_date,s.status,
        coalesce(i.total_cents,0)::bigint AS total_amount_cents,coalesce(p.paid_cents,0)::bigint AS paid_amount_cents
        FROM public.card_statements s JOIN public.cards c ON c.user_id=s.user_id AND c.id=s.card_id
        LEFT JOIN LATERAL (SELECT sum(amount_cents) total_cents FROM public.credit_installments WHERE user_id=s.user_id AND statement_id=s.id) i ON true
        LEFT JOIN LATERAL (SELECT sum(amount_cents) paid_cents FROM public.card_statement_payments WHERE user_id=s.user_id AND statement_id=s.id) p ON true
        WHERE s.user_id=$1 ORDER BY s.statement_month DESC${query ? ',s.card_id ASC,s.id ASC LIMIT $2 OFFSET $3' : ''}`;
      const statementParams = query
        ? [userId, query.pageSize, query.page * query.pageSize]
        : [userId];
      const [statements, count] = await Promise.all([
        client.query<StatementRow>(statementSql, statementParams),
        query
          ? client.query<{ total: string }>(
              `SELECT COUNT(*)::text AS total FROM public.card_statements WHERE user_id=$1`,
              [userId],
            )
          : Promise.resolve(undefined),
      ]);
      const installmentIds = query
        ? statements.rows.map((statement) => statement.id)
        : undefined;
      const installments = await client.query<StatementInstallmentRow>(
        `SELECT i.statement_id,i.credit_purchase_id,i.installment_number,i.installment_count,i.amount_cents,
        p.category_id,c.name category_name,p.notes,p.is_essential,p.description,p.tracking_start_installment,p.purchase_date,p.total_amount_cents,p.card_id,p.first_statement_month
        FROM public.credit_installments i JOIN public.credit_purchases p ON p.user_id=i.user_id AND p.id=i.credit_purchase_id
        LEFT JOIN public.categories c ON c.user_id=p.user_id AND c.id=p.category_id
        WHERE i.user_id=$1${query ? ' AND i.statement_id=ANY($2::uuid[])' : ''} ORDER BY i.statement_month,i.installment_number`,
        query ? [userId, installmentIds] : [userId],
      );
      const categories = await client.query<{ id: string; name: string }>(
        `SELECT id,name FROM public.categories WHERE user_id=$1 AND is_active=true ORDER BY name`,
        [userId],
      );
      const byStatement = new Map<string, StatementInstallmentRow[]>();
      for (const x of installments.rows) {
        const arr = byStatement.get(x.statement_id) ?? [];
        arr.push(x);
        byStatement.set(x.statement_id, arr);
      }
      const entries = statements.rows.map((s) => ({
        id: s.id,
        cardId: s.card_id,
        cardName: s.card_name,
        statementMonth: s.statement_month,
        closingDate: s.closing_date,
        dueDate: s.due_date,
        status:
          s.status === 'PAID' || s.status === 'CLOSED'
            ? s.status
            : today <= s.closing_date
              ? 'OPEN'
              : 'CLOSED',
        totalAmountCents: safeBigintToNumber(
          s.total_amount_cents,
          'totalAmountCents',
        ),
        paidAmountCents: safeBigintToNumber(
          s.paid_amount_cents,
          'paidAmountCents',
        ),
        installments: (byStatement.get(s.id) ?? []).map((i) => ({
          purchaseId: i.credit_purchase_id,
          categoryId: i.category_id,
          notes: i.notes,
          isEssential: i.is_essential ?? false,
          description: i.description ?? 'Compra no cartão',
          categoryName: i.category_name,
          installmentNumber: i.installment_number,
          installmentCount: i.installment_count,
          trackingStartInstallment: i.tracking_start_installment ?? 1,
          purchaseDate: i.purchase_date ?? '',
          totalAmountCents:
            i.total_amount_cents === null
              ? safeBigintToNumber(i.amount_cents, 'amountCents')
              : safeBigintToNumber(i.total_amount_cents, 'totalAmountCents'),
          cardId: i.card_id ?? s.card_id,
          firstStatementMonth: i.first_statement_month ?? s.statement_month,
          amountCents: safeBigintToNumber(i.amount_cents, 'amountCents'),
        })),
        categories: categories.rows,
      }));
      if (query) {
        return {
          page: query.page,
          pageSize: query.pageSize,
          total: Number(count?.rows[0].total ?? 0),
          entries,
        };
      }
      return entries;
    });
  }
  async payStatement(
    userId: string,
    statementId: string,
    sourceAccountId: string,
    amountCents: number,
    paymentDate: string,
  ) {
    return this.database.withUserTransaction(userId, async (client) => {
      const r = await client.query<{ result: PaymentResultRow }>(
        `SELECT public.pay_card_statement($1::uuid,$2::uuid,$3::bigint,$4::date) AS result`,
        [statementId, sourceAccountId, amountCents, paymentDate],
      );
      const p = r.rows[0].result;
      return {
        paymentId: p.payment_id,
        transactionId: p.transaction_id,
        statementId: p.statement_id,
        amountCents: safeBigintToNumber(p.amount_cents, 'amountCents'),
        pendingAmountCents: safeBigintToNumber(
          p.pending_amount_cents,
          'pendingAmountCents',
        ),
        status: p.status,
      };
    });
  }
}
