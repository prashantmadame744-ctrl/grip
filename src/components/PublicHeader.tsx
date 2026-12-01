import type { AppPage } from '../App';

interface PublicHeaderProps {
  activePage: 'landing' | 'citizen' | 'track';
  onNavigate: (page: AppPage) => void;
}

/**
 * Shared 3-zone top navigation bar for all public-facing pages
 * (Landing Page, Citizen Portal, and Complaint Tracking).
 */
export function PublicHeader({ activePage, onNavigate }: PublicHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className="font-display text-lg font-bold tracking-tight text-civic-900 whitespace-nowrap shrink-0"
        >
          GRIP AI
        </button>

        {/* Zone 2: Primary Navigation Links */}
        <nav
          aria-label="Main navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activePage === 'landing'
                ? 'font-semibold text-civic-900'
                : 'hover:text-civic-900'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('citizen')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activePage === 'citizen'
                ? 'font-semibold text-civic-900'
                : 'hover:text-civic-900'
            }`}
          >
            Report an Issue
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className={`transition-colors whitespace-nowrap shrink-0 ${
              activePage === 'track'
                ? 'font-semibold text-civic-900'
                : 'hover:text-civic-900'
            }`}
          >
            Track Complaint
          </button>
          <button
            type="button"
            onClick={() => onNavigate('officer')}
            className="hover:text-civic-900 transition-colors whitespace-nowrap shrink-0"
          >
            Officer Dashboard
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="shrink-0">
          {activePage === 'citizen' ? (
            <button
              type="button"
              onClick={() => onNavigate('track')}
              className="border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-civic-900 hover:text-civic-900 transition-colors whitespace-nowrap shrink-0"
            >
              Track Complaint
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('citizen')}
              className="bg-civic-900 px-4 py-2 text-sm font-semibold text-white hover:bg-civic-800 transition-colors whitespace-nowrap shrink-0"
            >
              Report an Issue
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
