import type Database from 'better-sqlite3';
import type {
  ComplaintCategory,
  EvidenceStrength,
  PreventionMonitoringMetrics,
  PreventiveRecommendation,
  PriorityLevel,
  RootCauseEvidence,
  VerificationStatus,
} from '../../src/types/grip.ts';
import { cosineSimilarity, extractSemanticConcepts, generateEmbedding } from './similarity.ts';

interface RawComplaintRow {
  id: string;
  title: string;
  description: string;
  category: ComplaintCategory;
  department_id: number;
  department_name: string;
  ward: string;
  locality: string;
  status: string;
  priority: PriorityLevel;
  submitted_at: string;
  resolved_at: string | null;
  ai_keywords_json: string;
  embedding_json: string;
  repeat_classification: string;
}

interface HypothesisTemplate {
  hypothesis: (ev: RootCauseEvidence) => string;
  investigation: (ev: RootCauseEvidence) => string;
  actionTitle: (ev: RootCauseEvidence) => string;
  suggestedAction: (ev: RootCauseEvidence) => string;
  expectedOutcome: string;
}

const ROOT_CAUSE_TEMPLATES: Record<ComplaintCategory, HypothesisTemplate> = {
  'Waste Management': {
    hypothesis: (ev) =>
      `Potential irregular waste collection schedule, incomplete route coverage, or bin capacity mismatch across ${ev.dominant_ward} (${ev.affected_localities.slice(0, 3).join(', ')}).`,
    investigation: (ev) =>
      `Verify door-to-door collection vehicle GPS logs, shift attendance records, and compactor bin clearance frequencies in ${ev.dominant_ward} over the last ${Math.max(14, ev.time_span_days)} days.`,
    actionTitle: (ev) => `Route Coverage Audit & Collection Schedule Stabilization — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Audit sanitation vehicle route coverage in ${ev.dominant_ward} (${ev.affected_localities.slice(0, 2).join(', ')}), add a secondary morning pickup trip for high-overflow bins, and publish fixed ward pickup windows.`,
    expectedOutcome:
      'Consistent daily clearance of overflow hotspots and measurable reduction in repeat uncollected waste grievances.',
  },
  'Water Supply': {
    hypothesis: (ev) =>
      `Potential aging distribution pipeline joints, pressure surges, or localized temporary repairs failing repeatedly in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Inspect pipeline pressure valve logs, past patch-repair job cards, and underground distribution joints across ${ev.affected_localities.slice(0, 3).join(', ')} in ${ev.dominant_ward}.`,
    actionTitle: (ev) => `Pipeline Pressure Audit & Permanent Joint Replacement — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Conduct acoustic leak detection and replace corroded pipe segments at recurring failure points in ${ev.dominant_ward} instead of recurring spot patching.`,
    expectedOutcome:
      'Elimination of recurring burst/leakage incidents and stabilized water pressure across affected lanes.',
  },
  'Street Lighting': {
    hypothesis: (ev) =>
      `Potential feeder timer/relay fault, moisture ingress in junction boxes, or recurring luminaire ballast failure along ${ev.affected_localities.slice(0, 3).join(', ')} in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Inspect pole-line electrical feeder switches, automatic twilight timers, and contractor maintenance logs for streetlight poles in ${ev.dominant_ward}.`,
    actionTitle: (ev) => `Feeder Circuit Inspection & Preventive LED Luminaire Overhaul — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Schedule a full feeder-line electrical inspection in ${ev.dominant_ward}, waterproof junction boxes, and replace repeatedly failing pole fixtures with warranty-tracked LED units.`,
    expectedOutcome:
      'Sustained night-time illumination across commuter corridors and fewer recurring dark-road safety complaints.',
  },
  'Road Maintenance': {
    hypothesis: (ev) =>
      `Potential sub-base drainage erosion, heavy vehicle load stress, or sub-standard cold-mix patching causing rapid road surface deterioration in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Review civil contractor resurfacing quality reports, adjacent stormwater drainage runoff, and prior pothole patch records for ${ev.affected_localities.slice(0, 3).join(', ')}.`,
    actionTitle: (ev) => `Sub-Base Drainage Check & Hot-Mix Resurfacing — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Inspect road-edge drainage before resurfacing recurring pothole stretches in ${ev.dominant_ward} using hot-mix bitumen and enforce contractor defect-liability verification.`,
    expectedOutcome:
      'Durable carriageway surface resisting monsoon and heavy-traffic erosion, preventing repeat pothole failures.',
  },
  'Drainage and Sewage': {
    hypothesis: (ev) =>
      `Potential silt accumulation, solid-waste dumping into open stormwater inlets, or undersized culvert cross-sections causing recurrent blockages in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Inspect desilting schedules, manhole chamber silt depth, and downstream outfall bottlenecks near ${ev.affected_localities.slice(0, 3).join(', ')}.`,
    actionTitle: (ev) => `Scheduled Desilting & Mesh Grating Installation — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Execute mechanical jetting/desilting of main sewer and stormwater chambers in ${ev.dominant_ward} and install removable debris-trap grates at inlet points.`,
    expectedOutcome:
      'Unobstructed stormwater and sewage flow with reduced waterlogging and manhole overflow recurrences.',
  },
  Electricity: {
    hypothesis: (ev) =>
      `Potential distribution transformer overloading during peak hours or loose feeder insulation causing repeated tripping in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Review substation feeder trip logs, peak-load phase balance measurements, and transformer oil/breaker maintenance history in ${ev.dominant_ward}.`,
    actionTitle: (ev) => `Transformer Load Balancing & Feeder Preventive Maintenance — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Perform phase load balancing on the distribution transformer serving ${ev.dominant_ward} and replace worn feeder connectors to prevent voltage swings and tripping.`,
    expectedOutcome:
      'Stable household voltage levels and reduced unplanned power feeder outages.',
  },
  'Public Transport': {
    hypothesis: (ev) =>
      `Potential peak-hour fleet dispatching gaps or unmonitored route turnarounds causing irregular bus intervals in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Audit depot dispatch logs, GPS timetable adherence, and peak-hour passenger counts on routes serving ${ev.affected_localities.slice(0, 2).join(', ')}.`,
    actionTitle: (ev) => `Peak-Hour Fleet Dispatch Audit & Stop Signage Repair — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Re-balance peak-hour bus headway intervals for routes serving ${ev.dominant_ward} and repair commuter shelter timetables.`,
    expectedOutcome:
      'Predictable peak-hour bus arrivals and reduced commuter overcrowding complaints.',
  },
  'Public Health': {
    hypothesis: (ev) =>
      `Potential stagnant water breeding pockets or irregular vector-control fogging schedules in ${ev.dominant_ward}.`,
    investigation: (ev) =>
      `Cross-check larvicide spraying logs with nearby stagnant-water/drainage hotspots in ${ev.affected_localities.slice(0, 3).join(', ')}.`,
    actionTitle: (ev) => `Targeted Vector-Control Fogging & Source Reduction Drive — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Coordinate bi-weekly fogging with drainage clearance in ${ev.dominant_ward} and conduct household standing-water source inspection.`,
    expectedOutcome:
      'Reduced mosquito breeding density and lower seasonal vector-borne health complaints.',
  },
  Other: {
    hypothesis: (ev) =>
      `Recurring civic service friction concentrated in ${ev.dominant_ward} (${ev.affected_localities.slice(0, 2).join(', ')}) requiring on-site ward inspection.`,
    investigation: (ev) =>
      `Conduct a joint ward-office site verification with complainant records from ${ev.dominant_ward}.`,
    actionTitle: (ev) => `Ward-Level Field Audit & Process Review — ${ev.dominant_ward}`,
    suggestedAction: (ev) =>
      `Assign the Ward Nodal Officer in ${ev.dominant_ward} to inspect the recurring locations and document permanent corrective steps.`,
    expectedOutcome:
      'Verified ground diagnosis and documented preventive workflow.',
  },
};

function computeEvidenceStrength(
  count: number,
  avgSim: number,
  postResRecurrences: number,
  timeSpanDays: number
): { strength: EvidenceStrength; confidence: number } {
  let score = 0.28;
  score += Math.min(0.28, (count / 15) * 0.28);
  score += Math.min(0.22, avgSim * 0.28);
  score += Math.min(0.14, (postResRecurrences / 5) * 0.14);
  score += timeSpanDays >= 10 ? 0.06 : 0.02;

  const confidence = Number(Math.min(0.92, Math.max(0.35, score)).toFixed(2));
  let strength: EvidenceStrength = 'Low';
  if (count >= 8 && avgSim >= 0.55 && (postResRecurrences >= 2 || timeSpanDays >= 14)) {
    strength = 'High';
  } else if (count >= 4 && avgSim >= 0.48) {
    strength = 'Moderate';
  }
  return { strength, confidence };
}

/**
 * Rebuilds semantic issue clusters and updates unverified AI root-cause hypotheses
 * while strictly preserving individual complaint records and any officer-verified
 * hypotheses or linked preventive actions.
 */
export function rebuildIssueClusters(
  db: Database.Database,
  similarityThreshold: number = 0.45
): { clusterCount: number } {
  const rows = db
    .prepare(
      `SELECT c.id, c.title, c.description, c.category, c.department_id,
              d.name as department_name, c.ward, c.locality, c.status, c.priority,
              c.submitted_at, c.resolved_at, c.ai_keywords_json, c.embedding_json,
              c.repeat_classification
       FROM complaints c
       JOIN departments d ON d.id = c.department_id
       ORDER BY c.submitted_at ASC`
    )
    .all() as RawComplaintRow[];

  // Group candidate buckets by (category + ward) so unrelated categories or distant wards never mix falsely
  const buckets = new Map<string, RawComplaintRow[]>();
  for (const row of rows) {
    const key = `${row.category}::${row.ward}`;
    const list = buckets.get(key) ?? [];
    list.push(row);
    buckets.set(key, list);
  }

  const parsedEmbeddings = new Map<string, number[]>();
  for (const r of rows) {
    try {
      const parsed = JSON.parse(r.embedding_json);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsedEmbeddings.set(r.id, parsed);
      } else {
        parsedEmbeddings.set(r.id, generateEmbedding(`${r.title}. ${r.description}`));
      }
    } catch {
      parsedEmbeddings.set(r.id, generateEmbedding(`${r.title}. ${r.description}`));
    }
  }

  interface CandidateCluster {
    id: string;
    category: ComplaintCategory;
    ward: string;
    department_id: number;
    members: Array<{ row: RawComplaintRow; similarity: number; reason: string }>;
  }

  const discoveredClusters: CandidateCluster[] = [];

  for (const [, bucket] of buckets.entries()) {
    if (bucket.length < 3) continue;

    // Connected-component clustering using cosine similarity >= threshold
    const visited = new Set<string>();
    for (let i = 0; i < bucket.length; i++) {
      const seed = bucket[i];
      if (visited.has(seed.id)) continue;

      const component: RawComplaintRow[] = [seed];
      visited.add(seed.id);
      const queue: RawComplaintRow[] = [seed];

      while (queue.length > 0) {
        const current = queue.shift()!;
        const currVec = parsedEmbeddings.get(current.id)!;
        for (const cand of bucket) {
          if (visited.has(cand.id)) continue;
          const sim = cosineSimilarity(currVec, parsedEmbeddings.get(cand.id)!);
          if (sim >= similarityThreshold) {
            visited.add(cand.id);
            component.push(cand);
            queue.push(cand);
          }
        }
      }

      if (component.length >= 3) {
        // Compute centroid embedding for transparent per-member similarity scores
        const dim = parsedEmbeddings.get(component[0].id)!.length;
        const centroid = new Array<number>(dim).fill(0);
        for (const m of component) {
          const v = parsedEmbeddings.get(m.id)!;
          for (let d = 0; d < dim; d++) centroid[d] += v[d] / component.length;
        }

        const slugCat = seed.category
          .replace(/[^A-Za-z]/g, '')
          .slice(0, 4)
          .toUpperCase();
        const wardNumMatch = seed.ward.match(/\d+/);
        const wardCode = wardNumMatch ? `W${wardNumMatch[0].padStart(2, '0')}` : 'W00';
        const clusterId = `CLU-${wardCode}-${slugCat}`;

        const members = component.map((m) => {
          const sim = cosineSimilarity(parsedEmbeddings.get(m.id)!, centroid);
          const concepts = extractSemanticConcepts(`${m.title}. ${m.description}`);
          const reason =
            concepts.length > 0
              ? `Semantic alignment (${Math.round(sim * 100)}%) on ${concepts[0]} in ${m.ward}`
              : `Cosine similarity ${Math.round(sim * 100)}% within ${m.category}, ${m.ward}`;
          return { row: m, similarity: sim, reason };
        });

        // Deduplicate if multiple sub-clusters in same ward+category
        let finalId = clusterId;
        let suffix = 2;
        while (discoveredClusters.some((c) => c.id === finalId)) {
          finalId = `${clusterId}-${suffix}`;
          suffix += 1;
        }

        discoveredClusters.push({
          id: finalId,
          category: seed.category,
          ward: seed.ward,
          department_id: seed.department_id,
          members,
        });
      }
    }
  }

  const upsertCluster = db.prepare(`
    INSERT INTO issue_clusters (
      id, title, category, department_id, dominant_ward, common_localities_json,
      complaint_count, open_count, resolved_count, recurring_after_resolution_count,
      avg_similarity, status, first_seen_at, last_seen_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      common_localities_json = excluded.common_localities_json,
      complaint_count = excluded.complaint_count,
      open_count = excluded.open_count,
      resolved_count = excluded.resolved_count,
      recurring_after_resolution_count = excluded.recurring_after_resolution_count,
      avg_similarity = excluded.avg_similarity,
      first_seen_at = excluded.first_seen_at,
      last_seen_at = excluded.last_seen_at,
      updated_at = datetime('now')
  `);

  const clearClusterMembers = db.prepare(`DELETE FROM cluster_complaints WHERE cluster_id = ?`);
  const insertMember = db.prepare(`
    INSERT OR REPLACE INTO cluster_complaints (cluster_id, complaint_id, similarity_score, grouping_reason)
    VALUES (?, ?, ?, ?)
  `);

  const getExistingHyp = db.prepare(
    `SELECT id, verification_status FROM root_cause_hypotheses WHERE cluster_id = ?`
  );

  const insertHypothesis = db.prepare(`
    INSERT INTO root_cause_hypotheses (
      cluster_id, hypothesis_text, suggested_investigation, evidence_json,
      evidence_strength, confidence_score, verification_status, analysis_engine
    ) VALUES (?, ?, ?, ?, ?, ?, 'unverified_hypothesis', 'Local Semantic NLP Engine')
  `);

  const updateHypothesisEvidenceOnly = db.prepare(`
    UPDATE root_cause_hypotheses
    SET evidence_json = ?, evidence_strength = ?, confidence_score = ?, updated_at = datetime('now')
    WHERE cluster_id = ?
  `);

  const updateUnverifiedHypothesis = db.prepare(`
    UPDATE root_cause_hypotheses
    SET hypothesis_text = ?, suggested_investigation = ?, evidence_json = ?,
        evidence_strength = ?, confidence_score = ?, updated_at = datetime('now')
    WHERE cluster_id = ?
  `);

  const tx = db.transaction(() => {
    for (const cluster of discoveredClusters) {
      const members = cluster.members;
      const dates = members
        .map((m) => m.row.submitted_at)
        .sort((a, b) => a.localeCompare(b));
      const firstSeen = dates[0];
      const lastSeen = dates[dates.length - 1];
      const timeSpanDays = Math.max(
        1,
        Math.round((Date.parse(lastSeen) - Date.parse(firstSeen)) / (1000 * 60 * 60 * 24))
      );

      const localityCounts = new Map<string, number>();
      const keywordCounts = new Map<string, number>();
      let openCount = 0;
      let resolvedCount = 0;
      let postResCount = 0;
      let simSum = 0;

      for (const m of members) {
        localityCounts.set(m.row.locality, (localityCounts.get(m.row.locality) ?? 0) + 1);
        simSum += m.similarity;
        if (m.row.status === 'Resolved' || m.row.status === 'Closed') {
          resolvedCount += 1;
        } else {
          openCount += 1;
        }
        if (m.row.repeat_classification === 'recurring_after_resolution') {
          postResCount += 1;
        }
        try {
          const kws = JSON.parse(m.row.ai_keywords_json) as string[];
          for (const k of kws) {
            keywordCounts.set(k, (keywordCounts.get(k) ?? 0) + 1);
          }
        } catch {
          // ignore malformed keywords
        }
      }

      const commonLocalities = Array.from(localityCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([loc]) => loc)
        .slice(0, 4);

      const topKeywords = Array.from(keywordCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k)
        .slice(0, 6);

      const avgSim = Number((simSum / members.length).toFixed(3));
      const title = `Recurring ${cluster.category} Issues — ${cluster.ward}`;

      upsertCluster.run(
        cluster.id,
        title,
        cluster.category,
        cluster.department_id,
        cluster.ward,
        JSON.stringify(commonLocalities),
        members.length,
        openCount,
        resolvedCount,
        postResCount,
        avgSim,
        openCount > 0 ? 'Active' : 'Monitoring',
        firstSeen,
        lastSeen
      );

      clearClusterMembers.run(cluster.id);
      for (const m of members) {
        insertMember.run(cluster.id, m.row.id, m.similarity, m.reason);
      }

      const evidence: RootCauseEvidence = {
        total_complaints: members.length,
        ward_concentration_count: members.length,
        dominant_ward: cluster.ward,
        affected_localities: commonLocalities,
        time_span_days: timeSpanDays,
        first_reported_at: firstSeen,
        last_reported_at: lastSeen,
        post_resolution_recurrences: postResCount,
        previously_resolved_count: resolvedCount,
        avg_similarity_score: avgSim,
        recurring_keywords: topKeywords,
      };

      const { strength, confidence } = computeEvidenceStrength(
        members.length,
        avgSim,
        postResCount,
        timeSpanDays
      );

      const template = ROOT_CAUSE_TEMPLATES[cluster.category] ?? ROOT_CAUSE_TEMPLATES.Other;
      const hypText = template.hypothesis(evidence);
      const invText = template.investigation(evidence);

      const existing = getExistingHyp.get(cluster.id) as
        | { id: number; verification_status: VerificationStatus }
        | undefined;

      if (!existing) {
        insertHypothesis.run(
          cluster.id,
          hypText,
          invText,
          JSON.stringify(evidence),
          strength,
          confidence
        );
      } else if (existing.verification_status === 'unverified_hypothesis') {
        updateUnverifiedHypothesis.run(
          hypText,
          invText,
          JSON.stringify(evidence),
          strength,
          confidence,
          cluster.id
        );
      } else {
        // Preserve officer-confirmed/modified/rejected text while refreshing quantitative evidence
        updateHypothesisEvidenceOnly.run(
          JSON.stringify(evidence),
          strength,
          confidence,
          cluster.id
        );
      }
    }
  });

  tx();
  return { clusterCount: discoveredClusters.length };
}

export function buildPreventiveRecommendation(
  category: ComplaintCategory,
  departmentName: string,
  departmentId: number,
  evidence: RootCauseEvidence,
  verificationStatus: VerificationStatus
): PreventiveRecommendation {
  const template = ROOT_CAUSE_TEMPLATES[category] ?? ROOT_CAUSE_TEMPLATES.Other;

  let priority: PriorityLevel = 'Medium';
  if (evidence.total_complaints >= 12 || evidence.post_resolution_recurrences >= 4) {
    priority = 'Critical';
  } else if (evidence.total_complaints >= 6 || evidence.post_resolution_recurrences >= 2) {
    priority = 'High';
  }

  return {
    identified_issue: template.actionTitle(evidence),
    supporting_evidence: `${evidence.total_complaints} semantically similar complaints in ${evidence.dominant_ward} over ${evidence.time_span_days} days (${evidence.post_resolution_recurrences} submitted after previous case closures; avg similarity ${Math.round(evidence.avg_similarity_score * 100)}%).`,
    suggested_action: template.suggestedAction(evidence),
    responsible_department: departmentName,
    department_id: departmentId,
    suggested_priority: priority,
    expected_outcome: template.expectedOutcome,
    verification_status: verificationStatus,
  };
}

/**
 * Module 6: Prevention Monitoring
 * Computes strictly observational pre- vs. post-intervention complaint frequency
 * for a preventive action's target ward & category.
 */
export function computePreventionMonitoring(
  db: Database.Database,
  clusterId: string,
  actionCreatedAt: string,
  completedAt: string | null
): PreventionMonitoringMetrics {
  const cluster = db
    .prepare(`SELECT category, dominant_ward FROM issue_clusters WHERE id = ?`)
    .get(clusterId) as { category: string; dominant_ward: string } | undefined;

  if (!cluster) {
    return {
      pre_window_days: 30,
      post_window_days: 0,
      pre_complaint_count: 0,
      post_complaint_count: 0,
      pre_weekly_rate: 0,
      post_weekly_rate: 0,
      change_percent: null,
      recurrence_trend: 'Insufficient Post-Action Data',
      observational_note: 'No cluster records found for observational comparison.',
      citizen_feedback_count: 0,
      avg_citizen_rating: null,
      timeline_series: [],
    };
  }

  const complaints = db
    .prepare(
      `SELECT id, submitted_at FROM complaints
       WHERE category = ? AND ward = ?
       ORDER BY submitted_at ASC`
    )
    .all(cluster.category, cluster.dominant_ward) as Array<{ id: string; submitted_at: string }>;

  const pivotIso = completedAt || actionCreatedAt;
  const pivotMs = Date.parse(pivotIso);
  const nowMs = Date.now();

  const preWindowMs = 35 * 24 * 60 * 60 * 1000;
  const preStartMs = pivotMs - preWindowMs;

  const preComplaints = complaints.filter((c) => {
    const t = Date.parse(c.submitted_at);
    return t >= preStartMs && t < pivotMs;
  });
  const postComplaints = complaints.filter((c) => {
    const t = Date.parse(c.submitted_at);
    return t >= pivotMs;
  });

  const preWindowDays = 35;
  const postWindowDays = completedAt
    ? Math.max(7, Math.round((nowMs - pivotMs) / (1000 * 60 * 60 * 24)))
    : 0;

  const preWeeklyRate = Number(((preComplaints.length / preWindowDays) * 7).toFixed(2));
  const postWeeklyRate =
    completedAt && postWindowDays > 0
      ? Number(((postComplaints.length / postWindowDays) * 7).toFixed(2))
      : 0;

  let changePercent: number | null = null;
  let trend: PreventionMonitoringMetrics['recurrence_trend'] = 'Insufficient Post-Action Data';

  if (completedAt && preWeeklyRate > 0) {
    changePercent = Number(
      (((postWeeklyRate - preWeeklyRate) / preWeeklyRate) * 100).toFixed(1)
    );
    if (changePercent <= -15) trend = 'Decreased';
    else if (changePercent >= 15) trend = 'Increased';
    else trend = 'Stable';
  } else if (completedAt && preWeeklyRate === 0 && postComplaints.length === 0) {
    trend = 'Stable';
    changePercent = 0;
  }

  // Citizen feedback for complaints in this cluster
  const feedbackStats = db
    .prepare(
      `SELECT COUNT(*) as cnt, AVG(f.rating) as avg_rating
       FROM complaint_feedback f
       JOIN complaints c ON c.id = f.complaint_id
       WHERE c.category = ? AND c.ward = ?`
    )
    .get(cluster.category, cluster.dominant_ward) as {
    cnt: number;
    avg_rating: number | null;
  };

  // Build 4-week before + post-action weekly buckets for chart
  const timeline_series: PreventionMonitoringMetrics['timeline_series'] = [];
  for (let w = 4; w >= 1; w--) {
    const start = pivotMs - w * 7 * 86400000;
    const end = pivotMs - (w - 1) * 7 * 86400000;
    const count = complaints.filter((c) => {
      const t = Date.parse(c.submitted_at);
      return t >= start && t < end;
    }).length;
    timeline_series.push({
      period: `W-${w}`,
      complaints: count,
      phase: 'Before Action',
    });
  }

  if (completedAt) {
    const postWeeks = Math.max(2, Math.min(4, Math.ceil(postWindowDays / 7)));
    for (let w = 1; w <= postWeeks; w++) {
      const start = pivotMs + (w - 1) * 7 * 86400000;
      const end = pivotMs + w * 7 * 86400000;
      const count = complaints.filter((c) => {
        const t = Date.parse(c.submitted_at);
        return t >= start && t < end;
      }).length;
      timeline_series.push({
        period: `W+${w}`,
        complaints: count,
        phase: 'After Action',
      });
    }
  }

  const observational_note = completedAt
    ? `Observational comparison only: complaint frequency shifted from ${preWeeklyRate}/week before completion to ${postWeeklyRate}/week after completion. Lower counts indicate observed correlation and should be corroborated with ward inspection logs rather than assumed as sole causation.`
    : 'Intervention is not yet marked completed. Post-action recurrence monitoring begins once completion date is recorded.';

  return {
    pre_window_days: preWindowDays,
    post_window_days: postWindowDays,
    pre_complaint_count: preComplaints.length,
    post_complaint_count: postComplaints.length,
    pre_weekly_rate: preWeeklyRate,
    post_weekly_rate: postWeeklyRate,
    change_percent: changePercent,
    recurrence_trend: trend,
    observational_note,
    citizen_feedback_count: feedbackStats?.cnt ?? 0,
    avg_citizen_rating:
      feedbackStats?.avg_rating !== null && feedbackStats?.avg_rating !== undefined
        ? Number(feedbackStats.avg_rating.toFixed(1))
        : null,
    timeline_series,
  };
}
