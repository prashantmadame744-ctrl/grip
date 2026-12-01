import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DEFAULT_DB_PATH = path.join(DATA_DIR, 'grip_ai.db');

let dbInstance: Database.Database | null = null;

export function getDatabase(dbPath: string = DEFAULT_DB_PATH): Database.Database {
  if (dbPath === DEFAULT_DB_PATH && dbInstance) {
    return dbInstance;
  }

  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }

  initializeSchema(db);

  if (dbPath === DEFAULT_DB_PATH) {
    dbInstance = db;
  }
  return db;
}

export function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL UNIQUE,
      head_officer TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      sla_days INTEGER NOT NULL DEFAULT 7,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      department_id INTEGER NOT NULL,
      state TEXT NOT NULL,
      district TEXT NOT NULL,
      ward TEXT NOT NULL,
      locality TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      priority TEXT NOT NULL DEFAULT 'Medium',
      submitted_by TEXT NOT NULL DEFAULT 'Anonymous Citizen',
      is_anonymous INTEGER NOT NULL DEFAULT 1,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL,
      resolved_at TEXT,
      ai_category TEXT NOT NULL,
      ai_department TEXT NOT NULL,
      ai_priority TEXT NOT NULL,
      ai_keywords_json TEXT NOT NULL DEFAULT '[]',
      ai_extracted_location TEXT,
      embedding_json TEXT NOT NULL DEFAULT '[]',
      repeat_classification TEXT NOT NULL DEFAULT 'new_unrelated',
      repeat_explanation TEXT NOT NULL DEFAULT '',
      related_complaint_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE INDEX IF NOT EXISTS idx_complaints_category ON complaints(category);
    CREATE INDEX IF NOT EXISTS idx_complaints_ward ON complaints(ward);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_submitted_at ON complaints(submitted_at);

    CREATE TABLE IF NOT EXISTS complaint_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      remarks TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS issue_clusters (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      department_id INTEGER NOT NULL,
      dominant_ward TEXT NOT NULL,
      common_localities_json TEXT NOT NULL DEFAULT '[]',
      complaint_count INTEGER NOT NULL DEFAULT 0,
      open_count INTEGER NOT NULL DEFAULT 0,
      resolved_count INTEGER NOT NULL DEFAULT 0,
      recurring_after_resolution_count INTEGER NOT NULL DEFAULT 0,
      avg_similarity REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active',
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS cluster_complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cluster_id TEXT NOT NULL,
      complaint_id TEXT NOT NULL,
      similarity_score REAL NOT NULL,
      grouping_reason TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(cluster_id, complaint_id),
      FOREIGN KEY (cluster_id) REFERENCES issue_clusters(id) ON DELETE CASCADE,
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS root_cause_hypotheses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cluster_id TEXT NOT NULL UNIQUE,
      hypothesis_text TEXT NOT NULL,
      suggested_investigation TEXT NOT NULL,
      evidence_json TEXT NOT NULL,
      evidence_strength TEXT NOT NULL,
      confidence_score REAL NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'unverified_hypothesis',
      verified_by TEXT,
      verified_at TEXT,
      officer_notes TEXT,
      verification_history_json TEXT NOT NULL DEFAULT '[]',
      analysis_engine TEXT NOT NULL DEFAULT 'Local Semantic NLP Engine',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (cluster_id) REFERENCES issue_clusters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS preventive_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cluster_id TEXT NOT NULL,
      hypothesis_id INTEGER,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      supporting_evidence TEXT NOT NULL,
      department_id INTEGER NOT NULL,
      assigned_officer TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'High',
      status TEXT NOT NULL DEFAULT 'proposed',
      expected_outcome TEXT NOT NULL,
      intervention_details TEXT,
      deadline TEXT NOT NULL,
      approved_by TEXT,
      approved_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (cluster_id) REFERENCES issue_clusters(id) ON DELETE CASCADE,
      FOREIGN KEY (hypothesis_id) REFERENCES root_cause_hypotheses(id) ON DELETE SET NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS action_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action_id INTEGER NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (action_id) REFERENCES preventive_actions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS complaint_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      issue_resolved_confirm INTEGER NOT NULL DEFAULT 1,
      comment TEXT NOT NULL,
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (complaint_id) REFERENCES complaints(id) ON DELETE CASCADE
    );
  `);
}

export function generateComplaintId(db: Database.Database): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare(`SELECT COUNT(*) as cnt FROM complaints`)
    .get() as { cnt: number };
  let seq = (row?.cnt ?? 0) + 1001;
  while (true) {
    const candidate = `GRIP-${year}-${String(seq).padStart(5, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM complaints WHERE id = ?`).get(candidate);
    if (!exists) return candidate;
    seq += 1;
  }
}
