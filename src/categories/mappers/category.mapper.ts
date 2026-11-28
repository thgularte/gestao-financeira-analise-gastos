export type CategoryRow = {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  archived_at: Date | string | null;
};

function timestamp(value: Date | string | null) {
  return value === null ? null : new Date(value).toISOString();
}

export function mapCategory(row: CategoryRow) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    isActive: row.is_active,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    archivedAt: timestamp(row.archived_at),
  };
}
