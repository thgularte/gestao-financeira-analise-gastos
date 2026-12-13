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
  ApiProperty,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import {
  AccountResponseDto,
  BalanceTransactionResponseDto,
} from '../common/openapi/phase1-response.dto';
import { ActiveQueryDto } from '../common/dto/active-query.dto';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { AccountsService } from './accounts.service';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { AccountPageDto } from './dto/account-page.dto';
import { AccountsPageQueryDto } from './dto/accounts-page-query.dto';
import { AccountsBalanceTransactionsPageQueryDto } from './dto/accounts-balance-transactions-page-query.dto';

class BalanceTransactionPageDto {
  @ApiProperty({ type: 'integer', minimum: 0, example: 0 }) page!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100, example: 25 })
  pageSize!: number;
  @ApiProperty({ type: 'integer', minimum: 0, example: 42 }) total!: number;
  @ApiProperty({ type: [BalanceTransactionResponseDto] })
  entries!: BalanceTransactionResponseDto[];
}

@ApiTags('accounts')
@ApiBearerAuth()
@ApiCommonErrors()
@Controller({ path: 'accounts', version: '1' })
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get('balance-transactions/page')
  @ApiOperation({ summary: 'Lista lançamentos de saldo com paginação aditiva' })
  @ApiOkResponse({ type: BalanceTransactionPageDto })
  balanceTransactionsPage(
    @CurrentUserId() userId: string,
    @Query() query: AccountsBalanceTransactionsPageQueryDto,
  ) {
    return this.accounts.listBalanceTransactionsPage(userId, query);
  }

  @Get('balance-transactions')
  @ApiOperation({ summary: 'Lançamentos do usuário para cálculo de saldos' })
  @ApiOkResponse({ type: BalanceTransactionResponseDto, isArray: true })
  balanceTransactions(@CurrentUserId() userId: string) {
    return this.accounts.listBalanceTransactions(userId);
  }

  @Get('page')
  @ApiOperation({
    summary: 'Lista contas com paginação sem alterar a rota legada',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: 'integer',
    minimum: 0,
    maximum: Math.floor(Number.MAX_SAFE_INTEGER / 100),
    default: 0,
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 25,
  })
  @ApiQuery({ name: 'active', required: false, enum: ['true', 'false'] })
  @ApiOkResponse({ type: AccountPageDto })
  listPage(
    @CurrentUserId() userId: string,
    @Query() query: AccountsPageQueryDto,
  ) {
    return this.accounts.listPage(userId, query, query.active === 'true');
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
