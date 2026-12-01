import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Info, Plus } from 'lucide-react';
import { api } from '../lib/api';
import {
  PRIORITY_LEVELS,
  type ActionStatus,
  type DemoOfficerSession,
  type Department,
  type IssueCluster,
  type PreventiveAction,
  type PriorityLevel,
} from '../types/grip';
import {
  actionStatusColorClass,
  actionStatusLabel,
  formatDateShort,
  formatDateTime,
  priorityColorClass,
} from '../components/StatusText';

interface PreventionCenterPageProps {
  officerSession: DemoOfficerSession | null;
  onRequestSignIn: () => void;
  onDataChanged: () => void;
}

export function PreventionCenterPage({
  officerSession,
  onRequestSignIn,
  onDataChanged,
}: PreventionCenterPageProps) {
  const [actions, setActions] = useState<PreventiveAction[]>([]);
  const [clusters, setClusters] = useState<IssueCluster[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Create Form Toggle & State
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [clusterId, setClusterId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [assignedOfficer, setAssignedOfficer] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('High');
  const [deadline, setDeadline] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [expectedOutcome, setExpectedOutcome] = useState('');
  const [approveNow, setApproveNow] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Per-action update state
  const [editingActionId, setEditingActionId] = useState<number | null>(null);
  const [updateStatus, setUpdateStatus] = useState<ActionStatus>('in_progress');
  const [updateDetails, setUpdateDetails] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [actRows, cluRows, deptRows] = await Promise.all([
        api.getPreventiveActions(),
        api.getClusters(),
        api.getDepartments(),
      ]);
      setActions(actRows);
      setClusters(cluRows);
      setDepartments(deptRows);
      if (cluRows.length > 0 && !clusterId) {
        setClusterId(cluRows[0].id);
        setDepartmentId(String(cluRows[0].department_id));
      }
    } finally {
      setLoading(false);
    }
  }, [clusterId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function handleClusterSelect(id: string) {
    setClusterId(id);
    const match = clusters.find((c) => c.id === id);
    if (match) {
      setDepartmentId(String(match.department_id));
      if (match.recommendation && !title) {
        setTitle(match.recommendation.identified_issue);
        setDescription(match.recommendation.suggested_action);
        setExpectedOutcome(match.recommendation.expected_outcome);
        setPriority(match.recommendation.suggested_priority);
      }
    }
  }

  async function handleCreateAction(e: React.FormEvent) {
    e.preventDefault();
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const targetCluster = clusters.find((c) => c.id === clusterId);
      await api.createPreventiveAction({
        cluster_id: clusterId,
        title,
        description,
        supporting_evidence:
          targetCluster?.recommendation?.supporting_evidence ??
          `Linked to cluster ${clusterId} (${targetCluster?.complaint_count ?? 0} complaints).`,
        department_id: Number(departmentId),
        assigned_officer: assignedOfficer.trim() || officerSession.officer_name,
        priority,
        expected_outcome:
          expectedOutcome.trim() ||
          'Observed reduction in repeat grievances in the affected ward.',
        deadline,
        approve_immediately: approveNow,
      });
      setShowCreateForm(false);
      setTitle('');
      setDescription('');
      setExpectedOutcome('');
      setFeedbackBanner('Preventive action created and linked to recurrence monitoring.');
      await loadAll();
      onDataChanged();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create action.');
    } finally {
      setCreating(false);
    }
  }

  function openUpdatePanel(a: PreventiveAction) {
    setEditingActionId(a.id);
    setUpdateStatus(
      a.status === 'proposed'
        ? 'approved'
        : a.status === 'approved'
          ? 'in_progress'
          : 'completed'
    );
    setUpdateDetails(a.intervention_details ?? '');
    setUpdateNote('');
  }

  async function handleSaveUpdate(e: React.FormEvent, actionId: number) {
    e.preventDefault();
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setSavingUpdate(true);
    setFeedbackBanner(null);
    try {
      await api.updatePreventiveAction(actionId, {
        status: updateStatus,
        intervention_details: updateDetails,
        note: updateNote,
      });
      setEditingActionId(null);
      setFeedbackBanner(`Preventive action #${actionId} updated to ${actionStatusLabel(updateStatus)}.`);
      await loadAll();
      onDataChanged();
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : 'Failed to update action.');
    } finally {
      setSavingUpdate(false);
    }
  }

  const visibleActions =
    statusFilter === 'all' ? actions : actions.filter((a) => a.status === statusFilter);

  return (
    <div className="space-y-6">
      {/* Header Toolbar & Filter Tabs */}
      <section className="flex flex-col justify-between gap-4 border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Preventive Actions &amp; Observational Recurrence Monitoring
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Assign systemic fixes, record completion dates, and compare pre- vs. post-action
            complaint frequencies transparently.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!officerSession) {
              onRequestSignIn();
              return;
            }
            setShowCreateForm((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 bg-civic-900 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {showCreateForm ? 'Close Form' : 'Create Preventive Action'}
        </button>
      </section>

      {feedbackBanner && (
        <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedbackBanner}
        </div>
      )}

      {/* Create Preventive Action Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateAction}
          className="border border-slate-200 bg-white p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">New Preventive Action Plan</h3>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Target Issue Cluster *
              </label>
              <select
                required
                value={clusterId}
                onChange={(e) => handleClusterSelect(e.target.value)}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
              >
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} — {c.title} ({c.complaint_count} reports)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Assigned Department *
              </label>
              <select
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Action Title *</label>
            <input
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Hot-Mix Carriageway Resurfacing & Edge Drain Clearing"
              className="mt-1 w-full border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Intervention Plan &amp; Scope *
            </label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Specify field steps, route changes, or infrastructure replacements..."
              className="mt-1 w-full border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Responsible Officer
              </label>
              <input
                type="text"
                value={assignedOfficer}
                onChange={(e) => setAssignedOfficer(e.target.value)}
                placeholder={officerSession?.officer_name ?? 'Department Engineer'}
                className="mt-1 w-full border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
              >
                {PRIORITY_LEVELS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Target Deadline *</label>
              <input
                type="date"
                required
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="mt-1 w-full border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Expected Outcome</label>
            <input
              type="text"
              value={expectedOutcome}
              onChange={(e) => setExpectedOutcome(e.target.value)}
              placeholder="e.g., Eliminate recurring post-closure leaks in Ward 4"
              className="mt-1 w-full border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={approveNow}
              onChange={(e) => setApproveNow(e.target.checked)}
              className="h-4 w-4 accent-civic-900"
            />
            Approve immediately on creation (otherwise save as Pending Approval)
          </label>

          {createError && (
            <p className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {createError}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="bg-civic-900 px-5 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Save Preventive Action'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented Status Filter Control */}
      <div className="flex flex-wrap items-center gap-1 border border-slate-200 bg-white p-1.5">
        {[
          { key: 'all', label: `All (${actions.length})` },
          {
            key: 'proposed',
            label: `Pending Approval (${actions.filter((a) => a.status === 'proposed').length})`,
          },
          {
            key: 'approved',
            label: `Approved (${actions.filter((a) => a.status === 'approved').length})`,
          },
          {
            key: 'in_progress',
            label: `In Progress (${actions.filter((a) => a.status === 'in_progress').length})`,
          },
          {
            key: 'completed',
            label: `Completed (${actions.filter((a) => a.status === 'completed').length})`,
          },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              statusFilter === tab.key
                ? 'bg-civic-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Action Cards with Module 6 Prevention Monitoring */}
      {loading ? (
        <div className="border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading preventive actions...
        </div>
      ) : visibleActions.length === 0 ? (
        <div className="border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No preventive actions in this status view.
        </div>
      ) : (
        <div className="space-y-6">
          {visibleActions.map((action) => {
            const mon = action.monitoring;
            const isEditing = editingActionId === action.id;

            return (
              <article key={action.id} className="border border-slate-200 bg-white p-6">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-civic-900">
                        ACT-{String(action.id).padStart(3, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{action.cluster_id}</span>
                      <span aria-hidden="true">·</span>
                      <span>{action.cluster_ward}</span>
                      <span aria-hidden="true">·</span>
                      <span className={priorityColorClass(action.priority)}>
                        {action.priority} Priority
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold text-slate-900">{action.title}</h3>
                    <p className="mt-1 text-xs text-slate-600">
                      {action.department_name} · Lead: {action.assigned_officer} · Deadline:{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateShort(action.deadline)}
                      </span>
                      {action.completed_at
                        ? ` · Completed: ${formatDateShort(action.completed_at)}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className={`text-sm ${actionStatusColorClass(action.status)}`}>
                      {actionStatusLabel(action.status)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        isEditing ? setEditingActionId(null) : openUpdatePanel(action)
                      }
                      className="border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:border-civic-900 hover:text-civic-900 transition-colors whitespace-nowrap"
                    >
                      {isEditing ? 'Close Update' : 'Update Status / Log Details'}
                    </button>
                  </div>
                </div>

                {/* Inline Officer Status Update Panel */}
                {isEditing && (
                  <form
                    onSubmit={(e) => handleSaveUpdate(e, action.id)}
                    className="mt-4 border border-slate-200 bg-slate-50 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          New Status
                        </label>
                        <select
                          value={updateStatus}
                          onChange={(e) => setUpdateStatus(e.target.value as ActionStatus)}
                          className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="proposed">Pending Approval</option>
                          <option value="approved">Approved</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed (Starts Post-Action Monitoring)</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Progress Note (Logged in Audit Trail)
                        </label>
                        <input
                          type="text"
                          value={updateNote}
                          onChange={(e) => setUpdateNote(e.target.value)}
                          placeholder="e.g., Crew replaced feeder box and tested 24 poles"
                          className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Intervention Implementation Details
                      </label>
                      <textarea
                        rows={2}
                        value={updateDetails}
                        onChange={(e) => setUpdateDetails(e.target.value)}
                        placeholder="Record work order scope, equipment replaced, route changes..."
                        className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingActionId(null)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingUpdate}
                        className="bg-civic-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
                      >
                        {savingUpdate ? 'Saving...' : 'Save Action Update'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Details + Module 6 Monitoring Split */}
                <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-3 text-sm lg:col-span-6">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Action Scope</p>
                      <p className="mt-1 leading-relaxed text-slate-800">{action.description}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Supporting Evidence</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {action.supporting_evidence}
                      </p>
                    </div>
                    {action.intervention_details && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500">
                          Recorded Field Intervention Details
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-700">
                          {action.intervention_details}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Expected Outcome</p>
                      <p className="mt-1 text-xs text-slate-700">{action.expected_outcome}</p>
                    </div>

                    {action.updates && action.updates.length > 0 && (
                      <div className="border-t border-slate-200 pt-3">
                        <p className="text-xs font-semibold text-slate-700">Action Update Log</p>
                        <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
                          {action.updates.slice(0, 4).map((u) => (
                            <li key={u.id}>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {formatDateTime(u.created_at)}
                              </span>{' '}
                              · <span className="font-semibold text-slate-800">{u.new_status}</span>{' '}
                              — {u.note}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Module 6: Prevention Monitoring Chart & Observational Comparison */}
                  {mon && (
                    <div className="border border-slate-200 bg-slate-50/70 p-4 lg:col-span-6 space-y-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-xs font-bold text-slate-900">
                          Prevention Monitoring (Before vs. After Frequency)
                        </h4>
                        <span
                          className={`text-xs font-semibold ${
                            mon.recurrence_trend === 'Decreased'
                              ? 'text-emerald-700'
                              : mon.recurrence_trend === 'Increased'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          Trend: {mon.recurrence_trend}
                          {mon.change_percent !== null
                            ? ` (${mon.change_percent > 0 ? '+' : ''}${mon.change_percent}%)`
                            : ''}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-3 border-y border-slate-200 py-3 font-mono tabular-nums">
                        <div>
                          <p className="font-sans text-[11px] text-slate-500">Before Action</p>
                          <p className="mt-0.5 text-base font-semibold text-slate-900">
                            {mon.pre_weekly_rate}/wk
                          </p>
                          <p className="font-sans text-[11px] text-slate-500">
                            {mon.pre_complaint_count} in {mon.pre_window_days}d
                          </p>
                        </div>
                        <div>
                          <p className="font-sans text-[11px] text-slate-500">After Completion</p>
                          <p className="mt-0.5 text-base font-semibold text-civic-900">
                            {action.completed_at ? `${mon.post_weekly_rate}/wk` : 'Pending'}
                          </p>
                          <p className="font-sans text-[11px] text-slate-500">
                            {action.completed_at
                              ? `${mon.post_complaint_count} in ${mon.post_window_days}d`
                              : 'Awaiting completion'}
                          </p>
                        </div>
                        <div>
                          <p className="font-sans text-[11px] text-slate-500">Citizen Feedback</p>
                          <p className="mt-0.5 text-base font-semibold text-slate-900">
                            {mon.avg_citizen_rating !== null ? `${mon.avg_citizen_rating}/5` : '—'}
                          </p>
                          <p className="font-sans text-[11px] text-slate-500">
                            {mon.citizen_feedback_count} review(s)
                          </p>
                        </div>
                      </div>

                      {mon.timeline_series.length > 0 && (
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={mon.timeline_series}
                              margin={{ top: 4, right: 12, left: -16, bottom: 0 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                              <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
                              <YAxis
                                allowDecimals={false}
                                tick={{ fontSize: 11, fill: '#475569' }}
                              />
                              <Tooltip
                                contentStyle={{
                                  borderColor: '#cbd5e1',
                                  borderRadius: 0,
                                  fontSize: 12,
                                }}
                              />
                              <Bar dataKey="complaints" name="Weekly Complaints">
                                {mon.timeline_series.map((entry, idx) => (
                                  <Cell
                                    key={idx}
                                    fill={entry.phase === 'Before Action' ? '#0f2942' : '#15803d'}
                                  />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      )}

                      <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-600">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <p>{mon.observational_note}</p>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
