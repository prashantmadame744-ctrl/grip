import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { AnalyticsOverview, DemoOfficerSession } from '../types/grip';
import {
  evidenceStrengthColor,
  verificationColorClass,
  verificationLabel,
} from '../components/StatusText';
import type { AppPage } from '../App';

interface AiIntelligencePageProps {
  overview: AnalyticsOverview | null;
  officerSession: DemoOfficerSession | null;
  onRequestSignIn: () => void;
  onNavigate: (page: AppPage, param?: string) => void;
  onDataChanged: () => void;
}

export function AiIntelligencePage({
  overview,
  officerSession,
  onRequestSignIn,
  onNavigate,
  onDataChanged,
}: AiIntelligencePageProps) {
  const [threshold, setThreshold] = useState(0.45);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildNotice, setRebuildNotice] = useState<string | null>(null);

  if (!overview) {
    return (
      <div className="border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading grievance analytics...
      </div>
    );
  }

  async function handleRecalculateClusters() {
    if (!officerSession) {
      onRequestSignIn();
      return;
    }
    setRebuilding(true);
    setRebuildNotice(null);
    try {
      const res = await api.rebuildClusters(threshold);
      setRebuildNotice(res.message);
      onDataChanged();
    } catch (err) {
      setRebuildNotice(err instanceof Error ? err.message : 'Unable to recalculate clusters.');
    } finally {
      setRebuilding(false);
    }
  }

  const shortWardData = overview.by_ward.map((w) => ({
    ...w,
    shortWard: w.ward.replace(/\s*\(.+\)/, ''),
  }));

  return (
    <div className="space-y-6">
      {/* Top Semantic Clustering Sensitivity Control */}
      <section className="flex flex-col justify-between gap-4 border border-slate-200 bg-white p-5 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Semantic Clustering &amp; Similarity Configuration
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Adjust the cosine similarity threshold used to group semantically related grievances
            into recurring issue clusters without merging original citizen tickets.
          </p>
          {rebuildNotice && (
            <p className="mt-2 text-xs font-semibold text-emerald-700">{rebuildNotice}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <label htmlFor="cluster-threshold" className="text-xs font-medium text-slate-600">
              Cosine Threshold:
            </label>
            <input
              id="cluster-threshold"
              type="range"
              min={0.3}
              max={0.75}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-32 accent-civic-900"
            />
            <span className="font-mono text-sm font-semibold text-civic-900 tabular-nums">
              {Math.round(threshold * 100)}%
            </span>
          </div>

          <button
            type="button"
            onClick={handleRecalculateClusters}
            disabled={rebuilding}
            className="inline-flex items-center gap-1.5 bg-civic-900 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
            {rebuilding ? 'Recalculating...' : 'Re-Run Clustering'}
          </button>
        </div>
      </section>

      {/* Recurring Incident Alerts */}
      <section className="border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <h2 className="text-base font-bold text-slate-900">
              Active Recurring Incident Alerts ({overview.recurring_alerts.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('root-cause')}
            className="text-xs font-semibold text-civic-700 hover:underline whitespace-nowrap"
          >
            Open Root-Cause Workbench →
          </button>
        </div>

        <div className="mt-4 divide-y divide-slate-200">
          {overview.recurring_alerts.map((alert) => (
            <div
              key={alert.cluster_id}
              className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-civic-900">{alert.cluster_id}</span>
                  <span aria-hidden="true">·</span>
                  <span>{alert.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{alert.ward}</span>
                </div>
                <p className="mt-1 text-sm font-bold text-slate-900">{alert.title}</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Evidence strength:{' '}
                  <span className={evidenceStrengthColor(alert.evidence_strength)}>
                    {alert.evidence_strength}
                  </span>{' '}
                  ·{' '}
                  <span className={verificationColorClass(alert.verification_status)}>
                    {verificationLabel(alert.verification_status)}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-6 shrink-0">
                <div className="text-right font-mono tabular-nums">
                  <p className="text-sm font-semibold text-slate-900">
                    {alert.complaint_count} complaints
                  </p>
                  <p className="text-xs text-red-700">
                    {alert.post_resolution_recurrences} post-closure repeats
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('root-cause', alert.cluster_id)}
                  className="border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:border-civic-900 hover:text-civic-900 transition-colors whitespace-nowrap"
                >
                  Investigate
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Charts Row 1: Category Distribution + Trends Over Time */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            Complaint Category Distribution
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Total grievances versus flagged recurring incidents by civic category
          </p>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overview.by_category}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={120}
                  tick={{ fontSize: 11, fill: '#0f172a' }}
                />
                <Tooltip
                  contentStyle={{
                    borderColor: '#cbd5e1',
                    borderRadius: 0,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="total" name="Total Complaints" fill="#0f2942" />
                <Bar dataKey="recurring" name="Recurring Flagged" fill="#d97706" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            Weekly Complaint &amp; Recurrence Trend (8 Weeks)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Weekly inflow of total complaints, resolved tickets, and recurring incidents
          </p>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={overview.trends_over_time}
                margin={{ top: 8, right: 20, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    borderColor: '#cbd5e1',
                    borderRadius: 0,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Total Submitted"
                  stroke="#0f2942"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="recurring"
                  name="Recurring Incidents"
                  stroke="#b91c1c"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="resolved"
                  name="Resolved / Closed"
                  stroke="#15803d"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Interactive Charts Row 2: Ward Distribution + Repeat-Incident Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">Ward-Wise Complaint Concentration</h2>
          <p className="mt-1 text-xs text-slate-500">
            Identifies geographic hotspots where repeat grievances cluster
          </p>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={shortWardData}
                margin={{ top: 8, right: 20, left: 0, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="shortWard" tick={{ fontSize: 11, fill: '#0f172a' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.ward ?? ''
                  }
                  contentStyle={{
                    borderColor: '#cbd5e1',
                    borderRadius: 0,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="total" name="Total" fill="#173a5e" />
                <Bar dataKey="open" name="Active Open" fill="#b91c1c" />
                <Bar dataKey="recurring" name="Recurring" fill="#d97706" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="border border-slate-200 bg-white p-5">
          <h2 className="text-base font-bold text-slate-900">
            Repeat-Incident Distinction Breakdown
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            How GRIP AI separates duplicates, multi-citizen reports, post-closure recurrences, and
            unrelated incidents
          </p>
          <div className="mt-5 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overview.repeat_breakdown}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 20, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={155}
                  tick={{ fontSize: 11, fill: '#0f172a' }}
                />
                <Tooltip
                  contentStyle={{
                    borderColor: '#cbd5e1',
                    borderRadius: 0,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" name="Grievances" fill="#2563a1" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Department-Wise Statistics Table */}
      <section className="border border-slate-200 bg-white p-5">
        <h2 className="text-base font-bold text-slate-900">Department-Wise Complaint Statistics</h2>
        <p className="mt-1 text-xs text-slate-500">
          Disposal rate versus recurring incident load across municipal departments
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3.5 py-2.5 font-semibold">Department</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Total</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Open / Active</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Resolved / Closed</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Recurring Flagged</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Resolution Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
              {overview.by_department.map((dept) => (
                <tr key={dept.department} className="hover:bg-slate-50">
                  <td className="px-3.5 py-2.5 font-sans font-medium text-slate-900">
                    {dept.department}
                  </td>
                  <td className="px-3.5 py-2.5 text-right text-slate-800">{dept.total}</td>
                  <td className="px-3.5 py-2.5 text-right text-red-700">{dept.open}</td>
                  <td className="px-3.5 py-2.5 text-right text-emerald-700">{dept.resolved}</td>
                  <td className="px-3.5 py-2.5 text-right text-amber-700">{dept.recurring}</td>
                  <td className="px-3.5 py-2.5 text-right font-semibold text-civic-900">
                    {dept.resolution_rate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
