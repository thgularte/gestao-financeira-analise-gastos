import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import {
  CreateLoanDto,
  LoanResponseDto,
  RecordLoanRepaymentDto,
  UndoLoanRepaymentDto,
} from './dto/loan.dto';
import { LoansService } from './loans.service';

class LoanIdResponseDto {
  @ApiProperty() id!: string;
}

@ApiTags('loans')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'loans', version: '1' })
export class LoansController {
  constructor(private readonly loans: LoansService) {}

  @Get()
  @ApiOperation({ summary: 'Lista empréstimos a receber e devoluções ativas' })
  @ApiOkResponse({ type: [LoanResponseDto] })
  list(@CurrentUserId() userId: string) {
    return this.loans.list(userId);
  }

  @Post()
  @ApiOperation({ summary: 'Registra empréstimo e desembolso atômicos' })
  @ApiCreatedResponse({ type: LoanIdResponseDto })
  async create(@CurrentUserId() userId: string, @Body() dto: CreateLoanDto) {
    return { id: await this.loans.create(userId, dto) };
  }

  @Post(':id/repayments')
  @ApiOperation({ summary: 'Registra devolução de empréstimo' })
  @ApiCreatedResponse({
    type: LoanIdResponseDto,
    description: 'id é o UUID da transaction LOAN_REPAYMENT.',
  })
  async repay(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordLoanRepaymentDto,
  ) {
    return { id: await this.loans.repay(userId, id, dto) };
  }

  @Post('repayments/:id/undo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Desfaz devolução sem apagar histórico' })
  @ApiNoContentResponse()
  undo(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UndoLoanRepaymentDto = new UndoLoanRepaymentDto(),
  ) {
    return this.loans.undo(userId, id, dto.reason);
  }
}
