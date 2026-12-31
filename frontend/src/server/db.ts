import "server-only";

type Row = Record<string, unknown>;
type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

const SCHEMA = [
  `create table if not exists links (
    id uuid primary key default gen_random_uuid(),
    client_hash bytea not null unique check (octet_length(client_hash) = 32),
    owner_hash bytea not null unique check (octet_length(owner_hash) = 32),
    title text not null check (char_length(title) <= 200),
    questions jsonb not null,
    sketch_ids text[] not null default '{}',
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
  )`,
  `create table if not exists answers (
    link_id uuid primary key references links(id) on delete cascade,
    answers jsonb not null,
    call_requested boolean not null default false,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists usage (
    day date not null,
    bucket text not null,
    count integer not null default 0,
    primary key (day, bucket)
  )`,
];

let connection: Promise<Query> | null = null;

export const hasDatabase = () =>
  Boolean(process.env.DATABASE_URL) || Boolean(process.env.LOCAL_DATABASE);

async function connect(): Promise<Query> {
  let query: Query;
  if (process.env.DATABASE_URL) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(process.env.DATABASE_URL);
    query = (text, params = []) => sql.query(text, params) as Promise<Row[]>;
  } else if (process.env.LOCAL_DATABASE) {
    // A real Postgres inside this process, for trying the app without an account.
    // It is a development package and stays out of what gets published.
    const { PGlite } = await import(
      /* turbopackIgnore: true */ /* webpackIgnore: true */ "@electric-sql/pglite"
    );
    const db = new PGlite(process.env.LOCAL_DATABASE);
    query = async (text, params = []) => (await db.query<Row>(text, params)).rows;
  } else {
    throw new Error("No database");
  }
  for (const statement of SCHEMA) {
    // Two servers starting together can both try to create a table.
    await query(statement).catch(() => query(statement));
  }
  return query;
}

/** Values always travel as parameters, never inside the text of a query. */
export async function query(text: string, params: unknown[] = []): Promise<Row[]> {
  connection ??= connect();
  const mine = connection;
  let run: Query;
  try {
    run = await mine;
  } catch (error) {
    // Try afresh next time instead of keeping a failed connection.
    if (connection === mine) connection = null;
    throw error;
  }
  return run(text, params);
}
