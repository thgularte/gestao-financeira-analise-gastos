CREATE TABLE "ExpenseReservation" (
    "id_expense_reservation" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reserved_amount" INTEGER NOT NULL,
    "due_date" DATETIME NOT NULL,
    "account_id" TEXT NOT NULL,
    "category_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "settled_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExpenseReservation_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ExpenseReservation_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "Account" ("id_account") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ExpenseReservation_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "Category" ("id_category") ON DELETE RESTRICT ON UPDATE CASCADE
);

ALTER TABLE "Transaction" ADD COLUMN "expense_reservation_id" TEXT REFERENCES "ExpenseReservation" ("id_expense_reservation") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "ExpenseReservation_user_id_due_date_idx" ON "ExpenseReservation"("user_id", "due_date");
CREATE INDEX "ExpenseReservation_account_id_idx" ON "ExpenseReservation"("account_id");
CREATE INDEX "ExpenseReservation_category_id_idx" ON "ExpenseReservation"("category_id");
CREATE INDEX "Transaction_expense_reservation_id_idx" ON "Transaction"("expense_reservation_id");
