import { mkdir, open } from '@freddie/freddie-runtime/fs-promises'
import { dirname, resolve } from '@freddie/freddie-runtime/path'

export const SESSION_QUERY_SQLITE_SCHEMA_VERSION = 8

export const SESSION_QUERY_SQLITE_APPLICATION_ID = 0x44534851

const DERIVED_USER_TABLES = new Set([
  'search_state',
  'persisted_sessions',
  'persisted_docs',
  'persisted_docs_data',
  'persisted_docs_idx',
  'persisted_docs_content',
  'persisted_docs_docsize',
  'persisted_docs_config',
])

async function createDatabaseFile(path) {
  try {
    const handle = await open(path, 'wx', 0o600)
    await handle.close()
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
}

export async function openSearchDatabase(path, journalMode) {
  const actual = path === ':memory:' ? path : resolve(path)
  if (actual !== ':memory:') {
    await mkdir(dirname(actual), { recursive: true, mode: 0o700 })
    await createDatabaseFile(actual)
  }
  const { DatabaseSync } = await import('@freddie/freddie-runtime/sqlite')
  const db = wrapDatabase(new DatabaseSync(actual))
  try {
    const applicationId = await db.scalar('PRAGMA application_id')
    const version = await db.scalar('PRAGMA user_version')
    const userTables = await listUserTables(db)
    if (applicationId !== 0 && applicationId !== SESSION_QUERY_SQLITE_APPLICATION_ID) {
      throw new Error(`session-search database at "${actual}" belongs to another application`)
    }
    if (applicationId === 0 && userTables.length > 0) {
      throw new Error(`session-search database at "${actual}" is not an empty or recognized derived index`)
    }
    if (applicationId === SESSION_QUERY_SQLITE_APPLICATION_ID) {
      assertDerivedUserTables(actual, userTables)
      if (version !== SESSION_QUERY_SQLITE_SCHEMA_VERSION) await resetDerivedSchema(db, userTables)
    }
    await db.exec(`PRAGMA journal_mode = ${journalMode.toUpperCase()}`)
    await ensurePersistentSchema(db)
    await ensureTemporarySchema(db)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

function wrapDatabase(database) {
  return {
    async exec(sql) {
      database.exec(sql)
    },
    async run(sql, ...params) {
      database.prepare(sql).run(...params)
    },
    async all(sql, ...params) {
      return database.prepare(sql).all(...params)
    },
    async get(sql, ...params) {
      return database.prepare(sql).get(...params)
    },
    async scalar(sql, ...params) {
      const row = database.prepare(sql).get(...params)
      return row === undefined ? undefined : Object.values(row)[0]
    },
    close() {
      database.close()
    },
  }
}

async function listUserTables(db) {
  const rows = await db.all(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' ORDER BY name",
  )
  return rows.map(row => row.name)
}

function assertDerivedUserTables(path, userTables) {
  const unknownTables = userTables.filter(name => !DERIVED_USER_TABLES.has(name))
  if (unknownTables.length > 0) {
    throw new Error(
      `session-search database at "${path}" has unrecognized user tables: ${unknownTables.join(', ')}`,
    )
  }
}

async function resetDerivedSchema(db, userTables) {
  for (const name of userTables) {
    await db.exec(`DROP TABLE IF EXISTS ${quoteIdentifier(name)}`)
  }
  await db.exec('PRAGMA user_version = 0')
}

async function ensurePersistentSchema(db) {
  await db.exec(`PRAGMA application_id = ${SESSION_QUERY_SQLITE_APPLICATION_ID}`)
  await db.exec(`
    CREATE TABLE IF NOT EXISTS search_state (
      singleton         INTEGER PRIMARY KEY CHECK (singleton = 1),
      global_generation INTEGER NOT NULL
    ) STRICT
  `)
  await db.exec('INSERT OR IGNORE INTO search_state (singleton, global_generation) VALUES (1, 0)')
  await db.exec(`
    CREATE TABLE IF NOT EXISTS persisted_sessions (
      id             TEXT PRIMARY KEY,
      version        INTEGER NOT NULL,
      created_at     INTEGER NOT NULL,
      cwd            TEXT,
      parent_session TEXT,
      seed_length    INTEGER,
      delegation_depth INTEGER,
      agent_preset  TEXT,
      revision       TEXT NOT NULL,
      generation     INTEGER NOT NULL
    ) STRICT
  `)
  await db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS persisted_docs USING fts5(
      text,
      session_id UNINDEXED,
      seq UNINDEXED,
      type UNINDEXED,
      time UNINDEXED,
      surface UNINDEXED,
      codepoint_length UNINDEXED,
      tokenize = 'unicode61'
    )
  `)
  await db.exec(`PRAGMA user_version = ${SESSION_QUERY_SQLITE_SCHEMA_VERSION}`)
}

async function ensureTemporarySchema(db) {
  await db.exec(`
    CREATE TEMP TABLE IF NOT EXISTS live_sessions (
      id             TEXT PRIMARY KEY,
      version        INTEGER NOT NULL,
      created_at     INTEGER NOT NULL,
      cwd            TEXT,
      parent_session TEXT,
      seed_length    INTEGER,
      delegation_depth INTEGER,
      agent_preset  TEXT,
      fingerprint    TEXT NOT NULL,
      persisted      INTEGER NOT NULL CHECK (persisted IN (0, 1)),
      generation     INTEGER NOT NULL
    ) STRICT
  `)
  await db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS temp.live_docs USING fts5(
      text,
      session_id UNINDEXED,
      seq UNINDEXED,
      type UNINDEXED,
      time UNINDEXED,
      surface UNINDEXED,
      codepoint_length UNINDEXED,
      tokenize = 'unicode61'
    )
  `)
}

function quoteIdentifier(value) {
  return `"${value.replaceAll('"', '""')}"`
}
