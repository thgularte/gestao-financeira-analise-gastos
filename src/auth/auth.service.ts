import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { DatabaseService } from '../common/database/database.service';
import { SignInDto, SignUpDto } from './dto/auth.dto';

type AuthUserRow = { id: string; email: string; password_hash: string | null };
type SignupUserRow = { id: string; email: string };
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly database: DatabaseService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async signUp(dto: SignUpDto) {
    const email = dto.email.trim().toLowerCase();
    const hash = await bcrypt.hash(dto.password, 10);
    const result = await this.database.query<SignupUserRow>(
      `INSERT INTO public.app_users (id, email, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, statement_timestamp(), statement_timestamp())
       RETURNING id, email`,
      [randomUUID(), email, hash],
    );
    return { user: { id: result.rows[0].id, email: result.rows[0].email } };
  }

  async signIn(dto: SignInDto) {
    const result = await this.database.query<AuthUserRow>(
      `SELECT id, email, password_hash
       FROM public.app_users WHERE lower(email) = lower($1) LIMIT 1`,
      [dto.email.trim()],
    );
    const user = result.rows[0];
    const valid = user?.password_hash
      ? await bcrypt.compare(dto.password, user.password_hash)
      : false;
    if (!user || !valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha inválidos.',
      });
    }
    return this.issueSession(user);
  }

  async refresh(rawToken: string) {
    const tokenHash = this.hashToken(rawToken);
    const nextRaw = randomBytes(32).toString('base64url');
    const nextHash = this.hashToken(nextRaw);
    const nextExpiresAt = new Date(Date.now() + REFRESH_TTL_MS);

    const outcome = await this.database.query(
      `SELECT id, user_id, family_id, expires_at, revoked_at
       FROM public.api_refresh_tokens WHERE token_hash = $1`,
      [tokenHash],
    );
    const session = outcome.rows[0] as
      | {
          id: string;
          user_id: string;
          family_id: string;
          expires_at: Date;
          revoked_at: Date | null;
        }
      | undefined;
    if (!session) throw this.invalidRefresh();

    const rotated = await this.database.withUserTransaction(
      session.user_id,
      async (client) => {
        const locked = await client.query(
          `SELECT id, user_id, family_id, expires_at, revoked_at
           FROM public.api_refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
          [tokenHash],
        );
        const current = locked.rows[0] as typeof session | undefined;
        if (
          !current ||
          current.revoked_at ||
          new Date(current.expires_at).getTime() <= Date.now()
        ) {
          if (current?.family_id) {
            await client.query(
              `UPDATE public.api_refresh_tokens SET revoked_at = COALESCE(revoked_at, statement_timestamp())
               WHERE user_id = $1 AND family_id = $2`,
              [session.user_id, current.family_id],
            );
          }
          return null;
        }
        const userResult = await client.query<AuthUserRow>(
          'SELECT id, email, NULL::text AS password_hash FROM public.app_users WHERE id = $1',
          [session.user_id],
        );
        const user = userResult.rows[0];
        if (!user) return null;
        await client.query(
          `INSERT INTO public.api_refresh_tokens (user_id, family_id, token_hash, expires_at)
           VALUES ($1, $2, $3, $4)`,
          [session.user_id, current.family_id, nextHash, nextExpiresAt],
        );
        await client.query(
          `UPDATE public.api_refresh_tokens SET revoked_at = statement_timestamp(), replaced_by_hash = $2
           WHERE id = $1`,
          [current.id, nextHash],
        );
        return user;
      },
    );
    if (!rotated) throw this.invalidRefresh();
    const issued = await this.createAccessToken(rotated);
    return {
      user: { id: rotated.id, email: rotated.email },
      accessToken: issued.token,
      refreshToken: nextRaw,
      expiresAt: issued.expiresAt,
    };
  }

  async signOut(userId: string, rawToken: string) {
    const hash = this.hashToken(rawToken);
    await this.database.withUserTransaction(userId, async (client) => {
      await client.query(
        `UPDATE public.api_refresh_tokens SET revoked_at = COALESCE(revoked_at, statement_timestamp())
         WHERE user_id = $1 AND token_hash = $2`,
        [userId, hash],
      );
    });
  }

  me(userId: string, email: string) {
    return { id: userId, email };
  }

  private async issueSession(user: AuthUserRow) {
    const familyId = randomUUID();
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshExpiresAt = new Date(Date.now() + REFRESH_TTL_MS);
    await this.database.query(
      `INSERT INTO public.api_refresh_tokens (user_id, family_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [user.id, familyId, this.hashToken(refreshToken), refreshExpiresAt],
    );
    const access = await this.createAccessToken(user);
    return {
      user: { id: user.id, email: user.email },
      accessToken: access.token,
      refreshToken,
      expiresAt: access.expiresAt,
    };
  }

  private async createAccessToken(user: Pick<AuthUserRow, 'id' | 'email'>) {
    const token = await this.jwt.signAsync(
      { sub: user.id, email: user.email },
      {
        secret: this.config.getOrThrow('JWT_SECRET'),
        expiresIn: ACCESS_TTL_SECONDS,
      },
    );
    return {
      token,
      expiresAt: new Date(Date.now() + ACCESS_TTL_SECONDS * 1000).toISOString(),
    };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private invalidRefresh() {
    return new UnauthorizedException({
      code: 'INVALID_REFRESH_TOKEN',
      message: 'Refresh token inválido, expirado ou revogado.',
    });
  }
}
