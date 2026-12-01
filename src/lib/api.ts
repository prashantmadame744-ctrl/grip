import type {
  ActionStatus,
  AnalyticsOverview,
  ComplaintRecord,
  ComplaintStatus,
  DemoOfficerSession,
  Department,
  IssueCluster,
  PreventiveAction,
  PriorityLevel,
  RootCauseHypothesis,
  SimilarComplaintMatch,
} from '../types/grip';

let inMemoryOfficerToken: string | null = null;

export function setOfficerToken(token: string | null): void {
  inMemoryOfficerToken = token;
}

export function getOfficerToken(): string | null {
  return inMemoryOfficerToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryOfficerToken) {
    headers.set('Authorization', `Bearer ${inMemoryOfficerToken}`);
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

export const api = {
  demoLogin(payload: {
    role: DemoOfficerSession['role'];
    officer_name?: string;
    department?: string;
  }) {
    return request<DemoOfficerSession>('/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  },

  getDepartments() {
    return request<Department[]>('/departments');
  },

  getWards() {
    return request<string[]>('/wards');
  },

  classifyPreview(title: string, description: string) {
    return request<{
      category: string;
      department: string;
      keywords: string[];
      priority: PriorityLevel;
      extracted_location: string | null;
      confidence: number;
      explanation: string;
    }>('/ai/classify-preview', {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    });
  },

  submitComplaint(payload: {
    title: string;
    description: string;
    category: string;
    department_id?: number | null;
    state: string;
    district: string;
    ward: string;
    locality: string;
    submitted_at?: string;
    is_anonymous: boolean;
    submitted_by?: string;
  }) {
    return request<{
      complaint: ComplaintRecord;
      ai_classification: {
        category: string;
        department: string;
        keywords: string[];
        priority: PriorityLevel;
        extracted_location: string | null;
        confidence: number;
        explanation: string;
      };
      repeat_detection: {
        classification: string;
        explanation: string;
        is_repeat_incident: boolean;
        similar_matches: SimilarComplaintMatch[];
      };
    }>('/complaints', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getComplaints(filters: Record<string, string | undefined> = {}) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v && v !== 'all') params.set(k, v);
    }
    const qs = params.toString();
    return request<ComplaintRecord[]>(`/complaints${qs ? `?${qs}` : ''}`);
  },

  trackComplaint(id: string) {
    return request<{
      complaint: ComplaintRecord;
      department_sla_days: number;
      department_head: string;
      status_history: Array<{
        id: number;
        previous_status: string | null;
        new_status: ComplaintStatus;
        updated_by: string;
        remarks: string;
        created_at: string;
      }>;
      feedback: Array<{
        id: number;
        rating: number;
        issue_resolved_confirm: number;
        comment: string;
        submitted_at: string;
      }>;
      cluster_context: {
        cluster_id: string;
        cluster_title: string;
        complaint_count: number;
        similarity_score: number;
        grouping_reason: string;
        verification_status: string;
      } | null;
      preventive_action: {
        id: number;
        title: string;
        status: ActionStatus;
        deadline: string;
        completed_at: string | null;
        expected_outcome: string;
      } | null;
    }>(`/complaints/track/${encodeURIComponent(id)}`);
  },

  submitFeedback(
    complaintId: string,
    payload: { rating: number; issue_resolved_confirm: boolean; comment: string }
  ) {
    return request(`/complaints/${encodeURIComponent(complaintId)}/feedback`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSimilarComplaints(complaintId: string, threshold: number = 0.45) {
    return request<{
      complaint_id: string;
      threshold: number;
      matches: SimilarComplaintMatch[];
    }>(`/complaints/${encodeURIComponent(complaintId)}/similar?threshold=${threshold}`);
  },

  updateComplaintStatus(
    complaintId: string,
    payload: { status: ComplaintStatus; priority?: PriorityLevel; remarks: string }
  ) {
    return request<ComplaintRecord>(`/complaints/${encodeURIComponent(complaintId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getAnalyticsOverview() {
    return request<AnalyticsOverview>('/analytics/overview');
  },

  getClusters() {
    return request<IssueCluster[]>('/clusters');
  },

  getClusterDetail(clusterId: string) {
    return request<IssueCluster>(`/clusters/${encodeURIComponent(clusterId)}`);
  },

  rebuildClusters(threshold: number) {
    return request<{
      ok: boolean;
      threshold: number;
      cluster_count: number;
      message: string;
    }>('/clusters/rebuild', {
      method: 'POST',
      body: JSON.stringify({ threshold }),
    });
  },

  verifyHypothesis(
    clusterId: string,
    payload: {
      action: 'confirmed' | 'modified' | 'rejected' | 'reopened';
      notes: string;
      hypothesis_text?: string;
      suggested_investigation?: string;
    }
  ) {
    return request<RootCauseHypothesis>(
      `/clusters/${encodeURIComponent(clusterId)}/hypothesis/verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  generateClusterAiBrief(clusterId: string) {
    return request<{
      available: boolean;
      engine: string;
      hypothesis_summary: string;
      evidence_grounded_observations: string[];
      recommended_field_checks: string[];
      caveat: string;
      fallback_reason?: string;
    }>(`/clusters/${encodeURIComponent(clusterId)}/ai-brief`, {
      method: 'POST',
    });
  },

  getPreventiveActions() {
    return request<PreventiveAction[]>('/actions');
  },

  createPreventiveAction(payload: {
    cluster_id: string;
    title: string;
    description: string;
    supporting_evidence: string;
    department_id: number;
    assigned_officer: string;
    priority: PriorityLevel;
    expected_outcome: string;
    deadline: string;
    approve_immediately?: boolean;
  }) {
    return request<PreventiveAction>('/actions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePreventiveAction(
    actionId: number,
    payload: {
      status?: ActionStatus;
      note?: string;
      intervention_details?: string;
      assigned_officer?: string;
      deadline?: string;
    }
  ) {
    return request<PreventiveAction>(`/actions/${actionId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  reseedDemoData() {
    return request<{ ok: boolean; complaintsCount: number; clustersCount: number; message: string }>(
      '/admin/reseed',
      { method: 'POST' }
    );
  },
};
