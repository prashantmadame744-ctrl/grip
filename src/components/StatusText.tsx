import type {
  ActionStatus,
  ComplaintStatus,
  EvidenceStrength,
  PriorityLevel,
  RepeatClassification,
  VerificationStatus,
} from '../types/grip';

/**
 * Plain-English formatting and color helpers used across citizen and officer pages.
 * Keeps wording friendly, consistent, and free of technical jargon.
 */

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function statusColorClass(status: ComplaintStatus): string {
  switch (status) {
    case 'Resolved':
    case 'Closed':
      return 'text-emerald-700 font-semibold';
    case 'In Progress':
    case 'Under Review':
      return 'text-amber-700 font-semibold';
    case 'Reopened':
      return 'text-red-700 font-semibold';
    case 'Open':
    default:
      return 'text-red-700 font-semibold';
  }
}

export function priorityColorClass(priority: PriorityLevel): string {
  switch (priority) {
    case 'Critical':
      return 'text-red-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-semibold';
    case 'Medium':
      return 'text-slate-700 font-medium';
    case 'Low':
    default:
      return 'text-slate-500 font-normal';
  }
}

export function repeatLabel(type: RepeatClassification): string {
  switch (type) {
    case 'recurring_after_resolution':
      return 'Came Back After Fix';
    case 'multi_citizen_incident':
      return 'Multiple Reports (Same Issue)';
    case 'duplicate_submission':
      return 'Possible Duplicate';
    case 'new_unrelated':
    default:
      return 'New Issue';
  }
}

export function repeatColorClass(type: RepeatClassification): string {
  switch (type) {
    case 'recurring_after_resolution':
      return 'text-red-700 font-semibold';
    case 'multi_citizen_incident':
      return 'text-amber-700 font-semibold';
    case 'duplicate_submission':
      return 'text-slate-600 font-medium';
    case 'new_unrelated':
    default:
      return 'text-slate-500';
  }
}

export function verificationLabel(status: VerificationStatus): string {
  switch (status) {
    case 'confirmed':
      return 'Verified by Officer';
    case 'modified':
      return 'Updated & Verified by Officer';
    case 'rejected':
      return 'Rejected by Officer';
    case 'unverified_hypothesis':
    default:
      return 'AI Suggestion (Needs Review)';
  }
}

export function verificationColorClass(status: VerificationStatus): string {
  switch (status) {
    case 'confirmed':
    case 'modified':
      return 'text-emerald-700 font-semibold';
    case 'rejected':
      return 'text-red-700 font-semibold';
    case 'unverified_hypothesis':
    default:
      return 'text-amber-700 font-semibold';
  }
}

export function actionStatusLabel(status: ActionStatus): string {
  switch (status) {
    case 'proposed':
      return 'Waiting for Approval';
    case 'approved':
      return 'Approved';
    case 'in_progress':
      return 'Work in Progress';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

export function actionStatusColorClass(status: ActionStatus): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-700 font-semibold';
    case 'approved':
    case 'in_progress':
      return 'text-civic-700 font-semibold';
    case 'proposed':
      return 'text-amber-700 font-semibold';
    case 'cancelled':
    default:
      return 'text-red-700 font-semibold';
  }
}

export function evidenceStrengthColor(strength: EvidenceStrength): string {
  switch (strength) {
    case 'High':
      return 'text-emerald-700 font-semibold';
    case 'Moderate':
      return 'text-amber-700 font-semibold';
    case 'Low':
    default:
      return 'text-slate-600 font-medium';
  }
}
