# GRIP AI — Grievance Root-Cause Intelligence & Repeat-Complaint Prevention

> **"Don't just resolve complaints. Understand why they keep happening and prevent them from happening again."**

GRIP AI is a full-stack civic governance intelligence web application built for Indian municipal operations. It combines a Citizen Grievance Portal, Complaint Tracking, and a Government Officer Workspace powered by SQLite persistence, local semantic NLP/cosine-similarity clustering, repeat-incident distinction, officer-verified root-cause analysis, and before-vs-after prevention monitoring.

---

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Express + Vite full-stack Node.js server (`server.ts`, port `3000`)
- **Database:** Relational SQLite (`better-sqlite3`, auto-created at `data/grip_ai.db`) with 9 normalized tables:
  1. `departments`
  2. `complaints`
  3. `complaint_status_history`
  4. `issue_clusters`
  5. `cluster_complaints`
  6. `root_cause_hypotheses`
  7. `preventive_actions`
  8. `action_updates`
  9. `complaint_feedback`
- **AI Modules (`server/ai/`):**
  1. `classification.ts` — Hybrid rule + lexical NLP classifier (9 civic categories, department mapping, priority prediction, keyword & location extraction)
  2. `similarity.ts` — Local semantic embedding projection + exact cosine similarity with configurable threshold and explainable match reasons (preserves individual records)
  3. `repeatDetection.ts` — Distinguishes `duplicate_submission`, `multi_citizen_incident`, `recurring_after_resolution`, and `new_unrelated`
  4. `clusteringAndRootCause.ts` — Semantic issue clustering, evidence-backed AI hypotheses (strictly separated from officer-verified root causes), preventive recommendations, and observational pre/post monitoring
  5. `geminiEnhancer.ts` — Optional server-side Gemini 4 Hydrogen synthesis (`@google/genai`) with transparent fallback when `GEMINI_API_KEY` is absent

---

## Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Optional: configure environment variables in .env
cp .env.example .env

# 3. Start development server (auto-initializes SQLite & seeds 122 synthetic Indian municipal grievances)
npm run dev
```

Open `http://localhost:3000`.

### Production Build

```bash
npm run build
NODE_ENV=production npm start
```

---

## Running Automated Verification Tests

Runs all 8 core scenarios (paraphrased same issue, same ward different issues false-positive check, multi-citizen active incident, post-resolution recurrence, unrelated new complaint, officer hypothesis rejection persistence, completed preventive action monitoring, and post-action new complaint tracking):

```bash
npm test
```

---

## Demo Notice

- Pre-loaded municipal complaints are explicitly tagged as **synthetic demonstration data** (`is_synthetic = 1`).
- Officer actions use clearly labeled **non-production demo authentication** (`Authorization: Bearer` in-memory tokens) so reviewers can test full end-to-end workflows immediately.
