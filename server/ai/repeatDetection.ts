import type { RepeatClassification } from '../../src/types/grip.ts';
import {
  type ComparableComplaint,
  type SimilarityMatchResult,
  findSimilarComplaints,
} from './similarity.ts';

export interface RepeatDetectionInput extends ComparableComplaint {
  submitted_by?: string;
  is_anonymous?: number;
}

export interface RepeatDetectionOutput {
  classification: RepeatClassification;
  explanation: string;
  related_complaint_ids: string[];
  matches: SimilarityMatchResult[];
  is_repeat_incident: boolean;
}

function daysBetween(isoEarlier: string, isoLater: string): number {
  const t1 = Date.parse(isoEarlier);
  const t2 = Date.parse(isoLater);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return 0;
  return (t2 - t1) / (1000 * 60 * 60 * 24);
}

/**
 * Module 3: Repeat-Incident Detection
 *
 * Evaluates semantic similarity, geographic proximity, category alignment,
 * temporal windows, and historical resolution status to distinguish:
 *  1. duplicate_submission
 *  2. multi_citizen_incident
 *  3. recurring_after_resolution
 *  4. new_unrelated
 */
export function detectRepeatIncident(
  target: RepeatDetectionInput,
  historical: RepeatDetectionInput[],
  similarityThreshold: number = 0.45
): RepeatDetectionOutput {
  // Only compare against complaints submitted prior to or at the same time as target
  const targetTime = Date.parse(target.submitted_at);
  const priorCandidates = historical.filter((c) => {
    if (c.id === target.id) return false;
    const candTime = Date.parse(c.submitted_at);
    return Number.isNaN(targetTime) || Number.isNaN(candTime) || candTime <= targetTime;
  });

  const allMatches = findSimilarComplaints(target, priorCandidates, similarityThreshold, 15);

  // Filter to geographically & topically relevant matches (never classify different issues in same ward as repeats)
  const relevantMatches = allMatches.filter(
    (m) => m.common_category && m.common_location
  );

  if (relevantMatches.length === 0) {
    // Check if there were semantically similar issues in OTHER wards (useful context, but not a local repeat)
    const crossWardMatches = allMatches.filter((m) => m.common_category && !m.common_location);
    const explanation =
      crossWardMatches.length > 0
        ? `Classified as a new local incident in ${target.ward}. (${crossWardMatches.length} semantically similar ${target.category} complaint(s) exist in other wards, not counted as local recurrence.)`
        : `No semantically similar prior ${target.category} complaints found in ${target.ward} above the ${Math.round(similarityThreshold * 100)}% similarity threshold.`;

    return {
      classification: 'new_unrelated',
      explanation,
      related_complaint_ids: crossWardMatches.slice(0, 3).map((m) => m.complaint_id),
      matches: allMatches.slice(0, 6),
      is_repeat_incident: false,
    };
  }

  const candById = new Map(priorCandidates.map((c) => [c.id, c]));

  // 1. Check for Duplicate Submission:
  // Very high semantic similarity (>= 0.78), same ward & locality, within 48 hours of an active (non-resolved) complaint
  const duplicateMatch = relevantMatches.find((m) => {
    const cand = candById.get(m.complaint_id);
    if (!cand) return false;
    const ageDays = daysBetween(cand.submitted_at, target.submitted_at);
    const sameLocality = cand.locality.toLowerCase() === target.locality.toLowerCase();
    const isActive = cand.status !== 'Resolved' && cand.status !== 'Closed';
    const sameReporter =
      !target.is_anonymous &&
      !cand.is_anonymous &&
      target.submitted_by &&
      cand.submitted_by &&
      target.submitted_by.toLowerCase() === cand.submitted_by.toLowerCase();

    return (
      isActive &&
      ageDays >= 0 &&
      ageDays <= 2 &&
      sameLocality &&
      (m.similarity_score >= 0.8 || (sameReporter && m.similarity_score >= 0.6))
    );
  });

  if (duplicateMatch) {
    return {
      classification: 'duplicate_submission',
      explanation: `Likely duplicate submission of active complaint ${duplicateMatch.complaint_id} (${Math.round(duplicateMatch.similarity_score * 100)}% semantic match in ${target.ward}, ${target.locality}, submitted within 48 hours). Original record preserved.`,
      related_complaint_ids: relevantMatches.slice(0, 5).map((m) => m.complaint_id),
      matches: relevantMatches.slice(0, 8),
      is_repeat_incident: false,
    };
  }

  // 2. Check for Recurring Incident After Previous Resolution:
  // A prior similar complaint in the same ward & category was Resolved/Closed BEFORE this submission
  const resolvedMatches = relevantMatches.filter((m) => {
    const cand = candById.get(m.complaint_id);
    if (!cand) return false;
    const wasResolved = cand.status === 'Resolved' || cand.status === 'Closed';
    if (!wasResolved) return false;
    const refDate = cand.resolved_at || cand.submitted_at;
    const daysAfterResolution = daysBetween(refDate, target.submitted_at);
    return daysAfterResolution >= 1 && daysAfterResolution <= 120;
  });

  if (resolvedMatches.length > 0) {
    const latestResolved = resolvedMatches[0];
    const cand = candById.get(latestResolved.complaint_id)!;
    const daysAfter = Math.max(
      1,
      Math.round(daysBetween(cand.resolved_at || cand.submitted_at, target.submitted_at))
    );
    return {
      classification: 'recurring_after_resolution',
      explanation: `Recurring incident detected in ${target.ward}: matches ${resolvedMatches.length} previously resolved ${target.category} complaint(s) (most recent ${latestResolved.complaint_id}, closed ${daysAfter} day(s) earlier, ${Math.round(latestResolved.similarity_score * 100)}% similarity).`,
      related_complaint_ids: relevantMatches.slice(0, 6).map((m) => m.complaint_id),
      matches: relevantMatches.slice(0, 8),
      is_repeat_incident: true,
    };
  }

  // 3. Check for Multiple Citizens Reporting One Active Incident:
  // Similar open/in-progress complaint(s) in same ward within the last 10 days
  const activeIncidentMatches = relevantMatches.filter((m) => {
    const cand = candById.get(m.complaint_id);
    if (!cand) return false;
    const isActive = cand.status !== 'Resolved' && cand.status !== 'Closed';
    const ageDays = daysBetween(cand.submitted_at, target.submitted_at);
    return isActive && ageDays >= 0 && ageDays <= 14;
  });

  if (activeIncidentMatches.length > 0) {
    return {
      classification: 'multi_citizen_incident',
      explanation: `Multiple citizens reporting the same ongoing ${target.category} incident in ${target.ward} (${activeIncidentMatches.length} active related complaint(s) within 14 days; top match ${activeIncidentMatches[0].complaint_id} at ${Math.round(activeIncidentMatches[0].similarity_score * 100)}% similarity).`,
      related_complaint_ids: relevantMatches.slice(0, 6).map((m) => m.complaint_id),
      matches: relevantMatches.slice(0, 8),
      is_repeat_incident: true,
    };
  }

  // 4. Older unresolved match (> 14 days ago) — still a persistent recurring problem
  return {
    classification: 'recurring_after_resolution',
    explanation: `Persistent unresolved pattern in ${target.ward}: aligns with ${relevantMatches.length} earlier ${target.category} complaint(s) (top match ${relevantMatches[0].complaint_id} at ${Math.round(relevantMatches[0].similarity_score * 100)}% similarity).`,
    related_complaint_ids: relevantMatches.slice(0, 6).map((m) => m.complaint_id),
    matches: relevantMatches.slice(0, 8),
    is_repeat_incident: true,
  };
}
