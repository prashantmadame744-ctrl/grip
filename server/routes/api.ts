import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  PRIORITY_LEVELS,
  type ActionStatus,
  type ComplaintCategory,
  type ComplaintStatus,
  type DemoOfficerSession,
  type PriorityLevel,
  type RootCauseEvidence,
  type VerificationHistoryEntry,
  type VerificationStatus,
} from '../../src/types/grip.ts';
import { CATEGORY_TO_DEPARTMENT, classifyComplaint } from '../ai/classification.ts';
import {
  buildPreventiveRecommendation,
  computePreventionMonitoring,
  rebuildIssueClusters,
} from '../ai/clusteringAndRootCause.ts';
import { generateGeminiInvestigationBrief } from '../ai/geminiEnhancer.ts';
import { detectRepeatIncident, type RepeatDetectionInput } from '../ai/repeatDetection.ts';
import {
  type ComparableComplaint,
  findSimilarComplaints,
  generateEmbedding,
} from '../ai/similarity.ts';
import { generateComplaintId } from '../database/db.ts';
import { seedDatabaseIfEmpty } from '../database/seed.ts';

interface OfficerRequest extends Request {
  officer?: DemoOfficerSession;
}

const DEMO_OFFICER_PRESETS: Record<
  DemoOfficerSession['role'],
  { defaultName: string; defaultDept: string }
> = {
  'Municipal Commissioner': {
    defaultName: 'IAS Ananya Sharma',
    defaultDept: 'Municipal Commissioner Office',
  },
  'Ward Nodal Officer': {
    defaultName: 'Shri Sanjay Deshpande',
    defaultDept: 'Ward Coordination Cell',
  },
  'Department Engineer': {
    defaultName: 'Er. Rajesh Kulkarni',
    defaultDept: 'Water Supply & Pipeline Engineering Dept',
  },
};

const VALID_ACTION_STATUSES: ActionStatus[] = [
  'proposed',
  'approved',
  'in_progress',
  'completed',
  'cancelled',
];

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function createApiRouter(db: Database.Database): express.Router {
  const router = express.Router();
  const activeSessions = new Map<string, { session: DemoOfficerSession; expiresAt: number }>();

  function requireOfficerAuth(req: OfficerRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Officer demo sign-in required for this action. Sign in via the Officer Demo Access panel.',
      });
      return;
    }
    const token = authHeader.slice(7).trim();
    const record = activeSessions.get(token);
    if (!record || record.expiresAt < Date.now()) {
      if (record) activeSessions.delete(token);
      res.status(401).json({
        error: 'Officer demo session expired or invalid. Please sign in again.',
      });
      return;
    }
    req.officer = record.session;
    next();
  }

  // =========================================================================
  // AUTH (Explicitly Non-Production Hackathon Demo Authentication)
  // =========================================================================
  router.post('/auth/demo-login', (req: Request, res: Response) => {
    const roleInput = String(req.body?.role ?? 'Municipal Commissioner') as DemoOfficerSession['role'];
    const preset = DEMO_OFFICER_PRESETS[roleInput] ?? DEMO_OFFICER_PRESETS['Municipal Commissioner'];
    const role: DemoOfficerSession['role'] = DEMO_OFFICER_PRESETS[roleInput]
      ? roleInput
      : 'Municipal Commissioner';

    const customName =
      typeof req.body?.officer_name === 'string' && req.body.officer_name.trim().length >= 2
        ? req.body.officer_name.trim().slice(0, 80)
        : preset.defaultName;

    const customDept =
      typeof req.body?.department === 'string' && req.body.department.trim().length >= 2
        ? req.body.department.trim().slice(0, 100)
        : preset.defaultDept;

    const token = crypto.randomBytes(32).toString('hex');
    const session: DemoOfficerSession = {
      token,
      officer_name: customName,
      role,
      department: customDept,
      demo_notice: 'Demo Authentication (Non-Production Hackathon Mode)',
    };

    activeSessions.set(token, {
      session,
      expiresAt: Date.now() + 12 * 60 * 60 * 1000,
    });

    res.json(session);
  });

  router.get('/auth/session', requireOfficerAuth, (req: OfficerRequest, res: Response) => {
    res.json(req.officer);
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      activeSessions.delete(authHeader.slice(7).trim());
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // METADATA & DEPARTMENTS
  // =========================================================================
  router.get('/health', (_req: Request, res: Response) => {
    const count = (db.prepare(`SELECT COUNT(*) as cnt FROM complaints`).get() as { cnt: number }).cnt;
    res.json({
      status: 'ok',
      complaints_stored: count,
      gemini_configured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
    });
  });

  router.get('/departments', (_req: Request, res: Response) => {
    const rows = db.prepare(`SELECT * FROM departments ORDER BY name ASC`).all();
    res.json(rows);
  });

  router.get('/wards', (_req: Request, res: Response) => {
    const rows = db
      .prepare(`SELECT DISTINCT ward FROM complaints ORDER BY ward ASC`)
      .all() as Array<{ ward: string }>;
    res.json(rows.map((r) => r.ward));
  });

  // =========================================================================
  // MODULE 1 LIVE CLASSIFICATION PREVIEW
  // =========================================================================
  router.post('/ai/classify-preview', (req: Request, res: Response) => {
    const title = String(req.body?.title ?? '').trim().slice(0, 200);
    const description = String(req.body?.description ?? '').trim().slice(0, 3000);
    if (!title && !description) {
      res.status(400).json({ error: 'Provide title or description for AI classification.' });
      return;
    }
    const result = classifyComplaint(title, description);
    res.json(result);
  });

  // =========================================================================
  // COMPLAINTS — SUBMIT, LIST, FILTER, TRACK, STATUS UPDATE, SIMILARITY
  // =========================================================================
  router.post('/complaints', (req: Request, res: Response) => {
    const title = String(req.body?.title ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const state = String(req.body?.state ?? '').trim();
    const district = String(req.body?.district ?? '').trim();
    const ward = String(req.body?.ward ?? '').trim();
    const locality = String(req.body?.locality ?? '').trim();
    const requestedCategory = String(req.body?.category ?? '').trim();
    const requestedDeptId = req.body?.department_id ? Number(req.body.department_id) : null;
    const isAnonymous = req.body?.is_anonymous === false ? 0 : 1;
    const submittedBy =
      !isAnonymous && typeof req.body?.submitted_by === 'string' && req.body.submitted_by.trim()
        ? req.body.submitted_by.trim().slice(0, 80)
        : 'Anonymous Citizen';

    if (title.length < 5 || title.length > 200) {
      res.status(400).json({ error: 'Complaint title must be between 5 and 200 characters.' });
      return;
    }
    if (description.length < 12 || description.length > 3000) {
      res.status(400).json({ error: 'Complaint description must be between 12 and 3000 characters.' });
      return;
    }
    if (!state || !district || !ward || !locality) {
      res.status(400).json({ error: 'State, district, ward, and locality are required.' });
      return;
    }

    // Module 1: Intelligent Complaint Classification
    const aiClass = classifyComplaint(title, description, requestedCategory);
    const finalCategory: ComplaintCategory = (COMPLAINT_CATEGORIES as readonly string[]).includes(
      requestedCategory
    )
      ? (requestedCategory as ComplaintCategory)
      : aiClass.category;

    let departmentId = requestedDeptId;
    if (departmentId) {
      const deptExists = db
        .prepare(`SELECT id FROM departments WHERE id = ?`)
        .get(departmentId) as { id: number } | undefined;
      if (!deptExists) departmentId = null;
    }
    if (!departmentId) {
      const targetDeptName = CATEGORY_TO_DEPARTMENT[finalCategory] ?? aiClass.department;
      const deptRow = db
        .prepare(`SELECT id FROM departments WHERE name = ?`)
        .get(targetDeptName) as { id: number } | undefined;
      if (deptRow) {
        departmentId = deptRow.id;
      } else {
        const fallbackDept = db.prepare(`SELECT id FROM departments LIMIT 1`).get() as { id: number };
        departmentId = fallbackDept.id;
      }
    }

    const submittedAt =
      typeof req.body?.submitted_at === 'string' && !Number.isNaN(Date.parse(req.body.submitted_at))
        ? new Date(req.body.submitted_at).toISOString()
        : new Date().toISOString();

    const complaintId = generateComplaintId(db);
    const embedding = generateEmbedding(`${title}. ${description}`);

    // Load historical complaints for Module 2 & 3 analysis
    const historicalRows = db
      .prepare(
        `SELECT id, title, description, category, ward, locality, status,
                submitted_at, resolved_at, embedding_json, submitted_by, is_anonymous
         FROM complaints`
      )
      .all() as Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      ward: string;
      locality: string;
      status: string;
      submitted_at: string;
      resolved_at: string | null;
      embedding_json: string;
      submitted_by: string;
      is_anonymous: number;
    }>;

    const historical: RepeatDetectionInput[] = historicalRows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      ward: r.ward,
      locality: r.locality,
      status: r.status,
      submitted_at: r.submitted_at,
      resolved_at: r.resolved_at,
      embedding: safeJsonParse<number[]>(r.embedding_json, []),
      submitted_by: r.submitted_by,
      is_anonymous: r.is_anonymous,
    }));

    const currentInput: RepeatDetectionInput = {
      id: complaintId,
      title,
      description,
      category: finalCategory,
      ward,
      locality,
      status: 'Open',
      submitted_at: submittedAt,
      resolved_at: null,
      embedding,
      submitted_by: submittedBy,
      is_anonymous: isAnonymous,
    };

    const repeatResult = detectRepeatIncident(currentInput, historical, 0.45);

    const insertTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO complaints (
          id, title, description, category, department_id, state, district, ward, locality,
          status, priority, submitted_by, is_anonymous, is_synthetic, submitted_at, resolved_at,
          ai_category, ai_department, ai_priority, ai_keywords_json, ai_extracted_location,
          embedding_json, repeat_classification, repeat_explanation, related_complaint_ids_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, 0, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      ).run(
        complaintId,
        title,
        description,
        finalCategory,
        departmentId,
        state,
        district,
        ward,
        locality,
        aiClass.priority,
        submittedBy,
        isAnonymous,
        submittedAt,
        aiClass.category,
        aiClass.department,
        aiClass.priority,
        JSON.stringify(aiClass.keywords),
        aiClass.extracted_location,
        JSON.stringify(embedding),
        repeatResult.classification,
        repeatResult.explanation,
        JSON.stringify(repeatResult.related_complaint_ids)
      );

      db.prepare(
        `INSERT INTO complaint_status_history (complaint_id, previous_status, new_status, updated_by, remarks)
         VALUES (?, NULL, 'Open', ?, ?)`
      ).run(
        complaintId,
        submittedBy,
        `Grievance submitted via Citizen Portal. AI classified as ${aiClass.category} (${aiClass.priority} priority).`
      );
    });

    insertTx();

    // Update issue clusters immediately so new complaint participates in root-cause intelligence
    rebuildIssueClusters(db, 0.45);

    const saved = db
      .prepare(
        `SELECT c.*, d.name as department_name
         FROM complaints c
         JOIN departments d ON d.id = c.department_id
         WHERE c.id = ?`
      )
      .get(complaintId) as Record<string, unknown>;

    res.status(201).json({
      complaint: formatComplaintRow(saved),
      ai_classification: aiClass,
      repeat_detection: {
        classification: repeatResult.classification,
        explanation: repeatResult.explanation,
        is_repeat_incident: repeatResult.is_repeat_incident,
        similar_matches: repeatResult.matches.slice(0, 5),
      },
    });
  });

  router.get('/complaints', (req: Request, res: Response) => {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (req.query.department_id && req.query.department_id !== 'all') {
      conditions.push('c.department_id = ?');
      params.push(Number(req.query.department_id));
    }
    if (req.query.category && req.query.category !== 'all') {
      conditions.push('c.category = ?');
      params.push(String(req.query.category));
    }
    if (req.query.ward && req.query.ward !== 'all') {
      conditions.push('c.ward = ?');
      params.push(String(req.query.ward));
    }
    if (req.query.status && req.query.status !== 'all') {
      conditions.push('c.status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.priority && req.query.priority !== 'all') {
      conditions.push('c.priority = ?');
      params.push(String(req.query.priority));
    }
    if (req.query.repeat_classification && req.query.repeat_classification !== 'all') {
      conditions.push('c.repeat_classification = ?');
      params.push(String(req.query.repeat_classification));
    }
    if (req.query.date_from) {
      conditions.push('c.submitted_at >= ?');
      params.push(String(req.query.date_from));
    }
    if (req.query.date_to) {
      conditions.push('c.submitted_at <= ?');
      params.push(`${String(req.query.date_to)}T23:59:59.999Z`);
    }
    if (req.query.search && String(req.query.search).trim()) {
      const q = `%${String(req.query.search).trim()}%`;
      conditions.push('(c.id LIKE ? OR c.title LIKE ? OR c.description LIKE ? OR c.locality LIKE ?)');
      params.push(q, q, q, q);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT c.*, d.name as department_name
         FROM complaints c
         JOIN departments d ON d.id = c.department_id
         ${whereClause}
         ORDER BY c.submitted_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json(rows.map(formatComplaintRow));
  });

  router.get('/complaints/track/:id', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '').trim().toUpperCase();
    const row = db
      .prepare(
        `SELECT c.*, d.name as department_name, d.head_officer, d.sla_days
         FROM complaints c
         JOIN departments d ON d.id = c.department_id
         WHERE UPPER(c.id) = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: `No grievance found with Complaint ID "${id}".` });
      return;
    }

    const history = db
      .prepare(
        `SELECT * FROM complaint_status_history WHERE complaint_id = ? ORDER BY created_at ASC, id ASC`
      )
      .all(row.id);

    const feedback = db
      .prepare(`SELECT * FROM complaint_feedback WHERE complaint_id = ? ORDER BY submitted_at DESC`)
      .all(row.id);

    const clusterLink = db
      .prepare(
        `SELECT cc.cluster_id, cc.similarity_score, cc.grouping_reason,
                ic.title as cluster_title, ic.complaint_count,
                h.verification_status
         FROM cluster_complaints cc
         JOIN issue_clusters ic ON ic.id = cc.cluster_id
         LEFT JOIN root_cause_hypotheses h ON h.cluster_id = ic.id
         WHERE cc.complaint_id = ?`
      )
      .get(row.id) as Record<string, unknown> | undefined;

    let preventiveActionSummary: Record<string, unknown> | null = null;
    if (clusterLink?.cluster_id) {
      preventiveActionSummary =
        (db
          .prepare(
            `SELECT id, title, status, deadline, completed_at, expected_outcome
             FROM preventive_actions
             WHERE cluster_id = ?
             ORDER BY created_at DESC LIMIT 1`
          )
          .get(clusterLink.cluster_id) as Record<string, unknown> | undefined) ?? null;
    }

    res.json({
      complaint: formatComplaintRow(row),
      department_sla_days: row.sla_days,
      department_head: row.head_officer,
      status_history: history,
      feedback,
      cluster_context: clusterLink ?? null,
      preventive_action: preventiveActionSummary,
    });
  });

  router.post('/complaints/:id/feedback', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '').trim().toUpperCase();
    const complaint = db
      .prepare(`SELECT id FROM complaints WHERE UPPER(id) = ?`)
      .get(id) as { id: string } | undefined;
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const rating = Number(req.body?.rating);
    const resolvedConfirm = req.body?.issue_resolved_confirm ? 1 : 0;
    const comment = String(req.body?.comment ?? '').trim().slice(0, 600);

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
      return;
    }
    if (comment.length < 3) {
      res.status(400).json({ error: 'Please include a short feedback note.' });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO complaint_feedback (complaint_id, rating, issue_resolved_confirm, comment)
         VALUES (?, ?, ?, ?)`
      )
      .run(complaint.id, rating, resolvedConfirm, comment);

    const saved = db
      .prepare(`SELECT * FROM complaint_feedback WHERE id = ?`)
      .get(result.lastInsertRowid);
    res.status(201).json(saved);
  });

  router.get('/complaints/:id/similar', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '').trim();
    const thresholdRaw = Number(req.query.threshold ?? 0.45);
    const threshold = Number.isFinite(thresholdRaw)
      ? Math.max(0.2, Math.min(0.95, thresholdRaw))
      : 0.45;

    const allRows = db
      .prepare(
        `SELECT id, title, description, category, ward, locality, status,
                submitted_at, resolved_at, embedding_json
         FROM complaints`
      )
      .all() as Array<{
      id: string;
      title: string;
      description: string;
      category: string;
      ward: string;
      locality: string;
      status: string;
      submitted_at: string;
      resolved_at: string | null;
      embedding_json: string;
    }>;

    const mapped: ComparableComplaint[] = allRows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      ward: r.ward,
      locality: r.locality,
      status: r.status,
      submitted_at: r.submitted_at,
      resolved_at: r.resolved_at,
      embedding: safeJsonParse<number[]>(r.embedding_json, []),
    }));

    const target = mapped.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const matches = findSimilarComplaints(target, mapped, threshold, 12);
    res.json({
      complaint_id: id,
      threshold,
      matches,
    });
  });

  router.patch(
    '/complaints/:id/status',
    requireOfficerAuth,
    (req: OfficerRequest, res: Response) => {
      const id = String(req.params.id ?? '').trim();
      const newStatus = String(req.body?.status ?? '').trim() as ComplaintStatus;
      const remarks = String(req.body?.remarks ?? '').trim().slice(0, 500);
      const newPriority = req.body?.priority ? String(req.body.priority).trim() : null;

      if (!(COMPLAINT_STATUSES as readonly string[]).includes(newStatus)) {
        res.status(400).json({ error: 'Invalid complaint status.' });
        return;
      }

      if (newPriority && !(PRIORITY_LEVELS as readonly string[]).includes(newPriority)) {
        res.status(400).json({ error: 'Invalid priority level.' });
        return;
      }

      const existing = db
        .prepare(`SELECT id, status, priority, resolved_at FROM complaints WHERE id = ?`)
        .get(id) as
        | { id: string; status: ComplaintStatus; priority: PriorityLevel; resolved_at: string | null }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }

      const resolvedAt =
        newStatus === 'Resolved' || newStatus === 'Closed'
          ? existing.resolved_at || new Date().toISOString()
          : null;

      const actor = `${req.officer!.officer_name} (${req.officer!.role})`;

      const tx = db.transaction(() => {
        db.prepare(
          `UPDATE complaints
           SET status = ?, priority = ?, resolved_at = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(newStatus, newPriority ?? existing.priority, resolvedAt, id);

        db.prepare(
          `INSERT INTO complaint_status_history (complaint_id, previous_status, new_status, updated_by, remarks)
           VALUES (?, ?, ?, ?, ?)`
        ).run(
          id,
          existing.status,
          newStatus,
          actor,
          remarks || `Status updated to ${newStatus} by ${actor}.`
        );
      });

      tx();
      rebuildIssueClusters(db, 0.45);

      const updated = db
        .prepare(
          `SELECT c.*, d.name as department_name
           FROM complaints c
           JOIN departments d ON d.id = c.department_id
           WHERE c.id = ?`
        )
        .get(id) as Record<string, unknown>;

      res.json(formatComplaintRow(updated));
    }
  );

  // =========================================================================
  // ANALYTICS OVERVIEW (Page 3 KPIs + Page 4 AI Intelligence Dashboard)
  // =========================================================================
  router.get('/analytics/overview', (_req: Request, res: Response) => {
    const totals = db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN status IN ('Open', 'Under Review', 'In Progress') THEN 1 ELSE 0 END) as open_cnt,
           SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved_cnt,
           SUM(CASE WHEN repeat_classification IN ('recurring_after_resolution', 'multi_citizen_incident') THEN 1 ELSE 0 END) as recurring_cnt,
           SUM(CASE WHEN is_synthetic = 1 THEN 1 ELSE 0 END) as synthetic_cnt,
           SUM(CASE WHEN is_synthetic = 0 THEN 1 ELSE 0 END) as live_cnt
         FROM complaints`
      )
      .get() as Record<string, number>;

    const clusterCnt = (
      db.prepare(`SELECT COUNT(*) as cnt FROM issue_clusters`).get() as { cnt: number }
    ).cnt;

    const actionStats = db
      .prepare(
        `SELECT
           SUM(CASE WHEN status IN ('proposed', 'approved', 'in_progress') THEN 1 ELSE 0 END) as pending_cnt,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_cnt
         FROM preventive_actions`
      )
      .get() as { pending_cnt: number | null; completed_cnt: number | null };

    const by_category = db
      .prepare(
        `SELECT category,
                COUNT(*) as total,
                SUM(CASE WHEN status IN ('Open', 'Under Review', 'In Progress') THEN 1 ELSE 0 END) as open,
                SUM(CASE WHEN repeat_classification IN ('recurring_after_resolution', 'multi_citizen_incident') THEN 1 ELSE 0 END) as recurring
         FROM complaints
         GROUP BY category
         ORDER BY total DESC`
      )
      .all();

    const by_ward = db
      .prepare(
        `SELECT ward,
                COUNT(*) as total,
                SUM(CASE WHEN status IN ('Open', 'Under Review', 'In Progress') THEN 1 ELSE 0 END) as open,
                SUM(CASE WHEN repeat_classification IN ('recurring_after_resolution', 'multi_citizen_incident') THEN 1 ELSE 0 END) as recurring
         FROM complaints
         GROUP BY ward
         ORDER BY total DESC`
      )
      .all();

    const by_department = db
      .prepare(
        `SELECT d.name as department,
                COUNT(c.id) as total,
                SUM(CASE WHEN c.status IN ('Open', 'Under Review', 'In Progress') THEN 1 ELSE 0 END) as open,
                SUM(CASE WHEN c.status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved,
                SUM(CASE WHEN c.repeat_classification IN ('recurring_after_resolution', 'multi_citizen_incident') THEN 1 ELSE 0 END) as recurring
         FROM departments d
         LEFT JOIN complaints c ON c.department_id = d.id
         GROUP BY d.id
         HAVING total > 0
         ORDER BY total DESC`
      )
      .all() as Array<{
      department: string;
      total: number;
      open: number;
      resolved: number;
      recurring: number;
    }>;

    // Weekly trend over the past 8 weeks
    const allDates = db
      .prepare(`SELECT submitted_at, status, repeat_classification FROM complaints ORDER BY submitted_at ASC`)
      .all() as Array<{ submitted_at: string; status: string; repeat_classification: string }>;

    const trends_over_time: Array<{
      week: string;
      total: number;
      recurring: number;
      resolved: number;
    }> = [];
    const nowMs = Date.now();
    for (let w = 8; w >= 1; w--) {
      const startMs = nowMs - w * 7 * 86400000;
      const endMs = nowMs - (w - 1) * 7 * 86400000;
      const labelDate = new Date(startMs);
      const label = labelDate.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
      const bucket = allDates.filter((d) => {
        const t = Date.parse(d.submitted_at);
        return t >= startMs && t < endMs;
      });
      trends_over_time.push({
        week: label,
        total: bucket.length,
        recurring: bucket.filter(
          (b) =>
            b.repeat_classification === 'recurring_after_resolution' ||
            b.repeat_classification === 'multi_citizen_incident'
        ).length,
        resolved: bucket.filter((b) => b.status === 'Resolved' || b.status === 'Closed').length,
      });
    }

    const repeatRaw = db
      .prepare(
        `SELECT repeat_classification, COUNT(*) as count
         FROM complaints
         GROUP BY repeat_classification`
      )
      .all() as Array<{ repeat_classification: string; count: number }>;

    const repeatLabels: Record<string, string> = {
      recurring_after_resolution: 'Recurring After Resolution',
      multi_citizen_incident: 'Multi-Citizen Same Incident',
      duplicate_submission: 'Duplicate Submission',
      new_unrelated: 'New / Unrelated Incident',
    };

    const repeat_breakdown = repeatRaw.map((r) => ({
      type: r.repeat_classification,
      label: repeatLabels[r.repeat_classification] ?? r.repeat_classification,
      count: r.count,
    }));

    const recurring_alerts = db
      .prepare(
        `SELECT ic.id as cluster_id, ic.title, ic.category, ic.dominant_ward as ward,
                ic.complaint_count, ic.recurring_after_resolution_count as post_resolution_recurrences,
                COALESCE(h.evidence_strength, 'Moderate') as evidence_strength,
                COALESCE(h.verification_status, 'unverified_hypothesis') as verification_status
         FROM issue_clusters ic
         LEFT JOIN root_cause_hypotheses h ON h.cluster_id = ic.id
         ORDER BY ic.recurring_after_resolution_count DESC, ic.complaint_count DESC`
      )
      .all();

    res.json({
      kpis: {
        total_complaints: totals.total ?? 0,
        open_complaints: totals.open_cnt ?? 0,
        resolved_complaints: totals.resolved_cnt ?? 0,
        recurring_incidents: totals.recurring_cnt ?? 0,
        issue_clusters: clusterCnt,
        pending_preventive_actions: actionStats?.pending_cnt ?? 0,
        completed_preventive_actions: actionStats?.completed_cnt ?? 0,
        synthetic_count: totals.synthetic_cnt ?? 0,
        live_user_count: totals.live_cnt ?? 0,
      },
      by_category,
      by_ward,
      by_department: by_department.map((d) => ({
        ...d,
        resolution_rate: d.total > 0 ? Math.round((d.resolved / d.total) * 100) : 0,
      })),
      trends_over_time,
      repeat_breakdown,
      recurring_alerts,
    });
  });

  // =========================================================================
  // ISSUE CLUSTERS & ROOT-CAUSE INTELLIGENCE (Page 5)
  // =========================================================================
  router.get('/clusters', (_req: Request, res: Response) => {
    const clusterRows = db
      .prepare(
        `SELECT ic.*, d.name as department_name
         FROM issue_clusters ic
         JOIN departments d ON d.id = ic.department_id
         ORDER BY ic.complaint_count DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const result = clusterRows.map((c) => {
      const hypRow = db
        .prepare(`SELECT * FROM root_cause_hypotheses WHERE cluster_id = ?`)
        .get(c.id) as Record<string, unknown> | undefined;

      const hypothesis = hypRow ? formatHypothesisRow(hypRow) : null;
      const recommendation = hypothesis
        ? buildPreventiveRecommendation(
            c.category as ComplaintCategory,
            String(c.department_name),
            Number(c.department_id),
            hypothesis.evidence,
            hypothesis.verification_status
          )
        : undefined;

      const linkedActions = db
        .prepare(
          `SELECT pa.*, d.name as department_name
           FROM preventive_actions pa
           JOIN departments d ON d.id = pa.department_id
           WHERE pa.cluster_id = ?
           ORDER BY pa.created_at DESC`
        )
        .all(c.id);

      return {
        ...c,
        common_localities: safeJsonParse<string[]>(String(c.common_localities_json), []),
        hypothesis,
        recommendation,
        linked_actions: linkedActions,
      };
    });

    res.json(result);
  });

  router.get('/clusters/:id', (req: Request, res: Response) => {
    const id = String(req.params.id ?? '').trim();
    const cluster = db
      .prepare(
        `SELECT ic.*, d.name as department_name
         FROM issue_clusters ic
         JOIN departments d ON d.id = ic.department_id
         WHERE ic.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!cluster) {
      res.status(404).json({ error: 'Issue cluster not found.' });
      return;
    }

    const members = db
      .prepare(
        `SELECT cc.complaint_id, cc.similarity_score, cc.grouping_reason,
                c.title, c.description, c.ward, c.locality, c.status, c.priority,
                c.submitted_at, c.resolved_at, c.repeat_classification, c.is_synthetic
         FROM cluster_complaints cc
         JOIN complaints c ON c.id = cc.complaint_id
         WHERE cc.cluster_id = ?
         ORDER BY c.submitted_at DESC`
      )
      .all(id);

    const hypRow = db
      .prepare(`SELECT * FROM root_cause_hypotheses WHERE cluster_id = ?`)
      .get(id) as Record<string, unknown> | undefined;

    const hypothesis = hypRow ? formatHypothesisRow(hypRow) : null;
    const recommendation = hypothesis
      ? buildPreventiveRecommendation(
          cluster.category as ComplaintCategory,
          String(cluster.department_name),
          Number(cluster.department_id),
          hypothesis.evidence,
          hypothesis.verification_status
        )
      : undefined;

    const linkedActions = db
      .prepare(
        `SELECT pa.*, d.name as department_name
         FROM preventive_actions pa
         JOIN departments d ON d.id = pa.department_id
         WHERE pa.cluster_id = ?
         ORDER BY pa.created_at DESC`
      )
      .all(id) as Array<Record<string, unknown>>;

    res.json({
      ...cluster,
      common_localities: safeJsonParse<string[]>(String(cluster.common_localities_json), []),
      complaints: members,
      hypothesis,
      recommendation,
      linked_actions: linkedActions.map((a) => ({
        ...a,
        monitoring: computePreventionMonitoring(
          db,
          id,
          String(a.created_at),
          a.completed_at ? String(a.completed_at) : null
        ),
      })),
    });
  });

  router.post('/clusters/rebuild', requireOfficerAuth, (req: OfficerRequest, res: Response) => {
    const rawThreshold = Number(req.body?.threshold ?? 0.45);
    const threshold = Number.isFinite(rawThreshold)
      ? Math.max(0.25, Math.min(0.85, rawThreshold))
      : 0.45;
    const { clusterCount } = rebuildIssueClusters(db, threshold);
    res.json({
      ok: true,
      threshold,
      cluster_count: clusterCount,
      message: `Recalculated ${clusterCount} semantic issue cluster(s) at ${Math.round(threshold * 100)}% cosine similarity threshold.`,
    });
  });

  router.post(
    '/clusters/:id/hypothesis/verify',
    requireOfficerAuth,
    (req: OfficerRequest, res: Response) => {
      const clusterId = String(req.params.id ?? '').trim();
      const action = String(req.body?.action ?? '').trim() as
        | 'confirmed'
        | 'modified'
        | 'rejected'
        | 'reopened';
      const notes = String(req.body?.notes ?? '').trim().slice(0, 1000);
      const updatedHypothesisText =
        typeof req.body?.hypothesis_text === 'string'
          ? req.body.hypothesis_text.trim().slice(0, 1000)
          : null;
      const updatedInvestigation =
        typeof req.body?.suggested_investigation === 'string'
          ? req.body.suggested_investigation.trim().slice(0, 1000)
          : null;

      if (!['confirmed', 'modified', 'rejected', 'reopened'].includes(action)) {
        res.status(400).json({ error: 'Invalid verification action.' });
        return;
      }

      const existing = db
        .prepare(`SELECT * FROM root_cause_hypotheses WHERE cluster_id = ?`)
        .get(clusterId) as Record<string, unknown> | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Root-cause hypothesis not found for this cluster.' });
        return;
      }

      const history = safeJsonParse<VerificationHistoryEntry[]>(
        String(existing.verification_history_json),
        []
      );

      const newStatus: VerificationStatus =
        action === 'reopened' ? 'unverified_hypothesis' : action;

      const newHypothesisText =
        action === 'modified' && updatedHypothesisText && updatedHypothesisText.length >= 10
          ? updatedHypothesisText
          : String(existing.hypothesis_text);

      const newInvestigation =
        action === 'modified' && updatedInvestigation && updatedInvestigation.length >= 10
          ? updatedInvestigation
          : String(existing.suggested_investigation);

      const entry: VerificationHistoryEntry = {
        timestamp: new Date().toISOString(),
        officer_name: req.officer!.officer_name,
        officer_role: req.officer!.role,
        action,
        notes:
          notes ||
          (action === 'confirmed'
            ? 'Hypothesis verified against ward field inspection.'
            : action === 'rejected'
              ? 'Hypothesis rejected after officer review.'
              : action === 'modified'
                ? 'Hypothesis revised with field investigation findings.'
                : 'Hypothesis reopened for review.'),
        previous_hypothesis:
          action === 'modified' ? String(existing.hypothesis_text) : undefined,
        updated_hypothesis: action === 'modified' ? newHypothesisText : undefined,
      };

      history.unshift(entry);

      db.prepare(
        `UPDATE root_cause_hypotheses
         SET hypothesis_text = ?,
             suggested_investigation = ?,
             verification_status = ?,
             verified_by = ?,
             verified_at = ?,
             officer_notes = ?,
             verification_history_json = ?,
             updated_at = datetime('now')
         WHERE cluster_id = ?`
      ).run(
        newHypothesisText,
        newInvestigation,
        newStatus,
        newStatus === 'unverified_hypothesis'
          ? null
          : `${req.officer!.officer_name} (${req.officer!.role})`,
        newStatus === 'unverified_hypothesis' ? null : new Date().toISOString(),
        notes || String(existing.officer_notes ?? ''),
        JSON.stringify(history),
        clusterId
      );

      const updated = db
        .prepare(`SELECT * FROM root_cause_hypotheses WHERE cluster_id = ?`)
        .get(clusterId) as Record<string, unknown>;

      res.json(formatHypothesisRow(updated));
    }
  );

  router.post(
    '/clusters/:id/ai-brief',
    requireOfficerAuth,
    async (req: OfficerRequest, res: Response) => {
      const clusterId = String(req.params.id ?? '').trim();
      const cluster = db
        .prepare(`SELECT id, category, dominant_ward FROM issue_clusters WHERE id = ?`)
        .get(clusterId) as { id: string; category: string; dominant_ward: string } | undefined;

      if (!cluster) {
        res.status(404).json({ error: 'Cluster not found.' });
        return;
      }

      const hyp = db
        .prepare(`SELECT evidence_json FROM root_cause_hypotheses WHERE cluster_id = ?`)
        .get(clusterId) as { evidence_json: string } | undefined;

      if (!hyp) {
        res.status(404).json({ error: 'No hypothesis evidence found for this cluster.' });
        return;
      }

      const members = db
        .prepare(
          `SELECT c.id, c.title, c.description, c.locality, c.status, c.submitted_at
           FROM cluster_complaints cc
           JOIN complaints c ON c.id = cc.complaint_id
           WHERE cc.cluster_id = ?
           ORDER BY c.submitted_at DESC
           LIMIT 12`
        )
        .all(clusterId) as Array<{
        id: string;
        title: string;
        description: string;
        locality: string;
        status: string;
        submitted_at: string;
      }>;

      const evidence = safeJsonParse<RootCauseEvidence>(hyp.evidence_json, {
        total_complaints: members.length,
        ward_concentration_count: members.length,
        dominant_ward: cluster.dominant_ward,
        affected_localities: [],
        time_span_days: 0,
        first_reported_at: '',
        last_reported_at: '',
        post_resolution_recurrences: 0,
        previously_resolved_count: 0,
        avg_similarity_score: 0,
        recurring_keywords: [],
      });

      const brief = await generateGeminiInvestigationBrief({
        clusterId: cluster.id,
        category: cluster.category,
        ward: cluster.dominant_ward,
        evidence,
        sampleComplaints: members,
      });

      res.json(brief);
    }
  );

  // =========================================================================
  // PREVENTION ACTION CENTER & MONITORING (Page 6)
  // =========================================================================
  router.get('/actions', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT pa.*, d.name as department_name,
                ic.title as cluster_title, ic.category as cluster_category, ic.dominant_ward as cluster_ward
         FROM preventive_actions pa
         JOIN departments d ON d.id = pa.department_id
         JOIN issue_clusters ic ON ic.id = pa.cluster_id
         ORDER BY
           CASE pa.status
             WHEN 'proposed' THEN 1
             WHEN 'approved' THEN 2
             WHEN 'in_progress' THEN 3
             WHEN 'completed' THEN 4
             ELSE 5
           END,
           pa.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const enriched = rows.map((row) => {
      const updates = db
        .prepare(`SELECT * FROM action_updates WHERE action_id = ? ORDER BY created_at DESC, id DESC`)
        .all(row.id);

      const monitoring = computePreventionMonitoring(
        db,
        String(row.cluster_id),
        String(row.created_at),
        row.completed_at ? String(row.completed_at) : null
      );

      return {
        ...row,
        updates,
        monitoring,
      };
    });

    res.json(enriched);
  });

  router.post('/actions', requireOfficerAuth, (req: OfficerRequest, res: Response) => {
    const clusterId = String(req.body?.cluster_id ?? '').trim();
    const title = String(req.body?.title ?? '').trim().slice(0, 200);
    const description = String(req.body?.description ?? '').trim().slice(0, 1500);
    const supportingEvidence = String(req.body?.supporting_evidence ?? '').trim().slice(0, 1000);
    const departmentId = Number(req.body?.department_id);
    const assignedOfficer = String(req.body?.assigned_officer ?? req.officer!.officer_name)
      .trim()
      .slice(0, 100);
    const priority = (PRIORITY_LEVELS as readonly string[]).includes(String(req.body?.priority))
      ? (String(req.body.priority) as PriorityLevel)
      : 'High';
    const expectedOutcome = String(req.body?.expected_outcome ?? '').trim().slice(0, 800);
    const deadline = String(req.body?.deadline ?? '').trim();
    const initialStatus: ActionStatus = req.body?.approve_immediately ? 'approved' : 'proposed';

    if (!clusterId || title.length < 5 || description.length < 10 || !deadline) {
      res.status(400).json({
        error: 'Cluster ID, action title (min 5 chars), description (min 10 chars), and deadline are required.',
      });
      return;
    }

    const cluster = db
      .prepare(`SELECT id, department_id FROM issue_clusters WHERE id = ?`)
      .get(clusterId) as { id: string; department_id: number } | undefined;
    if (!cluster) {
      res.status(404).json({ error: 'Selected issue cluster does not exist.' });
      return;
    }

    const hyp = db
      .prepare(`SELECT id FROM root_cause_hypotheses WHERE cluster_id = ?`)
      .get(clusterId) as { id: number } | undefined;

    const finalDeptId =
      Number.isInteger(departmentId) &&
      db.prepare(`SELECT 1 FROM departments WHERE id = ?`).get(departmentId)
        ? departmentId
        : cluster.department_id;

    const actor = `${req.officer!.officer_name} (${req.officer!.role})`;
    const nowIso = new Date().toISOString();

    const insertTx = db.transaction(() => {
      const result = db
        .prepare(
          `INSERT INTO preventive_actions (
            cluster_id, hypothesis_id, title, description, supporting_evidence,
            department_id, assigned_officer, priority, status, expected_outcome,
            deadline, approved_by, approved_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
        )
        .run(
          clusterId,
          hyp?.id ?? null,
          title,
          description,
          supportingEvidence || 'Linked to recurring cluster evidence.',
          finalDeptId,
          assignedOfficer,
          priority,
          initialStatus,
          expectedOutcome || 'Observable reduction in recurring grievances within the target ward.',
          deadline,
          initialStatus === 'approved' ? actor : null,
          initialStatus === 'approved' ? nowIso : null
        );

      const actionId = Number(result.lastInsertRowid);
      db.prepare(
        `INSERT INTO action_updates (action_id, previous_status, new_status, updated_by, note)
         VALUES (?, NULL, ?, ?, ?)`
      ).run(
        actionId,
        initialStatus,
        actor,
        initialStatus === 'approved'
          ? `Preventive action created and approved by ${actor}.`
          : `Preventive action proposed by ${actor}.`
      );
      return actionId;
    });

    const newId = insertTx();
    const created = db
      .prepare(
        `SELECT pa.*, d.name as department_name,
                ic.title as cluster_title, ic.category as cluster_category, ic.dominant_ward as cluster_ward
         FROM preventive_actions pa
         JOIN departments d ON d.id = pa.department_id
         JOIN issue_clusters ic ON ic.id = pa.cluster_id
         WHERE pa.id = ?`
      )
      .get(newId) as Record<string, unknown>;

    const updates = db
      .prepare(`SELECT * FROM action_updates WHERE action_id = ? ORDER BY created_at DESC`)
      .all(newId);

    res.status(201).json({
      ...created,
      updates,
      monitoring: computePreventionMonitoring(db, clusterId, String(created.created_at), null),
    });
  });

  router.patch('/actions/:id', requireOfficerAuth, (req: OfficerRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid preventive action ID.' });
      return;
    }

    const existing = db
      .prepare(`SELECT * FROM preventive_actions WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Preventive action not found.' });
      return;
    }

    const newStatus = req.body?.status
      ? (String(req.body.status).trim() as ActionStatus)
      : (String(existing.status) as ActionStatus);

    if (!VALID_ACTION_STATUSES.includes(newStatus)) {
      res.status(400).json({ error: 'Invalid action status.' });
      return;
    }

    const note = String(req.body?.note ?? '').trim().slice(0, 800);
    const interventionDetails =
      typeof req.body?.intervention_details === 'string'
        ? req.body.intervention_details.trim().slice(0, 1500)
        : (existing.intervention_details as string | null);
    const assignedOfficer =
      typeof req.body?.assigned_officer === 'string' && req.body.assigned_officer.trim()
        ? req.body.assigned_officer.trim().slice(0, 100)
        : String(existing.assigned_officer);
    const deadline =
      typeof req.body?.deadline === 'string' && req.body.deadline.trim()
        ? req.body.deadline.trim()
        : String(existing.deadline);

    const actor = `${req.officer!.officer_name} (${req.officer!.role})`;
    const nowIso = new Date().toISOString();

    const approvedBy =
      newStatus === 'approved' || newStatus === 'in_progress' || newStatus === 'completed'
        ? (existing.approved_by as string | null) || actor
        : (existing.approved_by as string | null);
    const approvedAt =
      newStatus === 'approved' || newStatus === 'in_progress' || newStatus === 'completed'
        ? (existing.approved_at as string | null) || nowIso
        : (existing.approved_at as string | null);

    let completedAt = existing.completed_at as string | null;
    if (newStatus === 'completed') {
      completedAt =
        typeof req.body?.completed_at === 'string' && !Number.isNaN(Date.parse(req.body.completed_at))
          ? new Date(req.body.completed_at).toISOString()
          : completedAt || nowIso;
    } else {
      completedAt = null;
    }

    const updateTx = db.transaction(() => {
      db.prepare(
        `UPDATE preventive_actions
         SET status = ?,
             assigned_officer = ?,
             deadline = ?,
             intervention_details = ?,
             approved_by = ?,
             approved_at = ?,
             completed_at = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        newStatus,
        assignedOfficer,
        deadline,
        interventionDetails,
        approvedBy,
        approvedAt,
        completedAt,
        id
      );

      db.prepare(
        `INSERT INTO action_updates (action_id, previous_status, new_status, updated_by, note)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        id,
        String(existing.status),
        newStatus,
        actor,
        note || `Action status updated from ${String(existing.status)} to ${newStatus}.`
      );
    });

    updateTx();

    const updated = db
      .prepare(
        `SELECT pa.*, d.name as department_name,
                ic.title as cluster_title, ic.category as cluster_category, ic.dominant_ward as cluster_ward
         FROM preventive_actions pa
         JOIN departments d ON d.id = pa.department_id
         JOIN issue_clusters ic ON ic.id = pa.cluster_id
         WHERE pa.id = ?`
      )
      .get(id) as Record<string, unknown>;

    const updates = db
      .prepare(`SELECT * FROM action_updates WHERE action_id = ? ORDER BY created_at DESC, id DESC`)
      .all(id);

    res.json({
      ...updated,
      updates,
      monitoring: computePreventionMonitoring(
        db,
        String(updated.cluster_id),
        String(updated.created_at),
        updated.completed_at ? String(updated.completed_at) : null
      ),
    });
  });

  // =========================================================================
  // DEMO DATA RESET (Officer Only)
  // =========================================================================
  router.post('/admin/reseed', requireOfficerAuth, (_req: OfficerRequest, res: Response) => {
    const summary = seedDatabaseIfEmpty(db, true);
    res.json({
      ok: true,
      ...summary,
      message: `Synthetic dataset reset with ${summary.complaintsCount} grievances and ${summary.clustersCount} issue clusters.`,
    });
  });

  return router;
}

function formatComplaintRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    department_id: row.department_id,
    department_name: row.department_name,
    state: row.state,
    district: row.district,
    ward: row.ward,
    locality: row.locality,
    status: row.status,
    priority: row.priority,
    submitted_by: row.submitted_by,
    is_anonymous: row.is_anonymous,
    is_synthetic: row.is_synthetic,
    submitted_at: row.submitted_at,
    resolved_at: row.resolved_at,
    ai_category: row.ai_category,
    ai_department: row.ai_department,
    ai_priority: row.ai_priority,
    ai_keywords: safeJsonParse<string[]>(String(row.ai_keywords_json), []),
    ai_extracted_location: row.ai_extracted_location,
    repeat_classification: row.repeat_classification,
    repeat_explanation: row.repeat_explanation,
    related_complaint_ids: safeJsonParse<string[]>(String(row.related_complaint_ids_json), []),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function formatHypothesisRow(row: Record<string, unknown>) {
  return {
    id: row.id,
    cluster_id: row.cluster_id,
    hypothesis_text: row.hypothesis_text,
    suggested_investigation: row.suggested_investigation,
    evidence: safeJsonParse<RootCauseEvidence>(String(row.evidence_json), {
      total_complaints: 0,
      ward_concentration_count: 0,
      dominant_ward: '',
      affected_localities: [],
      time_span_days: 0,
      first_reported_at: '',
      last_reported_at: '',
      post_resolution_recurrences: 0,
      previously_resolved_count: 0,
      avg_similarity_score: 0,
      recurring_keywords: [],
    }),
    evidence_strength: row.evidence_strength,
    confidence_score: row.confidence_score,
    verification_status: String(row.verification_status) as VerificationStatus,
    verified_by: row.verified_by,
    verified_at: row.verified_at,
    officer_notes: row.officer_notes,
    verification_history: safeJsonParse<VerificationHistoryEntry[]>(
      String(row.verification_history_json),
      []
    ),
    analysis_engine: row.analysis_engine,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
