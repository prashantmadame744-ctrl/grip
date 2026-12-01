import assert from 'node:assert/strict';
import { classifyComplaint } from '../server/ai/classification.ts';
import {
  computePreventionMonitoring,
  rebuildIssueClusters,
} from '../server/ai/clusteringAndRootCause.ts';
import { detectRepeatIncident, type RepeatDetectionInput } from '../server/ai/repeatDetection.ts';
import { cosineSimilarity, generateEmbedding } from '../server/ai/similarity.ts';
import { getDatabase } from '../server/database/db.ts';
import { seedDatabaseIfEmpty } from '../server/database/seed.ts';

function runTests() {
  console.log('Running GRIP AI Core Verification Suite (8 Mandatory Scenarios)...\n');

  // ---------------------------------------------------------------------------
  // Test 1: Two differently worded complaints describing the same issue
  // ---------------------------------------------------------------------------
  {
    const textA = 'Streetlights are not functioning in our area.';
    const textB = 'There is no proper lighting on our road.';
    const classA = classifyComplaint('Dark street', textA);
    const classB = classifyComplaint('Road lighting issue', textB);

    assert.equal(classA.category, 'Street Lighting', 'Text A should classify as Street Lighting');
    assert.equal(classB.category, 'Street Lighting', 'Text B should classify as Street Lighting');

    const sim = cosineSimilarity(generateEmbedding(textA), generateEmbedding(textB));
    assert.ok(
      sim >= 0.55,
      `Expected high semantic similarity for paraphrased streetlight complaints, got ${sim}`
    );
    console.log(`PASS [1/8] Differently worded same issue -> similarity=${sim.toFixed(3)}, both classified as Street Lighting`);
  }

  // ---------------------------------------------------------------------------
  // Test 2: Two complaints from the same ward describing DIFFERENT issues (false-positive check)
  // ---------------------------------------------------------------------------
  {
    const compA: RepeatDetectionInput = {
      id: 'TEST-A',
      title: 'Overflowing garbage bins in Ward 12',
      description: 'Municipal waste collection truck has not cleared overflowing trash bins in Sector 3.',
      category: 'Waste Management',
      ward: 'Ward 12',
      locality: 'Sector 3',
      status: 'Open',
      submitted_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      resolved_at: null,
      embedding: generateEmbedding(
        'Overflowing garbage bins in Ward 12. Municipal waste collection truck has not cleared overflowing trash bins in Sector 3.'
      ),
    };
    const compB: RepeatDetectionInput = {
      id: 'TEST-B',
      title: 'Burst drinking water pipeline in Ward 12',
      description: 'Underground drinking water pipeline burst near Sector 3 causing low tap pressure.',
      category: 'Water Supply',
      ward: 'Ward 12',
      locality: 'Sector 3',
      status: 'Open',
      submitted_at: new Date().toISOString(),
      resolved_at: null,
      embedding: generateEmbedding(
        'Burst drinking water pipeline in Ward 12. Underground drinking water pipeline burst near Sector 3 causing low tap pressure.'
      ),
    };

    const sim = cosineSimilarity(compA.embedding!, compB.embedding!);
    assert.ok(sim < 0.3, `Expected low similarity for different issues in same ward, got ${sim}`);

    const repeat = detectRepeatIncident(compB, [compA], 0.45);
    assert.equal(
      repeat.classification,
      'new_unrelated',
      'Different issues in the same ward must NOT be flagged as repeat incidents'
    );
    console.log(`PASS [2/8] Same ward, different issues -> similarity=${sim.toFixed(3)}, classification=${repeat.classification}`);
  }

  // ---------------------------------------------------------------------------
  // Test 3: Multiple citizens reporting the same active incident
  // ---------------------------------------------------------------------------
  {
    const citizen1: RepeatDetectionInput = {
      id: 'TEST-MC-1',
      title: 'Stormwater drain choked at 4th Block',
      description: 'Roadside stormwater drain is blocked with silt causing waterlogging near the market.',
      category: 'Drainage and Sewage',
      ward: 'Ward 15',
      locality: '4th Block Market',
      status: 'In Progress',
      submitted_at: new Date(Date.now() - 4 * 86400000).toISOString(),
      resolved_at: null,
      submitted_by: 'Citizen Ramesh',
      is_anonymous: 0,
      embedding: generateEmbedding(
        'Stormwater drain choked at 4th Block. Roadside stormwater drain is blocked with silt causing waterlogging near the market.'
      ),
    };
    const citizen2: RepeatDetectionInput = {
      id: 'TEST-MC-2',
      title: 'Heavy waterlogging from clogged drain',
      description: 'Blocked gutter near 4th Block Market has flooded the entire footpath after rain.',
      category: 'Drainage and Sewage',
      ward: 'Ward 15',
      locality: '4th Block Market',
      status: 'Open',
      submitted_at: new Date().toISOString(),
      resolved_at: null,
      submitted_by: 'Citizen Priya',
      is_anonymous: 0,
      embedding: generateEmbedding(
        'Heavy waterlogging from clogged drain. Blocked gutter near 4th Block Market has flooded the entire footpath after rain.'
      ),
    };

    const repeat = detectRepeatIncident(citizen2, [citizen1], 0.45);
    assert.equal(
      repeat.classification,
      'multi_citizen_incident',
      `Expected multi_citizen_incident, got ${repeat.classification}`
    );
    console.log(`PASS [3/8] Multiple citizens same active incident -> classification=${repeat.classification}`);
  }

  // ---------------------------------------------------------------------------
  // Test 4: Previously resolved issue returning after several weeks
  // ---------------------------------------------------------------------------
  {
    const oldResolved: RepeatDetectionInput = {
      id: 'TEST-OLD-1',
      title: 'Deep potholes on Magarpatta Approach Road',
      description: 'Large potholes and broken asphalt causing commuters to skid on Magarpatta Approach Road.',
      category: 'Road Maintenance',
      ward: 'Ward 19',
      locality: 'Magarpatta Approach Road',
      status: 'Closed',
      submitted_at: new Date(Date.now() - 35 * 86400000).toISOString(),
      resolved_at: new Date(Date.now() - 30 * 86400000).toISOString(),
      embedding: generateEmbedding(
        'Deep potholes on Magarpatta Approach Road. Large potholes and broken asphalt causing commuters to skid on Magarpatta Approach Road.'
      ),
    };
    const returnedIssue: RepeatDetectionInput = {
      id: 'TEST-NEW-1',
      title: 'Potholes reappeared on Magarpatta Approach Road',
      description: 'Patched road surface crumbled again leaving deep craters on Magarpatta Approach Road.',
      category: 'Road Maintenance',
      ward: 'Ward 19',
      locality: 'Magarpatta Approach Road',
      status: 'Open',
      submitted_at: new Date().toISOString(),
      resolved_at: null,
      embedding: generateEmbedding(
        'Potholes reappeared on Magarpatta Approach Road. Patched road surface crumbled again leaving deep craters on Magarpatta Approach Road.'
      ),
    };

    const repeat = detectRepeatIncident(returnedIssue, [oldResolved], 0.45);
    assert.equal(
      repeat.classification,
      'recurring_after_resolution',
      `Expected recurring_after_resolution, got ${repeat.classification}`
    );
    console.log(`PASS [4/8] Resolved issue returning weeks later -> classification=${repeat.classification}`);
  }

  // ---------------------------------------------------------------------------
  // Test 5: New complaint completely unrelated to historical complaints
  // ---------------------------------------------------------------------------
  {
    const db = getDatabase(':memory:');
    seedDatabaseIfEmpty(db, true);

    const rows = db
      .prepare(
        `SELECT id, title, description, category, ward, locality, status, submitted_at, resolved_at, embedding_json
         FROM complaints`
      )
      .all() as Array<Record<string, unknown>>;

    const historical: RepeatDetectionInput[] = rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      description: String(r.description),
      category: String(r.category),
      ward: String(r.ward),
      locality: String(r.locality),
      status: String(r.status),
      submitted_at: String(r.submitted_at),
      resolved_at: r.resolved_at ? String(r.resolved_at) : null,
      embedding: JSON.parse(String(r.embedding_json)),
    }));

    const brandNew: RepeatDetectionInput = {
      id: 'TEST-UNREL-1',
      title: 'Public library roof seepage in Ward 99',
      description: 'Reading room ceiling at the new Ward 99 community library needs waterproofing inspection.',
      category: 'Other',
      ward: 'Ward 99 (New Extension)',
      locality: 'Civic Center',
      status: 'Open',
      submitted_at: new Date().toISOString(),
      resolved_at: null,
      embedding: generateEmbedding(
        'Public library roof seepage in Ward 99. Reading room ceiling at the new Ward 99 community library needs waterproofing inspection.'
      ),
    };

    const repeat = detectRepeatIncident(brandNew, historical, 0.45);
    assert.equal(repeat.classification, 'new_unrelated', 'Unrelated new complaint should be new_unrelated');
    console.log(`PASS [5/8] Unrelated new complaint against 112-record history -> classification=${repeat.classification}`);

    // -------------------------------------------------------------------------
    // Test 6: Officer rejecting an AI-generated root-cause hypothesis (and preserving across rebuild)
    // -------------------------------------------------------------------------
    const roadCluster = db
      .prepare(`SELECT id FROM issue_clusters WHERE category = 'Road Maintenance' LIMIT 1`)
      .get() as { id: string };
    assert.ok(roadCluster, 'Expected a Road Maintenance cluster in seeded data');

    db.prepare(
      `UPDATE root_cause_hypotheses
       SET verification_status = 'rejected', verified_by = 'Er. Arvind Nair', officer_notes = 'Field survey showed utility trenching by private telecom, not sub-base erosion.'
       WHERE cluster_id = ?`
    ).run(roadCluster.id);

    rebuildIssueClusters(db, 0.45);
    const hypAfterRebuild = db
      .prepare(`SELECT verification_status, verified_by FROM root_cause_hypotheses WHERE cluster_id = ?`)
      .get(roadCluster.id) as { verification_status: string; verified_by: string };
    assert.equal(
      hypAfterRebuild.verification_status,
      'rejected',
      'Officer rejection must be preserved even after cluster recalculation'
    );
    console.log(`PASS [6/8] Officer rejects hypothesis -> persisted as '${hypAfterRebuild.verification_status}' across rebuild`);

    // -------------------------------------------------------------------------
    // Test 7 & 8: Preventive action completed + new complaint arriving after completion
    // -------------------------------------------------------------------------
    const wasteAction = db
      .prepare(
        `SELECT pa.id, pa.cluster_id, pa.created_at, pa.completed_at
         FROM preventive_actions pa
         JOIN issue_clusters ic ON ic.id = pa.cluster_id
         WHERE ic.category = 'Waste Management' AND pa.status = 'completed'
         LIMIT 1`
      )
      .get() as { id: number; cluster_id: string; created_at: string; completed_at: string };

    assert.ok(wasteAction && wasteAction.completed_at, 'Expected completed Waste Management preventive action');

    const beforeNew = computePreventionMonitoring(
      db,
      wasteAction.cluster_id,
      wasteAction.created_at,
      wasteAction.completed_at
    );
    assert.ok(
      beforeNew.pre_weekly_rate > beforeNew.post_weekly_rate,
      `Expected lower weekly rate after intervention (pre=${beforeNew.pre_weekly_rate}, post=${beforeNew.post_weekly_rate})`
    );
    console.log(
      `PASS [7/8] Completed preventive action monitoring -> pre=${beforeNew.pre_weekly_rate}/wk vs post=${beforeNew.post_weekly_rate}/wk (${beforeNew.recurrence_trend})`
    );

    // Insert a new complaint arriving AFTER the preventive action completion
    const dept = db
      .prepare(`SELECT department_id FROM issue_clusters WHERE id = ?`)
      .get(wasteAction.cluster_id) as { department_id: number };

    db.prepare(
      `INSERT INTO complaints (
        id, title, description, category, department_id, state, district, ward, locality,
        status, priority, submitted_by, is_anonymous, is_synthetic, submitted_at,
        ai_category, ai_department, ai_priority, ai_keywords_json, embedding_json,
        repeat_classification, repeat_explanation, related_complaint_ids_json
      ) VALUES (?, ?, ?, 'Waste Management', ?, 'Maharashtra', 'Pune', 'Ward 12 (Shivajinagar East)', 'Sector 3 Market Lane',
        'Open', 'Medium', 'Citizen PostCheck', 0, 0, ?, 'Waste Management', 'Solid Waste & Sanitation Dept', 'Medium', '["garbage"]', '[]',
        'recurring_after_resolution', 'Post-action recurrence test', '[]')`
    ).run(
      'GRIP-TEST-POST-1',
      'Missed garbage bin pickup after intervention',
      'One corner dustbin was missed this morning on Sector 3 Market Lane.',
      dept.department_id,
      new Date().toISOString()
    );

    const afterNew = computePreventionMonitoring(
      db,
      wasteAction.cluster_id,
      wasteAction.created_at,
      wasteAction.completed_at
    );
    assert.equal(
      afterNew.post_complaint_count,
      beforeNew.post_complaint_count + 1,
      'Post-intervention complaint count must increment immediately when a new complaint arrives'
    );
    console.log(
      `PASS [8/8] New complaint after preventive action -> post count incremented from ${beforeNew.post_complaint_count} to ${afterNew.post_complaint_count}`
    );

    db.close();
  }

  console.log('\nAll 8 GRIP AI verification scenarios PASSED.');
}

runTests();
