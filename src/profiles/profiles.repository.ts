import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../common/database/database.service';
import { mapProfile, ProfileRow } from './mappers/profile.mapper';

@Injectable()
export class ProfilesRepository {
  constructor(private readonly database: DatabaseService) {}

  async findCurrent(userId: string) {
    return this.database.withUserTransaction(userId, async (client) => {
      const result = await client.query<ProfileRow>(
        `SELECT id,user_id,name,currency_code,timezone FROM public.profiles
         WHERE user_id = $1 LIMIT 1`,
        [userId],
      );
      return result.rows[0] ? mapProfile(result.rows[0]) : null;
    });
  }

  async createIfMissing(userId: string, name: string) {
    return this.database.withUserTransaction(
      userId,
      async (client: PoolClient) => {
        const inserted = await client.query<ProfileRow>(
          `INSERT INTO public.profiles (user_id,name)
         VALUES ($1,$2)
         ON CONFLICT (user_id) DO NOTHING
         RETURNING id,user_id,name,currency_code,timezone`,
          [userId, name.trim()],
        );
        if (inserted.rows[0]) return mapProfile(inserted.rows[0]);
        const existing = await client.query<ProfileRow>(
          `SELECT id,user_id,name,currency_code,timezone FROM public.profiles
         WHERE user_id = $1 LIMIT 1`,
          [userId],
        );
        return mapProfile(existing.rows[0]);
      },
    );
  }
}
