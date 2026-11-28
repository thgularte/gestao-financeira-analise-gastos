export type ProfileRow = {
  id: string;
  user_id: string;
  name: string;
  currency_code: string;
  timezone: string;
};

export function mapProfile(row: ProfileRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    currencyCode: row.currency_code,
    timezone: row.timezone,
  };
}
