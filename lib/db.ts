import { Pool } from "pg";

const globalForDb = globalThis as unknown as { pool?: Pool };

// The bot owns the schema. The dashboard only reads and writes rows.
export const pool = (globalForDb.pool ??= new Pool({ connectionString: process.env.DATABASE_URL, max: 3 }));

export async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

export const exists = async (sql: string, params: unknown[]) => (await rows(sql, params)).length > 0;
