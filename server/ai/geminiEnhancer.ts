import { GoogleGenAI, Type } from '@google/genai';
import type { RootCauseEvidence } from '../../src/types/grip.ts';

export interface GeminiClusterBrief {
  available: boolean;
  engine: string;
  hypothesis_summary: string;
  evidence_grounded_observations: string[];
  recommended_field_checks: string[];
  caveat: string;
  fallback_reason?: string;
}

/**
 * Optional Server-Side Gemini AI synthesis for Root-Cause Investigation Briefs.
 * Uses @google/genai strictly on the server via process.env.GEMINI_API_KEY.
 * If the API key is missing or the call fails, transparently reports fallback
 * status without fabricating LLM output.
 */
export async function generateGeminiInvestigationBrief(params: {
  clusterId: string;
  category: string;
  ward: string;
  evidence: RootCauseEvidence;
  sampleComplaints: Array<{
    id: string;
    title: string;
    description: string;
    locality: string;
    status: string;
    submitted_at: string;
  }>;
}): Promise<GeminiClusterBrief> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      available: false,
      engine: 'Local Semantic NLP Engine (Gemini API key not configured)',
      hypothesis_summary: '',
      evidence_grounded_observations: [],
      recommended_field_checks: [],
      caveat:
        'External LLM enhancement is currently unavailable. All classification, semantic similarity, clustering, and evidence-backed hypotheses remain fully operational via the Local Semantic NLP Engine.',
      fallback_reason: 'GEMINI_API_KEY is not configured in the server environment.',
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const promptPayload = {
      cluster_id: params.clusterId,
      category: params.category,
      ward: params.ward,
      quantitative_evidence: params.evidence,
      citizen_complaints: params.sampleComplaints.slice(0, 12),
    };

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this Indian municipal grievance cluster and produce a concise, evidence-grounded root-cause investigation brief for a government officer.

STRICT RULES:
1. Never invent operational facts, budgets, contractor names, or inspection outcomes not present in the input data.
2. Frame all causes strictly as testable hypotheses requiring officer verification.
3. Ground every observation in the exact complaint counts, localities, and dates provided.
4. Keep language plain, practical, and free of technical jargon.

INPUT DATA:
${JSON.stringify(promptPayload, null, 2)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hypothesis_summary: {
              type: Type.STRING,
              description: '2-3 sentence testable root-cause hypothesis strictly bounded by the provided evidence.',
            },
            evidence_grounded_observations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3-4 concrete factual observations citing counts, localities, or post-resolution recurrences.',
            },
            recommended_field_checks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3-4 practical non-technical field verification steps for ward engineers.',
            },
            caveat: {
              type: Type.STRING,
              description: '1 sentence reminding the officer that this is an AI hypothesis requiring ground verification.',
            },
          },
          required: [
            'hypothesis_summary',
            'evidence_grounded_observations',
            'recommended_field_checks',
            'caveat',
          ],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    const parsed = JSON.parse(rawText) as {
      hypothesis_summary: string;
      evidence_grounded_observations: string[];
      recommended_field_checks: string[];
      caveat: string;
    };

    return {
      available: true,
      engine: 'Gemini 4 Hydrogen (Server-Side Synthesis)',
      hypothesis_summary: parsed.hypothesis_summary,
      evidence_grounded_observations: parsed.evidence_grounded_observations,
      recommended_field_checks: parsed.recommended_field_checks,
      caveat: parsed.caveat,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Gemini API error';
    return {
      available: false,
      engine: 'Local Semantic NLP Engine (Gemini API fallback)',
      hypothesis_summary: '',
      evidence_grounded_observations: [],
      recommended_field_checks: [],
      caveat:
        'Gemini synthesis could not be completed at this moment. Displaying deterministic evidence from the Local Semantic NLP Engine.',
      fallback_reason: message,
    };
  }
}
