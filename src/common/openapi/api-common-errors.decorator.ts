import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { ApiErrorEnvelopeDto } from './phase1-response.dto';

export function ApiCommonErrors() {
  return applyDecorators(
    ApiBadRequestResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Payload inválido.',
    }),
    ApiUnauthorizedResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Token ou credenciais inválidos.',
    }),
    ApiForbiddenResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Operação não autorizada.',
    }),
    ApiNotFoundResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Recurso não encontrado.',
    }),
    ApiConflictResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Recurso em uso ou conflito de unicidade.',
    }),
    ApiUnprocessableEntityResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Regra de domínio violada.',
    }),
    ApiInternalServerErrorResponse({
      type: ApiErrorEnvelopeDto,
      description: 'Erro interno.',
    }),
  );
}
