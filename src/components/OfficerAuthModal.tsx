import { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { api, setOfficerToken } from '../lib/api';
import type { DemoOfficerSession } from '../types/grip';

interface OfficerAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (session: DemoOfficerSession) => void;
}

const ROLES: Array<{
  role: DemoOfficerSession['role'];
  name: string;
  department: string;
  scope: string;
}> = [
  {
    role: 'Municipal Commissioner',
    name: 'IAS Ananya Sharma',
    department: 'Municipal Commissioner Office',
    scope: 'Full approval authority across wards, root-cause verification, and preventive actions.',
  },
  {
    role: 'Ward Nodal Officer',
    name: 'Shri Sanjay Deshpande',
    department: 'Ward Coordination Cell',
    scope: 'Complaint triage, status updates, cluster review, and field verification.',
  },
  {
    role: 'Department Engineer',
    name: 'Er. Rajesh Kulkarni',
    department: 'Water Supply & Pipeline Engineering Dept',
    scope: 'Technical root-cause verification and intervention completion updates.',
  },
];

export function OfficerAuthModal({
  isOpen,
  onClose,
  onAuthenticated,
}: OfficerAuthModalProps) {
  const [selectedRole, setSelectedRole] =
    useState<DemoOfficerSession['role']>('Municipal Commissioner');
  const [customName, setCustomName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const activePreset = ROLES.find((r) => r.role === selectedRole) ?? ROLES[0];

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const session = await api.demoLogin({
        role: selectedRole,
        officer_name: customName.trim() || activePreset.name,
        department: activePreset.department,
      });
      setOfficerToken(session.token);
      onAuthenticated(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="officer-auth-title"
    >
      <div className="w-full max-w-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-amber-700">
              Demo Authentication · Non-Production Hackathon Access
            </p>
            <h2
              id="officer-auth-title"
              className="mt-1 text-xl font-bold tracking-tight text-slate-900"
            >
              Government Officer Sign-In
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Close sign-in dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleLogin} className="mt-5 space-y-5">
          <p className="text-sm leading-relaxed text-slate-600">
            Select a demo government officer persona to verify AI root-cause hypotheses,
            update complaint statuses, and approve or complete preventive actions. Sessions
            are verified server-side and held only in memory for this demonstration.
          </p>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-semibold text-slate-900">
              Select Officer Role
            </legend>
            {ROLES.map((item) => {
              const active = selectedRole === item.role;
              return (
                <label
                  key={item.role}
                  className={`flex cursor-pointer items-start gap-3 border p-3.5 transition-colors ${
                    active
                      ? 'border-civic-900 bg-civic-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="officer_role"
                    value={item.role}
                    checked={active}
                    onChange={() => setSelectedRole(item.role)}
                    className="mt-1 h-4 w-4 accent-civic-900"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      {item.role} · <span className="font-normal text-slate-600">{item.name}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{item.scope}</p>
                  </div>
                </label>
              );
            })}
          </fieldset>

          <div>
            <label
              htmlFor="officer-name-input"
              className="block text-sm font-medium text-slate-700"
            >
              Officer Display Name (optional)
            </label>
            <input
              id="officer-name-input"
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder={activePreset.name}
              className="mt-1.5 w-full border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-civic-900 focus:outline-none"
            />
          </div>

          {error && (
            <p className="border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 bg-civic-900 px-5 py-2 text-sm font-semibold text-white hover:bg-civic-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'Signing in...' : 'Continue as Officer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
