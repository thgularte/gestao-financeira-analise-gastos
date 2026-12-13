import { ConfigService } from '@nestjs/config';
import { CommitOutcomeUnknownError, DatabaseService } from './database.service';

let mockPool: Record<string, jest.Mock>;

jest.mock('pg', () => ({
  Pool: jest.fn(() => mockPool),
  types: { setTypeParser: jest.fn() },
}));

describe('DatabaseService commit outcome', () => {
  it('marks a failed COMMIT as unknown, discards the client and does not claim rollback', async () => {
    const calls: string[] = [];
    const commitError = new Error('connection dropped during commit');
    const client = {
      query: jest.fn((sql: string) => {
        calls.push(sql);
        if (sql === 'COMMIT') return Promise.reject(commitError);
        return Promise.resolve({ rows: [], rowCount: 0 });
      }),
      release: jest.fn(),
    };
    mockPool = {
      connect: jest.fn(() => Promise.resolve(client)),
      end: jest.fn(),
      on: jest.fn(),
      query: jest.fn(),
    };
    const config = {
      get: jest.fn((_key: string, fallback?: string) => fallback ?? 'false'),
      getOrThrow: jest.fn(
        (key: string) =>
          ({
            DATABASE_HOST: 'localhost',
            DATABASE_NAME: 'db_finance_app_teste',
            DATABASE_USER: 'test',
          })[key],
      ),
    } as unknown as ConfigService;
    const database = new DatabaseService(config);

    await expect(
      database.withUserTransaction('00000000-0000-4000-8000-000000000001', () =>
        Promise.resolve('done'),
      ),
    ).rejects.toBeInstanceOf(CommitOutcomeUnknownError);

    expect(calls).toEqual([
      'BEGIN',
      "SELECT set_config('app.user_id', $1, true)",
      'COMMIT',
    ]);
    expect(client.release).toHaveBeenCalledWith(commitError);
    expect(calls).not.toContain('ROLLBACK');
  });
});
