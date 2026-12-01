import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { api } from '../lib/api';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  PRIORITY_LEVELS,
  type AnalyticsOverview,
  type ComplaintRecord,
  type ComplaintStatus,
  type DemoOfficerSession,
  type Department,
  type PriorityLevel,
  type SimilarComplaintMatch,
} from '../types/grip';
import {
  formatDateShort,
  priorityColorClass,
  repeatColorClass,
  repeatLabel,
  statusColorClass,
} from '../components/StatusText';
import type { AppPage } from '../App';

interface OfficerDashboardPageProps {
  overview: AnalyticsOverview | null;
  officerSession: DemoOfficerSession | null;
  onRequestSignIn: () => void;
  onNavigate: (page: AppPage, param?: string) => void;
  onDataChanged: () => void;
}

export function OfficerDashboardPage({
  overview,
  officerSession,
  onRequestSignIn,
  onNavigate,
  onDataChanged,
}: OfficerDashboardPageProps) {
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [wards, setWards] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [category, setCategory] = useState('all');
  const [ward, setWard] = useState('all');
  const [status, setStatus] = useState('all');
  const [repeatType, setRepeatType] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Selected complaint drawer + Module 2 Similarity Inspector
  const [selected, setSelected] = useState<ComplaintRecord | null>(null);
  const [simThreshold, setSimThreshold] = useState(0.45);
  const [similarMatches, setSimilarMatches] = useState<SimilarComplaintMatch[]>([]);
  const [simLoading, setSimLoading] = useState(false);

  // Status Update Form
  const [editStatus, setEditStatus] = useState<ComplaintStatus>('Open');
  const [editPriority, setEditPriority] = useState<PriorityLevel>('Medium');
  const [editRemarks, setEditRemarks] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadComplaints = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.getComplaints({
        search: search || undefined,
        department_id: departmentId,
        category,
        ward,
        status,
        repeat_classification: repeatType,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      setComplaints(rows);
    } finally {
      setLoading(false);
    }
  }, [search, departmentId, category, ward, status, repeatType, dateFrom, dateTo]);

  useEffect(() => {
    api.getDepartments().then(setDepartments).catch(() => {});
    api.getWards().then(setWards).catch(() => {});
  }, []);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  const loadSimilar = useCallback(async (complaintId: string, threshold: number) => {
    setSimLoading(true);
    try {
      const res = await api.getSimilarComplaints(complaintId, threshold);
      setSimilarMatches(res.matches);
    } catch {
      setSimilarMatches([]);
    } finally {
      setSimLoading(false);
    }
  }, []);

  function openInspector(c: ComplaintRecord) {
    setSelected(c);
    setEditStatus(c.status);
    setEditPriority(c.priority);
    setEditRemarks('');
    setStatusMsg(null);
    loadSimilar(c.id, simThreshold);
  }

  function handleThresholdChange(val: number) {
    setSimThreshold(val);
    if (selected) {
      loadSimilar(selected.id, val);
    }
  }

  async function handleUpdateStatus(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setSavingStatus(true);
    setStatusMsg(null);
    try {
      const updated = await api.updateComplaintStatus(selected.id, {
        status: editStatus,
        priority: editPriority,
        remarks: editRemarks || `Status updated to ${editStatus}.`,
      });
      setSelected(updated);
      setEditRemarks('');
      setStatusMsg(`Updated ${updated.id} to ${updated.status}.`);
      await loadComplaints();
      onDataChanged();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setSavingStatus(false);
    }
  }

  function clearFilters() {
    setSearch('');
    setDepartmentId('all');
    setCategory('all');
    setWard('all');
    setStatus('all');
    setRepeatType('all');
    setDateFrom('');
    setDateTo('');
  }

  const kpis = overview?.kpis;

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section aria-label="Key grievance indicators" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Complaints</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-civic-900 tabular-nums">
            {kpis?.total_complaints ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis ? `${kpis.synthetic_count} synthetic · ${kpis.live_user_count} live` : '—'}
          </p>
        </div>

        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Open / Active</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {kpis?.open_complaints ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Open, Review &amp; In Progress</p>
        </div>

        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Resolved / Closed</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {kpis?.resolved_complaints ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Disposal records preserved</p>
        </div>

        <div className="border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Recurring Incidents</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {kpis?.recurring_incidents ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Repeat &amp; multi-citizen flags</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('root-cause')}
          className="border border-slate-200 bg-white p-4 text-left hover:border-civic-900 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Potential Issue Clusters</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-civic-900 tabular-nums">
            {kpis?.issue_clusters ?? '—'}
          </p>
          <p className="mt-1 text-xs font-medium text-civic-700">Investigate root causes →</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('prevention')}
          className="border border-slate-200 bg-white p-4 text-left hover:border-civic-900 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500">Preventive Actions Pending</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {kpis?.pending_preventive_actions ?? '—'}
          </p>
          <p className="mt-1 text-xs font-medium text-civic-700">
            {kpis?.completed_preventive_actions ?? 0} completed · Manage →
          </p>
        </button>
      </section>

      {/* Filters Toolbar */}
      <section className="border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <SlidersHorizontal className="h-4 w-4 text-civic-700" />
            Filter Grievance Registry
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono text-slate-500 tabular-nums">
              Showing {complaints.length} record(s)
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium text-civic-700 hover:underline whitespace-nowrap"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={loadComplaints}
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID, title, locality..."
              className="w-full border border-slate-300 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by Department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {COMPLAINT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Ward"
            value={ward}
            onChange={(e) => setWard(e.target.value)}
            className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          >
            <option value="all">All Wards</option>
            {wards.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            {COMPLAINT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Repeat Classification"
            value={repeatType}
            onChange={(e) => setRepeatType(e.target.value)}
            className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          >
            <option value="all">All Incident Types</option>
            <option value="recurring_after_resolution">Recurring After Resolution</option>
            <option value="multi_citizen_incident">Multi-Citizen Incident</option>
            <option value="duplicate_submission">Likely Duplicate</option>
            <option value="new_unrelated">New / Unrelated</option>
          </select>

          <input
            type="date"
            aria-label="Submitted From Date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          />

          <input
            type="date"
            aria-label="Submitted To Date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="border border-slate-300 px-2.5 py-2 font-mono text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
          />
        </div>
      </section>

      {/* Main Split: High-Density Table + Live Similarity/Status Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section
          className={`border border-slate-200 bg-white ${
            selected ? 'xl:col-span-7' : 'xl:col-span-12'
          }`}
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3.5 py-3 font-semibold">Complaint ID</th>
                  <th className="px-3.5 py-3 font-semibold">Issue &amp; Location</th>
                  <th className="px-3.5 py-3 font-semibold">Category</th>
                  <th className="px-3.5 py-3 font-semibold">Repeat Signal</th>
                  <th className="px-3.5 py-3 font-semibold">Status</th>
                  <th className="px-3.5 py-3 text-right font-semibold">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Loading grievances from SQLite...
                    </td>
                  </tr>
                ) : complaints.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No complaints match the current filter criteria.
                    </td>
                  </tr>
                ) : (
                  complaints.map((c) => {
                    const isSelected = selected?.id === c.id;
                    return (
                      <tr
                        key={c.id}
                        onClick={() => openInspector(c)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-civic-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3.5 py-3 align-top font-mono font-medium text-civic-900 whitespace-nowrap tabular-nums">
                          {c.id}
                          <div className="mt-0.5 font-sans text-[11px] font-normal text-slate-400">
                            {c.is_synthetic ? 'Synthetic' : 'Live'} ·{' '}
                            <span className={priorityColorClass(c.priority)}>{c.priority}</span>
                          </div>
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <div className="font-semibold text-slate-900">{c.title}</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {c.ward} · {c.locality}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 align-top text-slate-700 whitespace-nowrap">
                          {c.category}
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap">
                          <span className={repeatColorClass(c.repeat_classification)}>
                            {repeatLabel(c.repeat_classification)}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap">
                          <span className={statusColorClass(c.status)}>{c.status}</span>
                        </td>
                        <td className="px-3.5 py-3 align-top text-right font-mono text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateShort(c.submitted_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Complaint Inspector & Semantic Similarity Drawer */}
        {selected && (
          <aside className="border border-slate-200 bg-white p-5 xl:col-span-5 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <p className="font-mono text-xs font-semibold text-civic-700">
                  {selected.id} · {selected.is_synthetic ? 'Synthetic Demo' : 'Live Submission'}
                </p>
                <h2 className="mt-1 text-base font-bold text-slate-900">{selected.title}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {selected.category} · {selected.ward} · {selected.locality}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-sm leading-relaxed text-slate-700">{selected.description}</div>

            <div className="border-t border-slate-200 pt-4 text-xs space-y-1.5">
              <p className="font-semibold text-slate-900">
                Repeat Classification:{' '}
                <span className={repeatColorClass(selected.repeat_classification)}>
                  {repeatLabel(selected.repeat_classification)}
                </span>
              </p>
              <p className="text-slate-600">{selected.repeat_explanation}</p>
              <p className="text-slate-500">
                AI Keywords: {selected.ai_keywords.join(' · ') || 'None extracted'}
              </p>
            </div>

            {/* Officer Status Update Form */}
            <form onSubmit={handleUpdateStatus} className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">Update Status &amp; Priority</h3>
                {!officerSession && (
                  <button
                    type="button"
                    onClick={onRequestSignIn}
                    className="text-xs font-semibold text-amber-700 hover:underline"
                  >
                    Officer Sign-In Required
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ComplaintStatus)}
                  className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
                >
                  {COMPLAINT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value as PriorityLevel)}
                  className="border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
                >
                  {PRIORITY_LEVELS.map((p) => (
                    <option key={p} value={p}>
                      {p} Priority
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                value={editRemarks}
                onChange={(e) => setEditRemarks(e.target.value)}
                placeholder="Officer remarks / field inspection note..."
                className="w-full border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
              />

              {statusMsg && <p className="text-xs font-medium text-emerald-700">{statusMsg}</p>}

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('track', selected.id)}
                  className="text-xs font-medium text-civic-700 hover:underline"
                >
                  View Public Tracking Page →
                </button>
                <button
                  type="submit"
                  disabled={savingStatus}
                  className="bg-civic-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
                >
                  {savingStatus ? 'Saving...' : 'Save Status'}
                </button>
              </div>
            </form>

            {/* Module 2: Live Semantic Similarity Explorer */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xs font-bold text-slate-900">
                  Semantic Similarity Matches (Cosine)
                </h3>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  Threshold:
                  <span className="font-mono font-semibold text-civic-900 tabular-nums">
                    {Math.round(simThreshold * 100)}%
                  </span>
                </label>
              </div>

              <input
                type="range"
                min={0.25}
                max={0.85}
                step={0.05}
                value={simThreshold}
                onChange={(e) => handleThresholdChange(Number(e.target.value))}
                className="w-full accent-civic-900"
              />

              {simLoading ? (
                <p className="text-xs text-slate-500">Computing cosine similarity...</p>
              ) : similarMatches.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No complaints match above {Math.round(simThreshold * 100)}% semantic similarity.
                </p>
              ) : (
                <div className="max-h-64 divide-y divide-slate-200 overflow-y-auto border border-slate-200">
                  {similarMatches.map((m) => (
                    <div key={m.complaint_id} className="p-3 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono font-semibold text-civic-900">
                          {m.complaint_id}
                        </span>
                        <span className="font-mono font-semibold text-civic-900 tabular-nums">
                          {Math.round(m.similarity_score * 100)}% similarity
                        </span>
                      </div>
                      <p className="mt-0.5 font-medium text-slate-900">{m.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {m.ward} · {m.category} · Status: {m.status}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-600">{m.explanation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
