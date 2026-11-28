export type SqlRow = Record<string, unknown>;

export type QueryResult<T extends SqlRow = SqlRow> = {
  rows: T[];
  rowCount: number | null;
};

export type UserTransaction = <T>(
  userId: string,
  callback: (client: import('pg').PoolClient) => Promise<T>,
) => Promise<T>;
