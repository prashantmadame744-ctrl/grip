import { HelpCircle, X } from 'lucide-react';
import { useState } from 'react';

interface PageGuideBannerProps {
  title: string;
  description: string;
  tip?: string;
}

/**
 * Plain-English orientation strip shown at the top of Officer Workspace screens
 * so non-technical staff immediately understand what a screen does and what to click.
 */
export function PageGuideBanner({ title, description, tip }: PageGuideBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setDismissed(false)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-civic-900"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Show page guide
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-start justify-between gap-4 border border-slate-200 bg-white px-5 py-3.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
          {description}
          {tip ? <span className="font-medium text-civic-800"> {tip}</span> : null}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="shrink-0 p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        aria-label="Hide page guide"
        title="Hide guide"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
