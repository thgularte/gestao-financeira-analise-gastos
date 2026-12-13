import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUserEmail } from '../common/decorators/current-user-email.decorator';
import { CurrentUserId } from '../common/decorators/current-user-id.decorator';
import { Public } from '../common/decorators/public.decorator';
import {
  SignUpResponseDto,
  TokenResponseDto,
  UserResponseDto,
} from '../common/openapi/phase1-response.dto';
import { ApiCommonErrors } from '../common/openapi/api-common-errors.decorator';
import { AuthService } from './auth.service';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { RefreshDto, SignInDto, SignOutDto, SignUpDto } from './dto/auth.dto';

@ApiTags('auth')
@ApiCommonErrors()
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('sign-up')
  @Public()
  @ApiOperation({ summary: 'Cria usuário em public.app_users' })
  @ApiCreatedResponse({ type: SignUpResponseDto })
  signUp(@Body() dto: SignUpDto) {
    return this.auth.signUp(dto);
  }

  @Post('sign-in')
  @Public()
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Autentica por e-mail e senha e emite tokens' })
  @ApiOkResponse({ type: TokenResponseDto })
  signIn(@Body() dto: SignInDto) {
    return this.auth.signIn(dto);
  }

  @Post('refresh')
  @Public()
  @UseGuards(AuthRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotaciona um refresh token de uso único' })
  @ApiOkResponse({ type: TokenResponseDto })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Post('sign-out')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoga o refresh token da sessão atual' })
  @ApiNoContentResponse()
  async signOut(
    @CurrentUserId() userId: string,
    @Body() dto: SignOutDto,
  ): Promise<void> {
    await this.auth.signOut(userId, dto.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retorna a identidade autenticada pelo JWT' })
  @ApiOkResponse({ type: UserResponseDto })
  me(@CurrentUserId() userId: string, @CurrentUserEmail() email: string) {
    return this.auth.me(userId, email);
  }
}
