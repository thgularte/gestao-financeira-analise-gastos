import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

type PgErrorLike = {
  code?: unknown;
  constraint?: unknown;
  cause?: unknown;
  driverError?: unknown;
  original?: unknown;
};

type MappedPostgresError = {
  status: number;
  code: string;
  message: string;
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      const body =
        typeof raw === 'string'
          ? { message: raw }
          : (raw as Record<string, unknown>);
      const nested = body.error as Record<string, unknown> | undefined;
      response.status(status).json({
        error: {
          code:
            (body.code as string) ??
            (typeof nested?.code === 'string'
              ? nested.code
              : this.httpCode(status)),
          message: this.httpMessage(body.message),
          details: body.details ?? {},
        },
      });
      return;
    }

    const pg = this.findPostgresError(exception);
    const mapped = pg
      ? this.mapPostgresError(pg.code, pg.constraint)
      : undefined;
    if (!mapped) {
      this.logger.error(
        `Unhandled API error (SQLSTATE=${pg?.code ?? 'unknown'})`,
        exception instanceof Error ? exception.stack : String(exception),
      );
      response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Ocorreu um erro interno.',
          details: {},
        },
      });
      return;
    }
    response.status(mapped.status).json({
      error: { code: mapped.code, message: mapped.message, details: {} },
    });
  }

  private httpCode(status: number) {
    return status === 400
      ? 'VALIDATION_ERROR'
      : status === 401
        ? 'UNAUTHORIZED'
        : status === 403
          ? 'FORBIDDEN'
          : status === 404
            ? 'NOT_FOUND'
            : status === 409
              ? 'CONFLICT'
              : status >= 500
                ? 'INTERNAL_ERROR'
                : 'REQUEST_ERROR';
  }

  private httpMessage(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value))
      return value.filter((item) => typeof item === 'string').join(' ');
    return 'A solicitação não pôde ser processada.';
  }

  private findPostgresError(exception: unknown) {
    const visited = new Set<object>();
    let current: unknown = exception;
    for (let depth = 0; depth < 5 && current; depth += 1) {
      if (typeof current !== 'object' || visited.has(current)) return undefined;
      visited.add(current);
      const error = current as PgErrorLike;
      if (typeof error.code === 'string') {
        return {
          code: error.code,
          constraint:
            typeof error.constraint === 'string' ? error.constraint : undefined,
        };
      }
      current = error.driverError ?? error.original ?? error.cause;
    }
    return undefined;
  }

  private mapPostgresError(
    sqlState: string,
    constraint?: string,
  ): MappedPostgresError | undefined {
    // PostgreSQL reports RESTRICT actions with 23001 (restrict_violation),
    // while ordinary FK violations use 23503 (foreign_key_violation).
    if (sqlState === '23503' || sqlState === '23001') {
      if (constraint === 'transactions_category_same_user_fk') {
        return {
          status: 409,
          code: 'CATEGORY_IN_USE',
          message: 'Esta categoria está em uso e não pode ser excluída.',
        };
      }
      if (constraint === 'transactions_income_source_same_user_fk') {
        return {
          status: 409,
          code: 'INCOME_SOURCE_IN_USE',
          message: 'Esta fonte de receita está em uso e não pode ser excluída.',
        };
      }
      if (constraint?.includes('account')) {
        return {
          status: 409,
          code: 'ACCOUNT_IN_USE',
          message: 'Esta conta está em uso e não pode ser excluída.',
        };
      }
      return {
        status: 409,
        code: 'RESOURCE_IN_USE',
        message: 'Este registro está em uso e não pode ser excluído.',
      };
    }

    const statusByCode: Record<string, MappedPostgresError> = {
      '23505': {
        status: 409,
        code: 'DUPLICATE_RESOURCE',
        message: 'Já existe um registro com esses dados.',
      },
      '23514': {
        status: 422,
        code: 'BUSINESS_RULE_VIOLATION',
        message: 'Os dados violam uma regra do domínio.',
      },
      '22023': {
        status: 400,
        code: 'INVALID_ARGUMENT',
        message: 'Um ou mais argumentos são inválidos.',
      },
      '42501': {
        status: 403,
        code: 'FORBIDDEN',
        message: 'A operação não está autorizada.',
      },
      P0001: {
        status: 409,
        code: 'BUSINESS_RULE_VIOLATION',
        message:
          'A operação não pode ser concluída devido a uma regra de negócio.',
      },
      P0002: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        message: 'O registro solicitado não foi encontrado.',
      },
    };
    return statusByCode[sqlState];
  }
}
