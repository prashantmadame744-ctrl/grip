import { useState } from 'react';
import { ArrowRight, Building2, FileText, Search } from 'lucide-react';
import { PublicHeader } from '../components/PublicHeader';
import type { AnalyticsOverview } from '../types/grip';
import type { AppPage } from '../App';

interface LandingPageProps {
  overview: AnalyticsOverview | null;
  onNavigate: (page: AppPage) => void;
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Citizen Reports a Problem',
    body: 'Residents report an issue in under a minute—with optional anonymity. GRIP AI automatically suggests the right category, department, and urgency.',
  },
  {
    num: '02',
    title: 'Matching Similar Complaints',
    body: 'Even when two citizens use different words for the same street or utility issue, GRIP AI finds the match while keeping every individual complaint intact.',
  },
  {
    num: '03',
    title: 'Spotting True Repeat Problems',
    body: 'Separates duplicate filings, multiple neighbors reporting one outage, and old problems that returned after being marked fixed.',
  },
  {
    num: '04',
    title: 'Explaining Possible Root Causes',
    body: 'Shows officers exact proof—complaint counts, affected streets, and repeat dates. AI ideas stay marked as suggestions until an officer verifies them.',
  },
  {
    num: '05',
    title: 'Approving Long-Term Fixes',
    body: 'Recommends practical departmental fixes like pipeline replacement or route audits, always requiring clear officer approval and ownership.',
  },
  {
    num: '06',
    title: 'Checking If Complaints Drop',
    body: 'Compares weekly complaint numbers before and after a fix alongside citizen ratings so officers can see whether the problem stopped coming back.',
  },
];

export function LandingPage({ overview, onNavigate }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [auditImgFailed, setAuditImgFailed] = useState(false);

  const kpis = overview?.kpis;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <PublicHeader activePage="landing" onNavigate={onNavigate} />

      <main>
        {/* Hero Split Section (2-Column items-stretch) */}
        <section className="mx-auto max-w-7xl px-6 pt-12 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-between lg:col-span-6">
              <div>
                <p className="text-sm font-medium text-civic-700">
                  Civic Governance Intelligence · India Municipal Operations
                </p>
                <h1
                  className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl leading-[1.1]"
                  style={{ textWrap: 'balance' }}
                >
                  From Grievance Resolution to Intelligent Prevention.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                  Traditional portals register, assign, and close complaints one by one—even when
                  the same pipeline bursts or garbage route fails every month. GRIP AI detects
                  semantically related complaints, surfaces evidence-backed root causes for officer
                  verification, and monitors whether preventive interventions actually reduce
                  recurrence.
                </p>
              </div>

              <div className="mt-8 border-t border-slate-200 pt-7">
                <p className="text-sm font-medium text-slate-700">
                  &ldquo;Don&apos;t just resolve complaints. Understand why they keep happening and
                  prevent them from happening again.&rdquo;
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('officer')}
                    className="inline-flex items-center gap-2 bg-civic-900 px-6 py-3 text-sm font-semibold text-white hover:bg-civic-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Open Officer Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('citizen')}
                    className="inline-flex items-center gap-2 border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:border-civic-900 hover:text-civic-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    File Citizen Grievance
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('track')}
                    className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-civic-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    <Search className="h-4 w-4" />
                    Track ID
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_civic_operations_1796101574846.jpg"
                    alt="Modern Indian municipal civic operations center overlooking tree-lined urban boulevards and municipal water towers"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-civic-900 p-8 text-center text-white">
                    <Building2 className="h-12 w-12 text-slate-300" />
                    <p className="mt-3 text-base font-semibold">
                      Municipal Grievance Prevention Architecture
                    </p>
                    <p className="mt-1 text-sm text-slate-300">
                      Semantic Clustering · Root-Cause Verification · Recurrence Monitoring
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full-width Live Database KPI Strip below hero split */}
          <div className="mt-12 grid grid-cols-2 border-y border-slate-200 py-6 md:grid-cols-4 gap-6">
            <div>
              <p className="text-xs font-medium text-slate-500">Grievances Analyzed</p>
              <p className="mt-1.5 font-mono text-3xl font-semibold text-civic-900 tabular-nums">
                {kpis ? kpis.total_complaints : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {kpis
                  ? `${kpis.synthetic_count} synthetic demo · ${kpis.live_user_count} live submitted`
                  : 'Loading live SQLite records'}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Recurring Incidents Flagged</p>
              <p className="mt-1.5 font-mono text-3xl font-semibold text-amber-700 tabular-nums">
                {kpis ? kpis.recurring_incidents : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Post-resolution &amp; multi-citizen patterns
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Active Issue Clusters</p>
              <p className="mt-1.5 font-mono text-3xl font-semibold text-civic-900 tabular-nums">
                {kpis ? kpis.issue_clusters : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Grouped via cosine semantic similarity
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Preventive Actions Tracked</p>
              <p className="mt-1.5 font-mono text-3xl font-semibold text-emerald-700 tabular-nums">
                {kpis
                  ? kpis.completed_preventive_actions + kpis.pending_preventive_actions
                  : '—'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {kpis
                  ? `${kpis.completed_preventive_actions} completed · ${kpis.pending_preventive_actions} active or pending`
                  : 'Before vs. after recurrence tracking'}
              </p>
            </div>
          </div>
        </section>

        {/* How It Works — Numbered Editorial Grid */}
        <section id="how-it-works" className="border-t border-slate-200 bg-slate-50/70 py-16">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-civic-700">End-to-End Civic Workflow</p>
              <h2
                className="mt-2 text-3xl font-bold tracking-tight text-slate-900"
                style={{ textWrap: 'balance' }}
              >
                Six transparent stages from citizen report to verified prevention
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Designed for municipal officers without technical backgrounds: every AI suggestion
                cites exact complaint IDs, ward concentration, and resolution history, and requires
                human verification before action.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
              {WORKFLOW_STEPS.map((step) => (
                <article
                  key={step.num}
                  className="border-t border-slate-300 pt-5"
                >
                  <p className="font-mono text-xs font-semibold text-civic-700">{step.num}.</p>
                  <h3 className="mt-2 text-base font-bold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Dual Experience & Evidence Proof Section */}
        <section className="mx-auto max-w-7xl px-6 py-16">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[260px] overflow-hidden border border-slate-200 bg-slate-100">
                {!auditImgFailed ? (
                  <img
                    src="/src/assets/images/civic_infrastructure_audit_1796101573885.jpg"
                    alt="Municipal ward maps and civil infrastructure water pipeline engineering blueprints on an oak inspection desk"
                    referrerPolicy="no-referrer"
                    onError={() => setAuditImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[260px] flex-col items-center justify-center bg-slate-800 p-6 text-white">
                    <FileText className="h-10 w-10 text-slate-300" />
                    <p className="mt-2 text-sm font-semibold">Ward Infrastructure Root-Cause Audit</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col justify-between lg:col-span-7">
              <div>
                <p className="text-xs font-semibold text-civic-700">Two Dedicated Workspaces</p>
                <h2
                  className="mt-2 text-3xl font-bold tracking-tight text-slate-900"
                  style={{ textWrap: 'balance' }}
                >
                  Built for both citizens seeking accountability and officers managing systemic fixes
                </h2>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div className="border border-slate-200 bg-white p-6">
                  <h3 className="text-lg font-bold text-slate-900">Citizen Grievance Portal</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Submit a service complaint in under a minute without mandatory personal details.
                    Receive a permanent tracking ID, see live status updates, and confirm whether
                    interventions actually resolved the street issue.
                  </p>
                  <div className="mt-5 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onNavigate('citizen')}
                      className="text-sm font-semibold text-civic-900 hover:underline whitespace-nowrap"
                    >
                      Submit Grievance →
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('track')}
                      className="text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      Track by ID
                    </button>
                  </div>
                </div>

                <div className="border border-slate-200 bg-white p-6">
                  <h3 className="text-lg font-bold text-slate-900">Government Officer Suite</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Filter all grievances by ward, department, and repeat type. Investigate AI issue
                    clusters, verify or reject root-cause hypotheses with audit trails, and monitor
                    before-vs-after recurrence trends.
                  </p>
                  <div className="mt-5 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onNavigate('officer')}
                      className="text-sm font-semibold text-civic-900 hover:underline whitespace-nowrap"
                    >
                      Officer Dashboard →
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('root-cause')}
                      className="text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      Root-Cause Lab
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-6 py-8 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-sm font-bold text-civic-900">GRIP AI</p>
            <p className="mt-1 text-xs text-slate-500">
              Grievance Root-Cause Intelligence &amp; Repeat-Complaint Prevention · Prototype loaded
              with clearly labeled synthetic Indian municipal datasets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600">
            <button type="button" onClick={() => onNavigate('citizen')} className="hover:text-civic-900">
              Citizen Portal
            </button>
            <button type="button" onClick={() => onNavigate('track')} className="hover:text-civic-900">
              Complaint Tracking
            </button>
            <button type="button" onClick={() => onNavigate('officer')} className="hover:text-civic-900">
              Officer Dashboard
            </button>
            <button type="button" onClick={() => onNavigate('intelligence')} className="hover:text-civic-900">
              AI Intelligence
            </button>
            <button type="button" onClick={() => onNavigate('prevention')} className="hover:text-civic-900">
              Prevention Center
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
