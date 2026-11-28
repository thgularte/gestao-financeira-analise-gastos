export type IncomeSourceRow = {
  id: string;
  user_id: string;
  name: string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};

export function mapIncomeSource(row: IncomeSourceRow) {
  const timestamp = (value: Date | string | null) =>
    value === null ? null : new Date(value).toISOString();
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    isActive: row.is_active,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    archivedAt: timestamp(row.archived_at),
  };
}
