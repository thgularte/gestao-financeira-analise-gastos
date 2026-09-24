import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(exception: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();

    const mapped =
      exception.code === 'P2002'
        ? new ConflictException('Registro duplicado')
        : exception.code === 'P2025'
          ? new NotFoundException('Registro não encontrado')
          : exception.code === 'P2003'
            ? new ConflictException('Operação viola a integridade dos dados')
            : new ConflictException('Não foi possível concluir a operação');

    response.status(mapped.getStatus()).json(mapped.getResponse());
  }
}
