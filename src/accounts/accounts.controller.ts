import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { ActiveQueryDto } from '../common/dto/active-query.dto';
import {
  AccountResponseDto,
  BalanceTransactionResponseDto,
} from '../common/openapi/phase1-response.dto';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { AccountsService } from './accounts.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';

@ApiTags('accounts')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'accounts', version: '1' })
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get('balance-transactions')
  @ApiOperation({ summary: 'Lançamentos do usuário para cálculo de saldos' })
  @ApiOkResponse({ type: BalanceTransactionResponseDto, isArray: true })
  balanceTransactions(@CurrentUserId() userId: string) {
    return this.accounts.listBalanceTransactions(userId);
  }

  @Get()
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiOkResponse({ type: AccountResponseDto, isArray: true })
  list(@CurrentUserId() userId: string, @Query() query: ActiveQueryDto) {
    return this.accounts.list(userId, query.active === 'true');
  }

  @Post()
  @ApiCreatedResponse({ type: AccountResponseDto })
  create(@CurrentUserId() userId: string, @Body() dto: CreateAccountDto) {
    return this.accounts.create(userId, dto);
  }

  @Patch(':id')
  @ApiOkResponse({ type: AccountResponseDto })
  update(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.accounts.update(userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'Conta excluída quando não possui uso.',
  })
  remove(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.accounts.deleteIfUnused(userId, id);
  }
}
