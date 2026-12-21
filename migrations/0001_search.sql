-- Versioned immutable search snapshots. An active pointer is changed only after import validation.
CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY, law_date TEXT NOT NULL, pdf_date TEXT NOT NULL,
  document_count INTEGER NOT NULL, synonyms_json TEXT NOT NULL, warnings_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS active_snapshot (singleton INTEGER PRIMARY KEY CHECK (singleton=1), snapshot_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS documents (
  rowid INTEGER PRIMARY KEY,
  snapshot_id TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL,
  source_name TEXT NOT NULL, ref TEXT NOT NULL, title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '', search_text TEXT NOT NULL DEFAULT '',
  search_title TEXT NOT NULL DEFAULT '', search_keywords TEXT NOT NULL DEFAULT '',
  source_url TEXT, source_date TEXT, section TEXT, note TEXT,
  UNIQUE(snapshot_id,id)
);
CREATE INDEX IF NOT EXISTS documents_snapshot_kind ON documents(snapshot_id,kind);
CREATE VIRTUAL TABLE IF NOT EXISTS document_fts USING fts5(search_text, tokenize='trigram');
