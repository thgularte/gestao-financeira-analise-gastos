# Finance API — Phase 5B: Dashboard and financial change log

## Status and scope

This phase adds six authenticated, read-only endpoints. Dashboard reads never bootstrap a month or generate occurrences. Existing frontend bootstrap and generation calls remain explicit operations. No frontend files or migrations were changed.

## Frontend contracts inspected

The implementation was checked against `dashboard-summary.ts`, `next-month-projection.ts`, `use-dashboard-summary.ts`, `movement-month-summary.ts`, the Supabase dashboard commitment repository, and `financial-change-history.tsx`.

`DashboardSummary` keeps the established camelCase shape: month bounds, cash and available balances, realized income and expenses, immediate and card installment expenses, essential/non-essential totals and percentages, category spending, result, each commitment component, accounts, and five recent movements. `DashboardCommitments` returns the four commitment components plus their total. Category spending is an array of `{ categoryId, categoryName, amountCents }`. Card installment breakdown is `{ essentialCents, nonEssentialCents, totalCents }`. Next-month projection returns `periodMonth`, expected income, expected fixed bills, budget, contracted installments, and projected result.

The current Supabase history screen filters by `entityId` and receives an array ordered by `created_at DESC`; it does not paginate. The REST proposal defines `entityType`, `entityId`, zero-based `page`, `pageSize`, and an `{ entries, total, page, pageSize }` envelope. The endpoint follows that proposal while preserving `beforeData` and `afterData` as opaque JSONB.

## Endpoints

| Endpoint                                                                 | Behavior                                                                 |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `GET /api/v1/dashboard/summary?month=YYYY-MM-01`                         | Full month summary                                                       |
| `GET /api/v1/dashboard/commitments?month=YYYY-MM-01`                     | Commitment components                                                    |
| `GET /api/v1/dashboard/category-spending?month=YYYY-MM-01`               | Recognized spending by category                                          |
| `GET /api/v1/dashboard/card-installments?month=YYYY-MM-01`               | Essential, non-essential, and total installment amounts                  |
| `GET /api/v1/dashboard/next-month?month=YYYY-MM-01`                      | Projects the calendar month after `month` from already materialized rows |
| `GET /api/v1/financial-change-log?entityType=&entityId=&page=&pageSize=` | User-scoped, read-only audit page                                        |

All routes use the JWT subject, global authentication, URI versioning, and are documented in `/api/docs`. Monthly query parameters must be real civil dates on the first day of a month.

## Calculations preserved

- `cashBalanceCents` is the sum of active account balances excluding accounts whose type is `INVESTMENT`. Each balance starts at its initial snapshot and applies non-cancelled transactions after `initialBalanceDate`: `INCOME` and `LOAN_REPAYMENT` credit the destination; `EXPENSE`, `CARD_PAYMENT`, `LOAN_DISBURSEMENT`, and `DEBT_PAYMENT` debit the source; `TRANSFER` and `INVESTMENT_TRANSFER` move funds between accounts.
- Realized income includes only `INCOME`. Realized expenses include immediate `EXPENSE` transactions plus installments recognized in the requested statement month. `CARD_PAYMENT` is a cash movement and does not duplicate the installment expense.
- `resultCents = incomeCents - expensesCents`.
- Essential and non-essential totals include immediate expenses and card installments. They must sum exactly to `expensesCents`; percentages use one decimal place and the second is the complement to 100.
- Category spending uses the database function and is checked against total recognized expenses. An expense without a matching category would fail this reconciliation rather than silently disappear.
- Commitments are pending fixed-bill occurrences, the full `reserved_amount` of budget periods, positive current balances of active reserves (ADD minus USE and RELEASE, excluding cancelled movements), and remaining card statement balances. `availableBalanceCents = cashBalanceCents - totalCommittedCents`.
- Projection includes recurring occurrences with `EXPECTED` status, fixed-bill occurrences with `PENDING` status, reserved budget periods, and installments for the projected month. It does not change occurrence or transaction state.
- Recent movements are the latest five non-cancelled transactions by date and creation timestamp, matching the frontend summary behavior.

All monetary values use safe integer cents. Aggregations are checked before conversion/return. PostgreSQL `bigint` values use the shared safe conversion helper.

## SQL and isolation

Authenticated repository methods use `DatabaseService.withUserTransaction()`; all statements and functions in that request share the same `PoolClient` and transaction-local `app.user_id`.

Dashboard summary reads accounts and non-cancelled transactions with explicit `user_id` filters, then reads commitment aggregates and invokes:

- `public.get_card_statement_commitment(date)`;
- `public.get_dashboard_card_installment_breakdown(date)`;
- `public.get_dashboard_category_spending(date)`.

The legacy `get_dashboard_card_installment_expenses` function is not called. Commitment SQL separately aggregates pending fixed bills, all reserved budget period amounts, and active reserve movement balances. Projection directly reads the already materialized next-month recurring income, fixed-bill, budget-period, and installment rows. Each direct query has `user_id = $1`.

The summary executes six reads on one client; commitments executes two; category spending and card breakdown each execute one; projection executes four; financial change log executes a count and a page query. There is no per-row query loop or N+1 access. Reads are sequential on the client to avoid concurrent `client.query()` calls and preserve transaction context.

Financial change log always filters by `user_id`, optionally adds entity filters, orders by `created_at DESC, id DESC`, and returns opaque JSONB snapshots. Pagination is zero-based, defaults to page 0 and 25 rows, and caps page size at 100. Action and entity type remain unrestricted strings.

## Integration regression scenario

`test/phase5b.integration-spec.ts` creates an authenticated owner and a second user, then exercises income, expense, card purchase/installment and partial statement payment, budget period, pending fixed bill, expected recurring income, reserve ADD/RELEASE, account transfer, investment transfer and valuation, loan disbursement/repayment, and debt payment.

Assertions verify that a 3,400-cent installment plus a 1,000-cent card payment yields 3,400 cents of recognized card expense (not 4,400); a 7,000-cent essential expense and 3,400-cent non-essential installment reconcile to 10,400; and expected income is not realized before receipt. The created transfer, investment movement, loan transactions, debt payment, reserve movements, and valuation do not change income, expenses, or result. The test also verifies the next-month projection, fixed-bill payment at its actual 148,000-cent amount, a 49,000-cent receipt against a 50,000-cent expectation, zero leakage to the second user, log filters/pagination/JSONB fields, and that Dashboard GET requests do not create transactions or occurrences.

## NEEDS_VALIDATION

- **Financial change history pagination contract:** the existing Supabase screen currently consumes an unpaginated array filtered only by entity ID; the new REST endpoint uses the proposed paginated envelope. The future API frontend adapter must unwrap the envelope and decide whether the screen should expose pagination.
- **Idempotency-Key** remains an earlier architectural proposal and is outside this read-only phase.
- Existing frontend contract notes remain unresolved: `TransactionRepository` omits `listForMonth`; scalar RPC results versus REST envelopes; Fixed Bill `endsOn`; recurring income `sourceName`; Fixed Bill payment config snapshot behavior; and Supabase snake_case versus REST camelCase.

No new durable architecture decision was introduced, so `DECISIONS.md` was not changed.
