import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AccountsModule } from './accounts/accounts.module';
import { AuthModule } from './auth/auth.module';
import { BudgetsModule } from './budgets/budgets.module';
import { CategoriesModule } from './categories/categories.module';
import { CardsModule } from './cards/cards.module';
import { DatabaseModule } from './common/database/database.module';
import { ApiExceptionFilter } from './common/errors/api-exception.filter';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { HealthModule } from './health/health.module';
import { IncomeSourcesModule } from './income-sources/income-sources.module';
import { FinancialMonthsModule } from './financial-months/financial-months.module';
import { ProfilesModule } from './profiles/profiles.module';
import { TransactionsModule } from './transactions/transactions.module';
import { FixedBillsModule } from './fixed-bills/fixed-bills.module';
import { RecurringIncomesModule } from './recurring-incomes/recurring-incomes.module';
import { ReservesModule } from './reserves/reserves.module';
import { InvestmentsModule } from './investments/investments.module';
import { LoansModule } from './loans/loans.module';
import { DebtsModule } from './debts/debts.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { FinancialChangeLogModule } from './financial-change-log/financial-change-log.module';
import { IdempotencyInterceptor } from './common/idempotency/idempotency.interceptor';
import { IdempotencyController } from './common/idempotency/idempotency.controller';

function validateEnvironment(env: Record<string, unknown>) {
  for (const key of [
    'DATABASE_HOST',
    'DATABASE_NAME',
    'DATABASE_USER',
    'JWT_SECRET',
  ]) {
    if (typeof env[key] !== 'string' || !String(env[key]).trim()) {
      throw new Error(`${key} é obrigatório.`);
    }
  }
  if (typeof env.DATABASE_PASSWORD !== 'string') {
    throw new Error(
      'DATABASE_PASSWORD deve estar definido (pode ser vazio em ambiente local).',
    );
  }
  if (String(env.JWT_SECRET).length < 32) {
    throw new Error('JWT_SECRET deve ter pelo menos 32 caracteres.');
  }
  const port = Number(env.DATABASE_PORT ?? 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DATABASE_PORT deve ser uma porta válida.');
  }
  return env;
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    DatabaseModule,
    AuthModule,
    HealthModule,
    ProfilesModule,
    AccountsModule,
    CategoriesModule,
    CardsModule,
    IncomeSourcesModule,
    TransactionsModule,
    BudgetsModule,
    FinancialMonthsModule,
    FixedBillsModule,
    RecurringIncomesModule,
    ReservesModule,
    InvestmentsModule,
    LoansModule,
    DebtsModule,
    DashboardModule,
    FinancialChangeLogModule,
  ],
  controllers: [IdempotencyController],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
