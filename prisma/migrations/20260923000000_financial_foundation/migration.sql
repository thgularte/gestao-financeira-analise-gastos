-- Preserve rows while converting monetary REAL values to integer cents.
-- For example, 107.54 becomes 10754 rather than 107.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_User" (
    "id_user" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_User" ("id_user", "name", "email", "password")
SELECT "id_user", "name", "email", "password" FROM "User";

CREATE TABLE "Account" (
    "id_account" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "institution" TEXT,
    "type" TEXT NOT NULL,
    "initial_balance" INTEGER NOT NULL DEFAULT 0,
    "initial_balance_date" DATETIME,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id_user") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "IncomeSource" (
    "id_income_source" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "expected_amount" INTEGER,
    "recurring" BOOLEAN NOT NULL DEFAULT false,
    "frequency" TEXT,
    "start_date" DATETIME,
    "end_date" DATETIME,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IncomeSource_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id_user") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- fixed_income represented an expectation, not a confirmed receipt. Preserve it
-- as a recurring source without fabricating Transaction history.
INSERT INTO "IncomeSource" (
    "id_income_source", "user_id", "name", "type", "expected_amount",
    "recurring", "frequency"
)
SELECT
    lower(
      hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
      substr(hex(randomblob(2)), 2) || '-' ||
      substr('89ab', abs(random()) % 4 + 1, 1) ||
      substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))
    ),
    "id_user", 'Renda fixa migrada', 'OTHER',
    CAST(ROUND("fixed_income" * 100) AS INTEGER), true, 'MONTHLY'
FROM "User"
WHERE "fixed_income" IS NOT NULL;

CREATE TABLE "new_Category" (
    "id_category" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "parent_id" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Category_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Category_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "new_Category" ("id_category") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Category" ("id_category", "user_id", "name", "type")
SELECT "id_category", "user_id", "name",
    CASE LOWER("type") WHEN 'income' THEN 'INCOME' WHEN 'expense' THEN 'EXPENSE' ELSE 'BOTH' END
FROM "Category";

CREATE TABLE "new_Card" (
    "id_card" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "institution" TEXT,
    "limit" INTEGER NOT NULL,
    "closing_day" INTEGER NOT NULL,
    "due_day" INTEGER,
    "default_payment_account_id" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Card_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Card_default_payment_account_id_fkey" FOREIGN KEY ("default_payment_account_id") REFERENCES "Account" ("id_account") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- Old cards had no due day. Keep it NULL rather than fabricating financial data;
-- the create API still requires dueDay for every new card.
INSERT INTO "new_Card" ("id_card", "user_id", "name", "limit", "closing_day")
SELECT "id_card", "user_id", "name", CAST(ROUND("limit" * 100) AS INTEGER), "closing_day"
FROM "Card";

CREATE TABLE "new_Transaction" (
    "id_transaction" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "occurred_at" DATETIME NOT NULL,
    "competence_date" DATETIME NOT NULL,
    "category_id" TEXT,
    "classification" TEXT,
    "income_source_id" TEXT,
    "origin_account_id" TEXT,
    "destination_account_id" TEXT,
    "card_id" TEXT,
    "payment_method" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Transaction_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id_user") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Transaction_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "new_Category" ("id_category") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Transaction_income_source_id_fkey" FOREIGN KEY ("income_source_id") REFERENCES "IncomeSource" ("id_income_source") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Transaction_origin_account_id_fkey" FOREIGN KEY ("origin_account_id") REFERENCES "Account" ("id_account") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Transaction_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "Account" ("id_account") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Transaction_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "new_Card" ("id_card") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Transaction" (
    "id_transaction", "user_id", "type", "description", "amount",
    "occurred_at", "competence_date", "category_id", "card_id", "payment_method"
)
SELECT "id_transaction", "user_id",
    CASE LOWER("type") WHEN 'income' THEN 'INCOME' ELSE 'EXPENSE' END,
    "title", CAST(ROUND("amount" * 100) AS INTEGER), "date", "date",
    "category_id", "card_id",
    CASE LOWER("payment_method")
      WHEN 'cash' THEN 'CASH' WHEN 'credit' THEN 'CREDIT' WHEN 'debit' THEN 'DEBIT'
      WHEN 'pix' THEN 'PIX' WHEN 'bank_transfer' THEN 'BANK_TRANSFER'
      WHEN 'boleto' THEN 'BOLETO' ELSE 'OTHER' END
FROM "Transaction";

DROP TABLE "Transaction";
DROP TABLE "Card";
DROP TABLE "Category";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
ALTER TABLE "new_Category" RENAME TO "Category";
ALTER TABLE "new_Card" RENAME TO "Card";
ALTER TABLE "new_Transaction" RENAME TO "Transaction";

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "Account_user_id_idx" ON "Account"("user_id");
CREATE INDEX "IncomeSource_user_id_idx" ON "IncomeSource"("user_id");
CREATE INDEX "Category_user_id_idx" ON "Category"("user_id");
CREATE INDEX "Category_parent_id_idx" ON "Category"("parent_id");
CREATE INDEX "Card_user_id_idx" ON "Card"("user_id");
CREATE INDEX "Card_default_payment_account_id_idx" ON "Card"("default_payment_account_id");
CREATE INDEX "Transaction_user_id_occurred_at_idx" ON "Transaction"("user_id", "occurred_at");
CREATE INDEX "Transaction_category_id_idx" ON "Transaction"("category_id");
CREATE INDEX "Transaction_income_source_id_idx" ON "Transaction"("income_source_id");
CREATE INDEX "Transaction_origin_account_id_idx" ON "Transaction"("origin_account_id");
CREATE INDEX "Transaction_destination_account_id_idx" ON "Transaction"("destination_account_id");
CREATE INDEX "Transaction_card_id_idx" ON "Transaction"("card_id");

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
