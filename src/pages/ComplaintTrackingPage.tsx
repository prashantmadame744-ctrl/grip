import { useEffect, useState } from 'react';
import { CheckCircle2, Search, Star } from 'lucide-react';
import { PublicHeader } from '../components/PublicHeader';
import { api } from '../lib/api';
import type { ActionStatus, ComplaintRecord, ComplaintStatus } from '../types/grip';
import {
  actionStatusColorClass,
  actionStatusLabel,
  formatDateShort,
  formatDateTime,
  priorityColorClass,
  repeatColorClass,
  repeatLabel,
  statusColorClass,
} from '../components/StatusText';
import type { AppPage } from '../App';

interface ComplaintTrackingPageProps {
  initialComplaintId?: string;
  onNavigate: (page: AppPage, param?: string) => void;
}

type TrackResponse = Awaited<ReturnType<typeof api.trackComplaint>>;

export function ComplaintTrackingPage({
  initialComplaintId,
  onNavigate,
}: ComplaintTrackingPageProps) {
  const [queryId, setQueryId] = useState(initialComplaintId ?? '');
  const [sampleIds, setSampleIds] = useState<ComplaintRecord[]>([]);
  const [result, setResult] = useState<TrackResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Citizen feedback state
  const [rating, setRating] = useState(4);
  const [resolvedConfirm, setResolvedConfirm] = useState(true);
  const [comment, setComment] = useState('');
  const [fbSubmitting, setFbSubmitting] = useState(false);
  const [fbMessage, setFbMessage] = useState<string | null>(null);

  useEffect(() => {
    api
      .getComplaints({})
      .then((rows) => setSampleIds(rows.slice(0, 5)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialComplaintId) {
      setQueryId(initialComplaintId);
      fetchComplaint(initialComplaintId);
    }
  }, [initialComplaintId]);

  async function fetchComplaint(idToFetch: string) {
    const clean = idToFetch.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setFbMessage(null);
    try {
      const data = await api.trackComplaint(clean);
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Unable to locate complaint.');
    } finally {
      setLoading(false);
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    fetchComplaint(queryId);
  }

  async function handleFeedbackSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!result) return;
    setFbSubmitting(true);
    setFbMessage(null);
    try {
      await api.submitFeedback(result.complaint.id, {
        rating,
        issue_resolved_confirm: resolvedConfirm,
        comment,
      });
      setComment('');
      setFbMessage('Thank you. Your feedback has been recorded for prevention monitoring.');
      await fetchComplaint(result.complaint.id);
    } catch (err) {
      setFbMessage(err instanceof Error ? err.message : 'Failed to save feedback.');
    } finally {
      setFbSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50/70">
      <PublicHeader activePage="track" onNavigate={onNavigate} />

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold text-civic-700">Citizen Status Lookup</p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900">
            Track Your Grievance &amp; Preventive Action History
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Enter your unique Complaint ID to inspect current processing status, officer remarks,
            and whether your ward has an approved preventive intervention underway.
          </p>

          <form onSubmit={handleSearch} className="mt-6 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value)}
              placeholder="Enter Complaint ID (e.g. GRIP-2026-01001)"
              className="flex-1 border border-slate-300 bg-white px-4 py-2.5 font-mono text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 bg-civic-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-civic-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" />
              {loading ? 'Searching...' : 'Track Complaint'}
            </button>
          </form>

          {sampleIds.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>Recent IDs to try:</span>
              {sampleIds.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setQueryId(item.id);
                    fetchComplaint(item.id);
                  }}
                  className="font-mono font-medium text-civic-700 hover:underline"
                >
                  {item.id}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="mt-6 border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-8 space-y-6">
            {/* Complaint Overview */}
            <section className="border border-slate-200 bg-white p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-start">
                <div>
                  <p className="font-mono text-xs font-semibold text-civic-700">
                    {result.complaint.id}
                    {result.complaint.is_synthetic === 1 ? ' · Synthetic Demo Record' : ''}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">
                    {result.complaint.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {result.complaint.category} · {result.complaint.ward} · {result.complaint.locality} ·{' '}
                    Submitted {formatDateShort(result.complaint.submitted_at)}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs text-slate-500">Current Status</p>
                  <p className={`mt-0.5 text-base ${statusColorClass(result.complaint.status as ComplaintStatus)}`}>
                    {result.complaint.status}
                  </p>
                  <p className={`mt-1 text-xs ${priorityColorClass(result.complaint.priority)}`}>
                    {result.complaint.priority} Priority
                  </p>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-slate-700">
                {result.complaint.description}
              </p>

              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-slate-500">Responsible Department</span>
                  <p className="mt-1 font-semibold text-slate-900">
                    {result.complaint.department_name}
                  </p>
                  <p className="text-slate-500">
                    Head: {result.department_head} · SLA: {result.department_sla_days} days
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Pattern Classification</span>
                  <p className={`mt-1 ${repeatColorClass(result.complaint.repeat_classification)}`}>
                    {repeatLabel(result.complaint.repeat_classification)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Resolution Date</span>
                  <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatDateShort(result.complaint.resolved_at)}
                  </p>
                </div>
              </div>
            </section>

            {/* Cluster & Preventive Action Link */}
            {(result.cluster_context || result.preventive_action) && (
              <section className="border border-slate-200 bg-white p-6">
                <h3 className="text-base font-bold text-slate-900">
                  Systemic Pattern &amp; Preventive Intervention Status
                </h3>
                {result.cluster_context && (
                  <p className="mt-2 text-sm text-slate-600">
                    Your grievance is linked with{' '}
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {result.cluster_context.complaint_count}
                    </span>{' '}
                    similar citizen reports in cluster{' '}
                    <span className="font-mono font-semibold text-civic-900">
                      {result.cluster_context.cluster_id}
                    </span>{' '}
                    ({result.cluster_context.cluster_title}).
                  </p>
                )}

                {result.preventive_action && (
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {result.preventive_action.title}
                      </p>
                      <span
                        className={`text-xs ${actionStatusColorClass(
                          result.preventive_action.status as ActionStatus
                        )}`}
                      >
                        {actionStatusLabel(result.preventive_action.status as ActionStatus)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm text-slate-600">
                      Expected outcome: {result.preventive_action.expected_outcome}
                    </p>
                    <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                      Target deadline: {formatDateShort(result.preventive_action.deadline)}
                      {result.preventive_action.completed_at
                        ? ` · Completed: ${formatDateShort(result.preventive_action.completed_at)}`
                        : ''}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Status Timeline */}
            <section className="border border-slate-200 bg-white p-6">
              <h3 className="text-base font-bold text-slate-900">Action &amp; Status History</h3>
              <ol className="mt-4 divide-y divide-slate-200">
                {result.status_history.map((step) => (
                  <li key={step.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        <span className={statusColorClass(step.new_status)}>{step.new_status}</span>
                        {step.previous_status ? (
                          <span className="font-normal text-slate-500">
                            {' '}
                            (from {step.previous_status})
                          </span>
                        ) : null}
                      </p>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {formatDateTime(step.created_at)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{step.remarks}</p>
                    <p className="mt-0.5 text-xs text-slate-500">Recorded by: {step.updated_by}</p>
                  </li>
                ))}
              </ol>
            </section>

            {/* Citizen Feedback */}
            <section className="border border-slate-200 bg-white p-6">
              <h3 className="text-base font-bold text-slate-900">Citizen Resolution Feedback</h3>
              <p className="mt-1 text-xs text-slate-500">
                Your feedback is included in Prevention Monitoring to check whether the problem
                truly stopped recurring.
              </p>

              {result.feedback.length > 0 && (
                <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                  {result.feedback.map((fb) => (
                    <div key={fb.id} className="py-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-civic-900 tabular-nums">
                          Rating: {fb.rating}/5 ·{' '}
                          {fb.issue_resolved_confirm ? 'Confirmed resolved on ground' : 'Issue still recurring'}
                        </span>
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatDateShort(fb.submitted_at)}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{fb.comment}</p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleFeedbackSubmit} className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Service Rating
                    </label>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setRating(n)}
                          className={`inline-flex items-center gap-1 border px-2.5 py-1 text-xs font-mono ${
                            rating === n
                              ? 'border-civic-900 bg-civic-900 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:border-civic-900'
                          }`}
                        >
                          <Star className="h-3 w-3" />
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={resolvedConfirm}
                      onChange={(e) => setResolvedConfirm(e.target.checked)}
                      className="h-4 w-4 accent-civic-900"
                    />
                    Issue is actually resolved on the ground
                  </label>
                </div>

                <div>
                  <label htmlFor="feedback-comment" className="block text-xs font-semibold text-slate-700">
                    Field Observation / Comment
                  </label>
                  <textarea
                    id="feedback-comment"
                    rows={2}
                    required
                    minLength={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share whether the repair held up or if the issue recurred..."
                    className="mt-1.5 w-full border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  />
                </div>

                {fbMessage && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {fbMessage}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={fbSubmitting}
                  className="bg-civic-900 px-5 py-2 text-sm font-semibold text-white hover:bg-civic-800 disabled:opacity-60 transition-colors"
                >
                  {fbSubmitting ? 'Saving...' : 'Submit Feedback'}
                </button>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
