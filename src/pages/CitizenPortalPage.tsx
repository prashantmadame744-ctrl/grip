import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Sparkles } from 'lucide-react';
import { PublicHeader } from '../components/PublicHeader';
import { api } from '../lib/api';
import { QUICK_DEMO_COMPLAINTS, WARD_LOCATION_PRESETS } from '../lib/constants';
import {
  COMPLAINT_CATEGORIES,
  type ComplaintRecord,
  type Department,
  type PriorityLevel,
  type RepeatClassification,
  type SimilarComplaintMatch,
} from '../types/grip';
import {
  formatDateShort,
  priorityColorClass,
  repeatColorClass,
  repeatLabel,
} from '../components/StatusText';
import type { AppPage } from '../App';

interface CitizenPortalPageProps {
  onNavigate: (page: AppPage, param?: string) => void;
  onDataChanged: () => void;
}

export function CitizenPortalPage({ onNavigate, onDataChanged }: CitizenPortalPageProps) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Water Supply');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [stateVal, setStateVal] = useState('Maharashtra');
  const [district, setDistrict] = useState('Pune');
  const [ward, setWard] = useState('Ward 4 (Kothrud West)');
  const [locality, setLocality] = useState('Paud Road Junction');
  const [submittedDate, setSubmittedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [citizenName, setCitizenName] = useState('');

  const [aiPreview, setAiPreview] = useState<{
    category: string;
    department: string;
    keywords: string[];
    priority: PriorityLevel;
    extracted_location: string | null;
    confidence: number;
    explanation: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const [confirmation, setConfirmation] = useState<{
    complaint: ComplaintRecord;
    ai_classification: {
      category: string;
      department: string;
      keywords: string[];
      priority: PriorityLevel;
      explanation: string;
    };
    repeat_detection: {
      classification: string;
      explanation: string;
      is_repeat_incident: boolean;
      similar_matches: SimilarComplaintMatch[];
    };
  } | null>(null);

  useEffect(() => {
    api.getDepartments().then(setDepartments).catch(() => {});
  }, []);

  function applyQuickScenario(idx: number) {
    const sc = QUICK_DEMO_COMPLAINTS[idx];
    const loc = WARD_LOCATION_PRESETS[sc.locationIndex];
    setTitle(sc.title);
    setDescription(sc.description);
    setCategory(sc.category);
    setStateVal(loc.state);
    setDistrict(loc.district);
    setWard(loc.ward);
    setLocality(loc.locality);
    setDepartmentId('');
    setAiPreview(null);
    setError(null);
  }

  function handleWardPresetChange(selectedWard: string) {
    setWard(selectedWard);
    const match = WARD_LOCATION_PRESETS.find((l) => l.ward === selectedWard);
    if (match) {
      setStateVal(match.state);
      setDistrict(match.district);
      setLocality(match.locality);
    }
  }

  async function runAiClassifyPreview() {
    if (!title.trim() && !description.trim()) {
      setError('Enter a short title or description first so GRIP AI can suggest a category.');
      return;
    }
    setError(null);
    setPreviewLoading(true);
    try {
      const res = await api.classifyPreview(title, description);
      setAiPreview(res);
      setCategory(res.category);
      const matchedDept = departments.find((d) => d.name === res.department);
      if (matchedDept) setDepartmentId(String(matchedDept.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to classify complaint.');
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const submittedIso = submittedDate
        ? new Date(`${submittedDate}T${new Date().toISOString().slice(11)}`).toISOString()
        : new Date().toISOString();

      const res = await api.submitComplaint({
        title,
        description,
        category,
        department_id: departmentId ? Number(departmentId) : null,
        state: stateVal,
        district,
        ward,
        locality,
        submitted_at: submittedIso,
        is_anonymous: isAnonymous,
        submitted_by: isAnonymous ? undefined : citizenName,
      });
      setConfirmation(res);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit grievance.');
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setConfirmation(null);
    setTitle('');
    setDescription('');
    setAiPreview(null);
    setError(null);
  }

  function copyComplaintId(id: string) {
    navigator.clipboard?.writeText(id).then(() => {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    });
  }

  return (
    <div className="min-h-screen bg-slate-50/70">
      <PublicHeader activePage="citizen" onNavigate={onNavigate} />

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold text-civic-700">Citizen Grievance Portal</p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900">
            Report a Local Civic Issue
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Tell us what went wrong and where it happened. No phone number or personal ID is
            required. Right after you submit, you will receive a tracking ID and see if neighbors
            in your ward reported the same problem.
          </p>
        </div>

        {confirmation ? (
          <section className="mt-8 space-y-6">
            <div className="border border-emerald-200 bg-white p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
                  <div>
                    <p className="text-xs font-semibold text-emerald-700">
                      Grievance Registered in Database
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">
                      {confirmation.complaint.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {confirmation.complaint.ward} · {confirmation.complaint.locality} · Submitted{' '}
                      {formatDateShort(confirmation.complaint.submitted_at)}
                    </p>
                  </div>
                </div>

                <div className="border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-xs text-slate-500">Unique Complaint ID</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-mono text-lg font-semibold text-civic-900 tabular-nums">
                      {confirmation.complaint.id}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyComplaintId(confirmation.complaint.id)}
                      className="p-1 text-slate-500 hover:text-civic-900"
                      title="Copy Complaint ID"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                  {copiedId && <p className="mt-1 text-xs text-emerald-700">Copied to clipboard</p>}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    AI Classification Summary
                  </h3>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                      <dt className="text-slate-500">Assigned Category</dt>
                      <dd className="font-medium text-slate-900">{confirmation.complaint.category}</dd>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                      <dt className="text-slate-500">Department</dt>
                      <dd className="text-right font-medium text-slate-900">
                        {confirmation.complaint.department_name}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 border-b border-slate-100 pb-2">
                      <dt className="text-slate-500">Suggested Priority</dt>
                      <dd className={priorityColorClass(confirmation.complaint.priority)}>
                        {confirmation.complaint.priority}
                      </dd>
                    </div>
                    <div className="pt-1">
                      <dt className="text-xs text-slate-500">Detected Keywords</dt>
                      <dd className="mt-1 text-xs text-slate-700">
                        {confirmation.complaint.ai_keywords.length > 0
                          ? confirmation.complaint.ai_keywords.join(' · ')
                          : 'General civic report'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Repeat-Incident &amp; Semantic Check
                  </h3>
                  <p
                    className={`mt-3 text-sm ${repeatColorClass(
                      confirmation.repeat_detection.classification as RepeatClassification
                    )}`}
                  >
                    {repeatLabel(
                      confirmation.repeat_detection.classification as RepeatClassification
                    )}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {confirmation.repeat_detection.explanation}
                  </p>
                  <p className="mt-3 text-xs text-slate-500">
                    Individual record preserved — GRIP AI never deletes or silently merges citizen
                    complaints.
                  </p>
                </div>
              </div>

              {confirmation.repeat_detection.similar_matches.length > 0 && (
                <div className="mt-6 border-t border-slate-200 pt-5">
                  <h3 className="text-sm font-bold text-slate-900">
                    Semantically Related Grievances Detected ({confirmation.repeat_detection.similar_matches.length})
                  </h3>
                  <div className="mt-3 divide-y divide-slate-200 border border-slate-200">
                    {confirmation.repeat_detection.similar_matches.map((m) => (
                      <div
                        key={m.complaint_id}
                        className="flex flex-col justify-between gap-2 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            <span className="font-mono text-xs text-civic-700">
                              {m.complaint_id}
                            </span>{' '}
                            · {m.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {m.ward} · {m.locality} · Status: {m.status} · {m.explanation}
                          </p>
                        </div>
                        <div className="shrink-0 font-mono text-sm font-semibold text-civic-900 tabular-nums">
                          {Math.round(m.similarity_score * 100)}% match
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-slate-200 pt-5">
                <button
                  type="button"
                  onClick={() => onNavigate('track', confirmation.complaint.id)}
                  className="bg-civic-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-civic-800 transition-colors whitespace-nowrap"
                >
                  Track This Complaint
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('officer')}
                  className="border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:border-civic-900 transition-colors whitespace-nowrap"
                >
                  View in Officer Dashboard
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-2 text-sm font-medium text-civic-700 hover:underline whitespace-nowrap"
                >
                  Submit Another Grievance
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
            <form
              onSubmit={handleSubmit}
              className="border border-slate-200 bg-white p-6 lg:col-span-8 space-y-6"
            >
              {/* Quick-fill demo presets for hackathon evaluation */}
              <div className="border-b border-slate-200 pb-5">
                <p className="text-xs font-semibold text-slate-500">
                  Quick-Fill Test Scenarios (Optional)
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {QUICK_DEMO_SCENARIOS.map((sc, idx) => (
                    <button
                      key={sc.label}
                      type="button"
                      onClick={() => applyQuickScenario(idx)}
                      className="border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-civic-900 hover:text-civic-900 transition-colors whitespace-nowrap"
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="complaint-title"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Complaint Title <span className="text-red-700">*</span>
                </label>
                <input
                  id="complaint-title"
                  type="text"
                  required
                  minLength={5}
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Streetlights are not functioning near 12th Main"
                  className="mt-1.5 w-full border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-4">
                  <label
                    htmlFor="complaint-description"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Problem Description <span className="text-red-700">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={runAiClassifyPreview}
                    disabled={previewLoading}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-civic-700 hover:text-civic-900 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {previewLoading ? 'Analyzing...' : 'Auto-Classify with AI'}
                  </button>
                </div>
                <textarea
                  id="complaint-description"
                  required
                  minLength={12}
                  maxLength={3000}
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe what is happening, how long it has persisted, and whether a previous repair failed..."
                  className="mt-1.5 w-full border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                />
              </div>

              {aiPreview && (
                <div className="border border-civic-100 bg-civic-50 p-4 text-sm">
                  <p className="font-semibold text-civic-900">
                    AI Classification Preview · {aiPreview.category} ·{' '}
                    <span className={priorityColorClass(aiPreview.priority)}>
                      {aiPreview.priority} Priority
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-700">{aiPreview.explanation}</p>
                  <p className="mt-1.5 text-xs text-slate-600">
                    Suggested Department: <span className="font-medium">{aiPreview.department}</span>
                    {aiPreview.extracted_location
                      ? ` · Location cue: ${aiPreview.extracted_location}`
                      : ''}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="complaint-category"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Category <span className="text-red-700">*</span>
                  </label>
                  <select
                    id="complaint-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1.5 w-full border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  >
                    {COMPLAINT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="complaint-department"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Department (Auto-matched if left default)
                  </label>
                  <select
                    id="complaint-department"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="mt-1.5 w-full border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  >
                    <option value="">Auto-route based on category</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="complaint-state"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    State <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="complaint-state"
                    type="text"
                    required
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    className="mt-1.5 w-full border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="complaint-district"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    District / City <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="complaint-district"
                    type="text"
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="mt-1.5 w-full border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="complaint-ward"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Municipal Ward <span className="text-red-700">*</span>
                  </label>
                  <select
                    id="complaint-ward"
                    value={ward}
                    onChange={(e) => handleWardPresetChange(e.target.value)}
                    className="mt-1.5 w-full border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  >
                    {SAMPLE_LOCATIONS.map((loc) => (
                      <option key={loc.ward} value={loc.ward}>
                        {loc.ward}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="complaint-locality"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Locality / Landmark <span className="text-red-700">*</span>
                  </label>
                  <input
                    id="complaint-locality"
                    type="text"
                    required
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    placeholder="e.g., Sector 3 Market Lane"
                    className="mt-1.5 w-full border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="complaint-date"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Submission Date
                  </label>
                  <input
                    id="complaint-date"
                    type="date"
                    value={submittedDate}
                    onChange={(e) => setSubmittedDate(e.target.value)}
                    className="mt-1.5 w-full border border-slate-300 px-3 py-2.5 font-mono text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  />
                </div>

                <div className="flex flex-col justify-end">
                  <label className="flex cursor-pointer items-center gap-2.5 py-2.5 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="h-4 w-4 accent-civic-900"
                    />
                    Submit anonymously (recommended for demo)
                  </label>
                </div>
              </div>

              {!isAnonymous && (
                <div>
                  <label
                    htmlFor="citizen-name"
                    className="block text-sm font-semibold text-slate-900"
                  >
                    Display Name (Optional)
                  </label>
                  <input
                    id="citizen-name"
                    type="text"
                    value={citizenName}
                    onChange={(e) => setCitizenName(e.target.value)}
                    placeholder="e.g., Meena Joshi"
                    className="mt-1.5 w-full border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <p className="border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-5">
                <p className="text-xs text-slate-500">
                  Privacy notice: No phone number, email, or Aadhaar ID is collected.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-civic-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-civic-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                >
                  {submitting ? 'Submitting & Analyzing...' : 'Submit Grievance'}
                </button>
              </div>
            </form>

            {/* Right contextual guide */}
            <aside className="space-y-6 lg:col-span-4">
              <div className="border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-slate-900">
                  What happens after you submit?
                </h2>
                <ol className="mt-4 space-y-3.5 text-sm text-slate-600">
                  <li>
                    <span className="font-mono text-xs font-semibold text-civic-700">01.</span>{' '}
                    You receive a unique Complaint ID immediately for status tracking.
                  </li>
                  <li>
                    <span className="font-mono text-xs font-semibold text-civic-700">02.</span>{' '}
                    The NLP classifier verifies category, department, and urgency cues.
                  </li>
                  <li>
                    <span className="font-mono text-xs font-semibold text-civic-700">03.</span>{' '}
                    Semantic similarity compares your description against prior reports in your ward
                    without merging your ticket.
                  </li>
                  <li>
                    <span className="font-mono text-xs font-semibold text-civic-700">04.</span>{' '}
                    If a recurring cluster emerges, officers investigate the underlying root cause
                    and log preventive repairs.
                  </li>
                </ol>
              </div>

              <div className="border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-bold text-slate-900">Already have a Complaint ID?</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Check live status updates, departmental remarks, and whether a preventive action
                  has been approved for your ward.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('track')}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-civic-900 hover:underline"
                >
                  Open Complaint Tracking →
                </button>
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
