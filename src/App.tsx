import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  FilePlus2,
  GitBranch,
  Home,
  LogOut,
  Menu,
  RotateCcw,
  Search,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { api, setOfficerToken } from './lib/api';
import type { AnalyticsOverview, DemoOfficerSession } from './types/grip';
import { OfficerAuthModal } from './components/OfficerAuthModal';
import { LandingPage } from './pages/LandingPage';
import { CitizenPortalPage } from './pages/CitizenPortalPage';
import { ComplaintTrackingPage } from './pages/ComplaintTrackingPage';
import { OfficerDashboardPage } from './pages/OfficerDashboardPage';
import { AiIntelligencePage } from './pages/AiIntelligencePage';
import { RootCauseAnalysisPage } from './pages/RootCauseAnalysisPage';
import { PreventionCenterPage } from './pages/PreventionCenterPage';

export type AppPage =
  | 'landing'
  | 'citizen'
  | 'track'
  | 'officer'
  | 'intelligence'
  | 'root-cause'
  | 'prevention';

const OFFICER_PAGES: Array<{
  id: AppPage;
  label: string;
  breadcrumb: string;
  icon: typeof ClipboardList;
}> = [
  {
    id: 'officer',
    label: 'Officer Dashboard',
    breadcrumb: 'Officer Workspace / Grievance Registry',
    icon: ClipboardList,
  },
  {
    id: 'intelligence',
    label: 'AI Intelligence',
    breadcrumb: 'Officer Workspace / AI Intelligence & Trends',
    icon: BarChart3,
  },
  {
    id: 'root-cause',
    label: 'Root-Cause Analysis',
    breadcrumb: 'Officer Workspace / Root-Cause Investigation',
    icon: GitBranch,
  },
  {
    id: 'prevention',
    label: 'Prevention Center',
    breadcrumb: 'Officer Workspace / Prevention Action Center',
    icon: Wrench,
  },
];

function parseHashRoute(): { page: AppPage; param?: string } {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return { page: 'landing' };
  const [pagePart, paramPart] = raw.split('/');
  const validPages: AppPage[] = [
    'landing',
    'citizen',
    'track',
    'officer',
    'intelligence',
    'root-cause',
    'prevention',
  ];
  if (validPages.includes(pagePart as AppPage)) {
    return {
      page: pagePart as AppPage,
      param: paramPart ? decodeURIComponent(paramPart) : undefined,
    };
  }
  return { page: 'landing' };
}

export default function App() {
  const initialRoute = parseHashRoute();
  const [page, setPage] = useState<AppPage>(initialRoute.page);
  const [routeParam, setRouteParam] = useState<string | undefined>(initialRoute.param);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [officerSession, setOfficerSession] = useState<DemoOfficerSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resettingData, setResettingData] = useState(false);

  const refreshOverview = useCallback(async () => {
    try {
      const data = await api.getAnalyticsOverview();
      setOverview(data);
    } catch {
      // handled gracefully in child views
    }
  }, []);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      setPage(parsed.page);
      setRouteParam(parsed.param);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function navigate(target: AppPage, param?: string) {
    setPage(target);
    setRouteParam(param);
    setMobileMenuOpen(false);
    const nextHash = param ? `#${target}/${encodeURIComponent(param)}` : `#${target}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }

  async function handleSignOut() {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setOfficerToken(null);
    setOfficerSession(null);
  }

  async function handleResetDemoData() {
    if (!officerSession) {
      setAuthModalOpen(true);
      return;
    }
    setResettingData(true);
    try {
      await api.reseedDemoData();
      await refreshOverview();
      // Force reload current officer view cleanly via navigation key
      setPage((curr) => curr);
    } finally {
      setResettingData(false);
    }
  }

  // Standalone public pages
  if (page === 'landing') {
    return (
      <>
        <LandingPage overview={overview} onNavigate={navigate} />
        <OfficerAuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={setOfficerSession}
        />
      </>
    );
  }

  if (page === 'citizen') {
    return (
      <>
        <CitizenPortalPage onNavigate={navigate} onDataChanged={refreshOverview} />
        <OfficerAuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={setOfficerSession}
        />
      </>
    );
  }

  if (page === 'track') {
    return (
      <>
        <ComplaintTrackingPage initialComplaintId={routeParam} onNavigate={navigate} />
        <OfficerAuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={setOfficerSession}
        />
      </>
    );
  }

  // Officer Workspace Shell (Sidebar + Breadcrumb Top Bar + Full-Width Content Canvas)
  const currentMeta =
    OFFICER_PAGES.find((p) => p.id === page) ?? OFFICER_PAGES[0];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar (256px) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-civic-950 text-slate-100 lg:flex">
        <div className="border-b border-white/10 px-5 py-4">
          <button
            type="button"
            onClick={() => navigate('landing')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap"
          >
            GRIP AI
          </button>
          <p className="mt-1 text-xs text-slate-400">Government Officer Suite</p>
        </div>

        <nav aria-label="Officer workspace navigation" className="flex-1 space-y-1 px-3 py-4">
          {OFFICER_PAGES.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/12 text-white'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}

          <div className="my-4 border-t border-white/10 pt-4 space-y-1">
            <p className="px-3 pb-1 text-[11px] font-medium text-slate-400">Public Portals</p>
            <button
              type="button"
              onClick={() => navigate('citizen')}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-xs font-medium text-slate-300 hover:bg-white/6 hover:text-white whitespace-nowrap"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              Citizen Grievance Portal
            </button>
            <button
              type="button"
              onClick={() => navigate('track')}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-xs font-medium text-slate-300 hover:bg-white/6 hover:text-white whitespace-nowrap"
            >
              <Search className="h-4 w-4 shrink-0" />
              Complaint Tracking
            </button>
            <button
              type="button"
              onClick={() => navigate('landing')}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-xs font-medium text-slate-300 hover:bg-white/6 hover:text-white whitespace-nowrap"
            >
              <Home className="h-4 w-4 shrink-0" />
              Platform Overview
            </button>
          </div>
        </nav>

        {/* Demo Authentication & Synthetic Data Footer */}
        <div className="border-t border-white/10 p-4 text-xs space-y-3">
          {officerSession ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-amber-300">
                Demo Auth · Non-Production
              </p>
              <p className="font-semibold text-white">{officerSession.officer_name}</p>
              <p className="text-[11px] text-slate-300">{officerSession.role}</p>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={handleResetDemoData}
                  disabled={resettingData}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-300 hover:text-white disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {resettingData ? 'Resetting...' : 'Reset Demo DB'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-400">
                Read-only preview mode. Sign in with Demo Auth to verify root causes or update
                actions.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="flex w-full items-center justify-center gap-1.5 bg-white px-3 py-2 text-xs font-semibold text-civic-950 hover:bg-slate-100 transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                Officer Demo Sign-In
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex w-64 flex-col bg-civic-950 text-slate-100">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <span className="font-display text-lg font-bold text-white">GRIP AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-300 hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {OFFICER_PAGES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm font-medium ${
                      page === item.id ? 'bg-white/12 text-white' : 'text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
              <div className="mt-4 border-t border-white/10 pt-4 space-y-1">
                <button
                  type="button"
                  onClick={() => navigate('citizen')}
                  className="block w-full px-3 py-2 text-left text-xs text-slate-300"
                >
                  Citizen Grievance Portal
                </button>
                <button
                  type="button"
                  onClick={() => navigate('track')}
                  className="block w-full px-3 py-2 text-left text-xs text-slate-300"
                >
                  Complaint Tracking
                </button>
                <button
                  type="button"
                  onClick={() => navigate('landing')}
                  className="block w-full px-3 py-2 text-left text-xs text-slate-300"
                >
                  Platform Overview
                </button>
              </div>
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Contextual Top Breadcrumb Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500">{currentMeta.breadcrumb}</p>
              <h1 className="truncate text-lg font-bold tracking-tight text-slate-900">
                {currentMeta.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('citizen')}
              className="hidden sm:inline-flex items-center border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-civic-900 transition-colors whitespace-nowrap shrink-0"
            >
              + New Grievance
            </button>
            {officerSession ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="bg-civic-50 border border-civic-100 px-3.5 py-2 text-xs font-semibold text-civic-900 hover:bg-civic-100 transition-colors whitespace-nowrap shrink-0"
              >
                {officerSession.role}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="bg-civic-900 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 transition-colors whitespace-nowrap shrink-0"
              >
                Officer Sign-In
              </button>
            )}
          </div>
        </header>

        {/* Synthetic Dataset Disclosure Bar */}
        <div className="border-b border-slate-200 bg-slate-100/80 px-6 py-2 text-xs text-slate-600">
          Dataset Notice: Pre-loaded municipal complaints are clearly marked as{' '}
          <strong className="font-semibold text-slate-800">synthetic demonstration records</strong>{' '}
          ({overview?.kpis.synthetic_count ?? 0} synthetic · {overview?.kpis.live_user_count ?? 0}{' '}
          live citizen submissions). Officer actions use non-production demo authentication.
        </div>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-6">
          {page === 'officer' && (
            <OfficerDashboardPage
              overview={overview}
              officerSession={officerSession}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onNavigate={navigate}
              onDataChanged={refreshOverview}
            />
          )}

          {page === 'intelligence' && (
            <AiIntelligencePage
              overview={overview}
              officerSession={officerSession}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onNavigate={navigate}
              onDataChanged={refreshOverview}
            />
          )}

          {page === 'root-cause' && (
            <RootCauseAnalysisPage
              initialClusterId={routeParam}
              officerSession={officerSession}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onNavigate={navigate}
              onDataChanged={refreshOverview}
            />
          )}

          {page === 'prevention' && (
            <PreventionCenterPage
              officerSession={officerSession}
              onRequestSignIn={() => setAuthModalOpen(true)}
              onDataChanged={refreshOverview}
            />
          )}
        </main>
      </div>

      <OfficerAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={setOfficerSession}
      />
    </div>
  );
}
