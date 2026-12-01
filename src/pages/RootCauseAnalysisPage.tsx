import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { DemoOfficerSession, IssueCluster } from '../types/grip';
import {
  evidenceStrengthColor,
  formatDateShort,
  formatDateTime,
  priorityColorClass,
  repeatColorClass,
  repeatLabel,
  statusColorClass,
  verificationColorClass,
  verificationLabel,
} from '../components/StatusText';
import type { AppPage } from '../App';

interface RootCauseAnalysisPageProps {
  initialClusterId?: string;
  officerSession: DemoOfficerSession | null;
  onRequestSignIn: () => void;
  onNavigate: (page: AppPage, param?: string) => void;
  onDataChanged: () => void;
}

export function RootCauseAnalysisPage({
  initialClusterId,
  officerSession,
  onRequestSignIn,
  onNavigate,
  onDataChanged,
}: RootCauseAnalysisPageProps) {
  const [clusters, setClusters] = useState<IssueCluster[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialClusterId ?? '');
  const [detail, setDetail] = useState<IssueCluster | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Officer Verification state
  const [officerNotes, setOfficerNotes] = useState('');
  const [isModifying, setIsModifying] = useState(false);
  const [editedHypothesis, setEditedHypothesis] = useState('');
  const [editedInvestigation, setEditedInvestigation] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);

  // Optional Gemini Brief state
  const [briefLoading, setBriefLoading] = useState(false);
  const [geminiBrief, setGeminiBrief] = useState<{
    available: boolean;
    engine: string;
    hypothesis_summary: string;
    evidence_grounded_observations: string[];
    recommended_field_checks: string[];
    caveat: string;
    fallback_reason?: string;
  } | null>(null);

  // Action creation from recommendation
  const [creatingAction, setCreatingAction] = useState(false);
  const [actionCreatedMsg, setActionCreatedMsg] = useState<string | null>(null);

  const loadClusters = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await api.getClusters();
      setClusters(list);
      setSelectedId((prev) => {
        if (initialClusterId && list.some((c) => c.id === initialClusterId)) {
          return initialClusterId;
        }
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? '';
      });
    } finally {
      setLoadingList(false);
    }
  }, [initialClusterId]);

  useEffect(() => {
    loadClusters();
  }, [loadClusters]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) return;
    setLoadingDetail(true);
    setGeminiBrief(null);
    setVerifyMsg(null);
    setActionCreatedMsg(null);
    setIsModifying(false);
    try {
      const d = await api.getClusterDetail(id);
      setDetail(d);
      setEditedHypothesis(d.hypothesis?.hypothesis_text ?? '');
      setEditedInvestigation(d.hypothesis?.suggested_investigation ?? '');
      setOfficerNotes('');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  async function handleVerify(action: 'confirmed' | 'modified' | 'rejected' | 'reopened') {
    if (!detail) return;
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setVerifying(true);
    setVerifyMsg(null);
    try {
      await api.verifyHypothesis(detail.id, {
        action,
        notes: officerNotes,
        hypothesis_text: action === 'modified' ? editedHypothesis : undefined,
        suggested_investigation: action === 'modified' ? editedInvestigation : undefined,
      });
      setIsModifying(false);
      setOfficerNotes('');
      setVerifyMsg(`Recorded officer verification decision: ${action}.`);
      await loadDetail(detail.id);
      await loadClusters();
      onDataChanged();
    } catch (err) {
      setVerifyMsg(err instanceof Error ? err.message : 'Unable to save verification.');
    } finally {
      setVerifying(false);
    }
  }

  async function handleRequestGeminiBrief() {
    if (!detail) return;
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setBriefLoading(true);
    try {
      const res = await api.generateClusterAiBrief(detail.id);
      setGeminiBrief(res);
    } catch (err) {
      setGeminiBrief({
        available: false,
        engine: 'Local Semantic NLP Engine (Fallback)',
        hypothesis_summary: '',
        evidence_grounded_observations: [],
        recommended_field_checks: [],
        caveat:
          err instanceof Error
            ? err.message
            : 'Unable to reach Gemini synthesis endpoint. Local NLP evidence remains active.',
      });
    } finally {
      setBriefLoading(false);
    }
  }

  async function handleCreateActionFromRecommendation(approveImmediately: boolean) {
    if (!detail || !detail.recommendation) return;
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setCreatingAction(true);
    setActionCreatedMsg(null);
    try {
      const defaultDeadline = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
      await api.createPreventiveAction({
        cluster_id: detail.id,
        title: detail.recommendation.identified_issue,
        description: detail.recommendation.suggested_action,
        supporting_evidence: detail.recommendation.supporting_evidence,
        department_id: detail.recommendation.department_id,
        assigned_officer: officerSession.officer_name,
        priority: detail.recommendation.suggested_priority,
        expected_outcome: detail.recommendation.expected_outcome,
        deadline: defaultDeadline,
        approve_immediately: approveImmediately,
      });
      setActionCreatedMsg(
        approveImmediately
          ? 'Preventive action approved and created in Prevention Action Center.'
          : 'Draft preventive action saved for review in Prevention Action Center.'
      );
      await loadDetail(detail.id);
      onDataChanged();
    } catch (err) {
      setActionCreatedMsg(
        err instanceof Error ? err.message : 'Unable to create preventive action.'
      );
    } finally {
      setCreatingAction(false);
    }
  }

  const hyp = detail?.hypothesis;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left Column: Semantic Cluster Selector */}
      <aside className="border border-slate-200 bg-white xl:col-span-4">
        <div className="border-b border-slate-200 px-4 py-3.5">
          <h2 className="text-sm font-bold text-slate-900">
            Detected Issue Clusters ({clusters.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Select a cluster to audit evidence and verify root causes
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {loadingList ? (
            <p className="p-4 text-xs text-slate-500">Loading clusters...</p>
          ) : clusters.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No recurring clusters detected yet.</p>
          ) : (
            clusters.map((c) => {
              const active = c.id === selectedId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`block w-full px-4 py-3.5 text-left transition-colors ${
                    active ? 'bg-civic-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-civic-900">{c.id}</span>
                    <span className="font-mono font-semibold text-slate-800 tabular-nums">
                      {c.complaint_count} reports
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{c.title}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.dominant_ward} · {c.recurring_after_resolution_count} post-closure repeats
                  </p>
                  {c.hypothesis && (
                    <p
                      className={`mt-1 text-xs ${verificationColorClass(
                        c.hypothesis.verification_status
                      )}`}
                    >
                      {verificationLabel(c.hypothesis.verification_status)}
                    </p>
                  )}
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Column: Cluster Investigation Workbench */}
      <section className="space-y-6 xl:col-span-8">
        {loadingDetail || !detail ? (
          <div className="border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {loadingDetail ? 'Loading cluster evidence...' : 'Select an issue cluster on the left.'}
          </div>
        ) : (
          <>
            {/* Cluster Summary & Quantitative Evidence */}
            <div className="border border-slate-200 bg-white p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-start">
                <div>
                  <p className="font-mono text-xs font-semibold text-civic-700">
                    {detail.id} · {detail.category} · {detail.department_name}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">{detail.title}</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Common localities: {detail.common_localities.join(', ') || detail.dominant_ward}
                  </p>
                </div>

                <div className="text-left font-mono sm:text-right tabular-nums">
                  <p className="text-xs text-slate-500">Time Distribution</p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900">
                    {formatDateShort(detail.first_seen_at)} — {formatDateShort(detail.last_seen_at)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Avg cosine similarity: {Math.round(detail.avg_similarity * 100)}%
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500">Total Grouped Complaints</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-civic-900 tabular-nums">
                    {detail.complaint_count}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Previously Resolved</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                    {detail.resolved_count}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Post-Resolution Repeats</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
                    {detail.recurring_after_resolution_count}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Still Open / Active</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
                    {detail.open_count}
                  </p>
                </div>
              </div>
            </div>

            {/* Root-Cause Hypothesis & Officer Verification Panel */}
            {hyp && (
              <div className="border border-slate-200 bg-white p-6 space-y-5">
                <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
                  <div>
                    <p className={`text-xs ${verificationColorClass(hyp.verification_status)}`}>
                      {verificationLabel(hyp.verification_status)}
                      {hyp.verified_by ? ` · Verified by ${hyp.verified_by}` : ''}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900">
                      Root-Cause Hypothesis &amp; Evidence Audit
                    </h3>
                  </div>

                  <div className="text-left text-xs sm:text-right">
                    <p className="text-slate-500">
                      Evidence Strength:{' '}
                      <span className={evidenceStrengthColor(hyp.evidence_strength)}>
                        {hyp.evidence_strength}
                      </span>
                    </p>
                    <p className="mt-0.5 font-mono text-slate-600 tabular-nums">
                      Evidence score: {Math.round(hyp.confidence_score * 100)}% · {hyp.analysis_engine}
                    </p>
                  </div>
                </div>

                {/* Clear Distinction Notice */}
                {hyp.verification_status === 'unverified_hypothesis' && (
                  <div className="flex items-start gap-2.5 border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <p>
                      <strong>AI Hypothesis Only (Not Yet Verified):</strong> This cause is
                      inferred strictly from complaint frequency, location clustering, and
                      post-closure recurrences. Verify field records before confirming or approving
                      departmental interventions.
                    </p>
                  </div>
                )}

                {isModifying ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Revised Root-Cause Statement
                      </label>
                      <textarea
                        rows={3}
                        value={editedHypothesis}
                        onChange={(e) => setEditedHypothesis(e.target.value)}
                        className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Revised Field Investigation Steps
                      </label>
                      <textarea
                        rows={2}
                        value={editedInvestigation}
                        onChange={(e) => setEditedInvestigation(e.target.value)}
                        className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {hyp.verification_status === 'confirmed' ||
                        hyp.verification_status === 'modified'
                          ? 'Verified Root Cause'
                          : 'Potential Root-Cause Hypothesis'}
                      </p>
                      <p className="mt-1 text-sm font-medium leading-relaxed text-slate-900">
                        {hyp.hypothesis_text}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        Suggested Field Investigation
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-slate-700">
                        {hyp.suggested_investigation}
                      </p>
                    </div>
                  </div>
                )}

                {/* Quantitative Supporting Evidence List */}
                <div className="border-t border-slate-200 pt-4">
                  <p className="text-xs font-bold text-slate-900">
                    Supporting Evidence Observed in Database
                  </p>
                  <ul className="mt-2 grid grid-cols-1 gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
                    <li>
                      • <span className="font-mono font-semibold tabular-nums">{hyp.evidence.total_complaints}</span>{' '}
                      semantically similar complaints grouped in cluster
                    </li>
                    <li>
                      • <span className="font-mono font-semibold tabular-nums">{hyp.evidence.ward_concentration_count}</span>{' '}
                      concentrated in {hyp.evidence.dominant_ward}
                    </li>
                    <li>
                      • Recurring across{' '}
                      <span className="font-mono font-semibold tabular-nums">{hyp.evidence.time_span_days}</span>{' '}
                      days ({hyp.evidence.affected_localities.join(', ')})
                    </li>
                    <li>
                      • <span className="font-mono font-semibold tabular-nums">{hyp.evidence.post_resolution_recurrences}</span>{' '}
                      complaint(s) submitted after previous cases were closed
                    </li>
                  </ul>
                  {hyp.evidence.recurring_keywords.length > 0 && (
                    <p className="mt-2 text-xs text-slate-500">
                      Recurring lexical terms: {hyp.evidence.recurring_keywords.join(' · ')}
                    </p>
                  )}
                </div>

                {/* Optional Server-Side Gemini AI Brief */}
                <div className="border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Optional AI Investigation Brief (Server-Side Gemini Synthesis)
                      </p>
                      <p className="text-xs text-slate-500">
                        Synthesizes exact citizen complaint descriptions without inventing external
                        facts. Falls back honestly if external LLM is unavailable.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestGeminiBrief}
                      disabled={briefLoading}
                      className="inline-flex items-center gap-1.5 border border-civic-900 bg-white px-3.5 py-1.5 text-xs font-semibold text-civic-900 hover:bg-civic-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {briefLoading ? 'Generating Brief...' : 'Generate AI Brief'}
                    </button>
                  </div>

                  {geminiBrief && (
                    <div className="mt-3 border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5">
                      <p className="font-semibold text-civic-900">
                        Engine: {geminiBrief.engine}
                      </p>
                      {geminiBrief.available ? (
                        <>
                          <p className="text-sm text-slate-800">{geminiBrief.hypothesis_summary}</p>
                          <div>
                            <p className="font-semibold text-slate-900">Evidence Observations:</p>
                            <ul className="mt-1 space-y-1 text-slate-700">
                              {geminiBrief.evidence_grounded_observations.map((obs, idx) => (
                                <li key={idx}>• {obs}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900">Recommended Field Checks:</p>
                            <ul className="mt-1 space-y-1 text-slate-700">
                              {geminiBrief.recommended_field_checks.map((chk, idx) => (
                                <li key={idx}>• {chk}</li>
                              ))}
                            </ul>
                          </div>
                          <p className="text-amber-800">{geminiBrief.caveat}</p>
                        </>
                      ) : (
                        <div className="text-slate-700">
                          <p className="font-semibold text-amber-800">
                            Fallback Notice: External Gemini synthesis unavailable.
                          </p>
                          <p className="mt-1">{geminiBrief.caveat}</p>
                          {geminiBrief.fallback_reason && (
                            <p className="mt-1 font-mono text-[11px] text-slate-500">
                              Reason: {geminiBrief.fallback_reason}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Officer Verification Controls */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-slate-900">
                      Officer Verification Controls
                    </h4>
                    {!officerSession && (
                      <button
                        type="button"
                        onClick={onRequestSignIn}
                        className="text-xs font-semibold text-amber-700 hover:underline"
                      >
                        Sign in as Demo Officer to verify
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={officerNotes}
                    onChange={(e) => setOfficerNotes(e.target.value)}
                    placeholder="Record field inspection findings or justification for confirming/rejecting..."
                    className="w-full border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-civic-900 focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    {isModifying ? (
                      <>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleVerify('modified')}
                          className="inline-flex items-center gap-1.5 bg-civic-900 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Save Revised Root Cause
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsModifying(false)}
                          className="border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel Edit
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleVerify('confirmed')}
                          className="inline-flex items-center gap-1.5 bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirm Hypothesis
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => setIsModifying(true)}
                          className="inline-flex items-center gap-1.5 border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-civic-900"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Modify Root Cause
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => handleVerify('rejected')}
                          className="inline-flex items-center gap-1.5 border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject Hypothesis
                        </button>
                        {hyp.verification_status !== 'unverified_hypothesis' && (
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => handleVerify('reopened')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reopen
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {verifyMsg && (
                    <p className="text-xs font-semibold text-emerald-700">{verifyMsg}</p>
                  )}

                  {/* Verification Audit History */}
                  {hyp.verification_history.length > 0 && (
                    <div className="mt-3 border-t border-slate-200 pt-3">
                      <p className="text-xs font-semibold text-slate-700">Verification History</p>
                      <ul className="mt-2 divide-y divide-slate-100 text-xs">
                        {hyp.verification_history.map((entry, idx) => (
                          <li key={idx} className="py-2">
                            <div className="flex flex-wrap justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {entry.action.toUpperCase()} · {entry.officer_name} ({entry.officer_role})
                              </span>
                              <span className="font-mono text-slate-500 tabular-nums">
                                {formatDateTime(entry.timestamp)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-600">{entry.notes}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Module 5: Preventive Recommendation Card */}
            {detail.recommendation && (
              <div className="border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <p className="text-xs font-semibold text-civic-700">
                      Preventive Recommendation Engine (Requires Officer Approval)
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900">
                      {detail.recommendation.identified_issue}
                    </h3>
                  </div>
                  <span
                    className={`text-xs ${priorityColorClass(
                      detail.recommendation.suggested_priority
                    )}`}
                  >
                    Suggested Priority: {detail.recommendation.suggested_priority}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-slate-700">
                  {detail.recommendation.suggested_action}
                </p>

                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Responsible Department</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {detail.recommendation.responsible_department}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Expected Outcome</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {detail.recommendation.expected_outcome}
                    </dd>
                  </div>
                </dl>

                {actionCreatedMsg && (
                  <p className="text-xs font-semibold text-emerald-700">{actionCreatedMsg}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    disabled={creatingAction}
                    onClick={() => handleCreateActionFromRecommendation(true)}
                    className="bg-civic-900 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
                  >
                    Approve &amp; Assign Preventive Action
                  </button>
                  <button
                    type="button"
                    disabled={creatingAction}
                    onClick={() => handleCreateActionFromRecommendation(false)}
                    className="border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-civic-900 disabled:opacity-50"
                  >
                    Save as Draft Proposal
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('prevention')}
                    className="text-xs font-medium text-civic-700 hover:underline"
                  >
                    Open Prevention Center ({detail.linked_actions?.length ?? 0} linked) →
                  </button>
                </div>
              </div>
            )}

            {/* Preserved Individual Complaints Table */}
            <div className="border border-slate-200 bg-white p-6">
              <h3 className="text-base font-bold text-slate-900">
                Grouped Member Complaints ({detail.complaints?.length ?? 0})
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Every individual citizen complaint is preserved intact; scores show cosine
                similarity to the cluster centroid.
              </p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2.5 font-semibold">ID</th>
                      <th className="px-3 py-2.5 font-semibold">Complaint &amp; Grouping Reason</th>
                      <th className="px-3 py-2.5 font-semibold">Repeat Class</th>
                      <th className="px-3 py-2.5 font-semibold">Status</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Similarity</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(detail.complaints ?? []).map((m) => (
                      <tr key={m.complaint_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 align-top font-mono font-medium text-civic-900 whitespace-nowrap">
                          {m.complaint_id}
                        </td>
                        <td className="px-3 py-2.5 align-top">
                          <p className="font-semibold text-slate-900">{m.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {m.locality} · {m.grouping_reason}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 align-top whitespace-nowrap">
                          <span className={repeatColorClass(m.repeat_classification)}>
                            {repeatLabel(m.repeat_classification)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 align-top whitespace-nowrap">
                          <span className={statusColorClass(m.status)}>{m.status}</span>
                        </td>
                        <td className="px-3 py-2.5 align-top text-right font-mono font-semibold text-civic-900 tabular-nums">
                          {Math.round(m.similarity_score * 100)}%
                        </td>
                        <td className="px-3 py-2.5 align-top text-right font-mono text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateShort(m.submitted_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
