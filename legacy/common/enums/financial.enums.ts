export enum AccountType {
  CHECKING_ACCOUNT = 'CHECKING_ACCOUNT',
  SAVINGS = 'SAVINGS',
  PAYMENT_ACCOUNT = 'PAYMENT_ACCOUNT',
  WALLET = 'WALLET',
  CASH = 'CASH',
}

export enum IncomeSourceType {
  SALARY = 'SALARY',
  SCHOLARSHIP = 'SCHOLARSHIP',
  FREELANCE = 'FREELANCE',
  GIFT = 'GIFT',
  DAILY_ALLOWANCE = 'DAILY_ALLOWANCE',
  SALE = 'SALE',
  REFUND = 'REFUND',
  OTHER = 'OTHER',
}

export enum IncomeFrequency {
  WEEKLY = 'WEEKLY',
  BIWEEKLY = 'BIWEEKLY',
  MONTHLY = 'MONTHLY',
  QUARTERLY = 'QUARTERLY',
  SEMIANNUAL = 'SEMIANNUAL',
  ANNUAL = 'ANNUAL',
  OTHER = 'OTHER',
}

export enum CategoryType {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
  BOTH = 'BOTH',
}

export enum TransactionType {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
  TRANSFER = 'TRANSFER',
}

export enum TransactionStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
}

export enum ExpenseReservationStatus {
  OPEN = 'OPEN',
  SETTLED = 'SETTLED',
  CANCELLED = 'CANCELLED',
}

export enum ExpenseClassification {
  ESSENTIAL = 'ESSENTIAL',
  NON_ESSENTIAL = 'NON_ESSENTIAL',
}

export enum PaymentMethod {
  PIX = 'PIX',
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
  CASH = 'CASH',
  BANK_TRANSFER = 'BANK_TRANSFER',
  BOLETO = 'BOLETO',
  OTHER = 'OTHER',
}
