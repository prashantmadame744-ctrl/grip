export const COMPLAINT_CATEGORIES = [
  'Water Supply',
  'Waste Management',
  'Road Maintenance',
  'Drainage and Sewage',
  'Street Lighting',
  'Electricity',
  'Public Transport',
  'Public Health',
  'Other',
] as const;

export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_STATUSES = [
  'Open',
  'Under Review',
  'In Progress',
  'Resolved',
  'Closed',
  'Reopened',
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const PRIORITY_LEVELS = ['Low', 'Medium', 'High', 'Critical'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

export type RepeatClassification =
  | 'duplicate_submission'
  | 'multi_citizen_incident'
  | 'recurring_after_resolution'
  | 'new_unrelated';

export type VerificationStatus =
  | 'unverified_hypothesis'
  | 'confirmed'
  | 'modified'
  | 'rejected';

export type ActionStatus =
  | 'proposed'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type EvidenceStrength = 'Low' | 'Moderate' | 'High';

export interface Department {
  id: number;
  name: string;
  code: string;
  head_officer: string;
  contact_email: string;
  sla_days: number;
}

export interface ComplaintRecord {
  id: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  department_id: number;
  department_name?: string;
  state: string;
  district: string;
  ward: string;
  locality: string;
  status: ComplaintStatus;
  priority: PriorityLevel;
  submitted_by: string;
  is_anonymous: number;
  is_synthetic: number;
  submitted_at: string;
  resolved_at: string | null;
  ai_category: string;
  ai_department: string;
  ai_priority: PriorityLevel;
  ai_keywords: string[];
  ai_extracted_location: string | null;
  repeat_classification: RepeatClassification;
  repeat_explanation: string;
  related_complaint_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface ComplaintStatusHistory {
  id: number;
  complaint_id: string;
  previous_status: string | null;
  new_status: ComplaintStatus;
  updated_by: string;
  remarks: string;
  created_at: string;
}

export interface SimilarComplaintMatch {
  complaint_id: string;
  title: string;
  description: string;
  category: string;
  ward: string;
  locality: string;
  status: ComplaintStatus;
  submitted_at: string;
  resolved_at: string | null;
  similarity_score: number;
  common_category: boolean;
  common_location: boolean;
  explanation: string;
}

export interface VerificationHistoryEntry {
  timestamp: string;
  officer_name: string;
  officer_role: string;
  action: 'confirmed' | 'modified' | 'rejected' | 'reopened';
  notes: string;
  previous_hypothesis?: string;
  updated_hypothesis?: string;
}

export interface RootCauseEvidence {
  total_complaints: number;
  ward_concentration_count: number;
  dominant_ward: string;
  affected_localities: string[];
  time_span_days: number;
  first_reported_at: string;
  last_reported_at: string;
  post_resolution_recurrences: number;
  previously_resolved_count: number;
  avg_similarity_score: number;
  recurring_keywords: string[];
}

export interface RootCauseHypothesis {
  id: number;
  cluster_id: string;
  hypothesis_text: string;
  suggested_investigation: string;
  evidence: RootCauseEvidence;
  evidence_strength: EvidenceStrength;
  confidence_score: number;
  verification_status: VerificationStatus;
  verified_by: string | null;
  verified_at: string | null;
  officer_notes: string | null;
  verification_history: VerificationHistoryEntry[];
  analysis_engine: string;
  created_at: string;
  updated_at: string;
}

export interface ClusterComplaintItem {
  complaint_id: string;
  title: string;
  description: string;
  ward: string;
  locality: string;
  status: ComplaintStatus;
  priority: PriorityLevel;
  submitted_at: string;
  resolved_at: string | null;
  repeat_classification: RepeatClassification;
  similarity_score: number;
  grouping_reason: string;
  is_synthetic: number;
}

export interface PreventiveRecommendation {
  identified_issue: string;
  supporting_evidence: string;
  suggested_action: string;
  responsible_department: string;
  department_id: number;
  suggested_priority: PriorityLevel;
  expected_outcome: string;
  verification_status: VerificationStatus;
}

export interface IssueCluster {
  id: string;
  title: string;
  category: ComplaintCategory;
  department_id: number;
  department_name: string;
  dominant_ward: string;
  common_localities: string[];
  complaint_count: number;
  open_count: number;
  resolved_count: number;
  recurring_after_resolution_count: number;
  avg_similarity: number;
  status: string;
  first_seen_at: string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
  hypothesis?: RootCauseHypothesis | null;
  complaints?: ClusterComplaintItem[];
  recommendation?: PreventiveRecommendation;
  linked_actions?: PreventiveAction[];
}

export interface ActionUpdate {
  id: number;
  action_id: number;
  previous_status: string | null;
  new_status: ActionStatus;
  updated_by: string;
  note: string;
  created_at: string;
}

export interface PreventionMonitoringMetrics {
  pre_window_days: number;
  post_window_days: number;
  pre_complaint_count: number;
  post_complaint_count: number;
  pre_weekly_rate: number;
  post_weekly_rate: number;
  change_percent: number | null;
  recurrence_trend: 'Decreased' | 'Stable' | 'Increased' | 'Insufficient Post-Action Data';
  observational_note: string;
  citizen_feedback_count: number;
  avg_citizen_rating: number | null;
  timeline_series: Array<{
    period: string;
    complaints: number;
    phase: 'Before Action' | 'After Action';
  }>;
}

export interface PreventiveAction {
  id: number;
  cluster_id: string;
  cluster_title?: string;
  cluster_category?: string;
  cluster_ward?: string;
  hypothesis_id: number | null;
  title: string;
  description: string;
  supporting_evidence: string;
  department_id: number;
  department_name?: string;
  assigned_officer: string;
  priority: PriorityLevel;
  status: ActionStatus;
  expected_outcome: string;
  intervention_details: string | null;
  deadline: string;
  approved_by: string | null;
  approved_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  updates?: ActionUpdate[];
  monitoring?: PreventionMonitoringMetrics;
}

export interface ComplaintFeedback {
  id: number;
  complaint_id: string;
  rating: number;
  issue_resolved_confirm: number;
  comment: string;
  submitted_at: string;
}

export interface DemoOfficerSession {
  token: string;
  officer_name: string;
  role: 'Municipal Commissioner' | 'Ward Nodal Officer' | 'Department Engineer';
  department: string;
  demo_notice: string;
}

export interface AnalyticsOverview {
  kpis: {
    total_complaints: number;
    open_complaints: number;
    resolved_complaints: number;
    recurring_incidents: number;
    issue_clusters: number;
    pending_preventive_actions: number;
    completed_preventive_actions: number;
    synthetic_count: number;
    live_user_count: number;
  };
  by_category: Array<{ category: string; total: number; open: number; recurring: number }>;
  by_ward: Array<{ ward: string; total: number; open: number; recurring: number }>;
  by_department: Array<{
    department: string;
    total: number;
    open: number;
    resolved: number;
    recurring: number;
    resolution_rate: number;
  }>;
  trends_over_time: Array<{ week: string; total: number; recurring: number; resolved: number }>;
  repeat_breakdown: Array<{ type: RepeatClassification; label: string; count: number }>;
  recurring_alerts: Array<{
    cluster_id: string;
    title: string;
    category: string;
    ward: string;
    complaint_count: number;
    post_resolution_recurrences: number;
    evidence_strength: EvidenceStrength;
    verification_status: VerificationStatus;
  }>;
}
