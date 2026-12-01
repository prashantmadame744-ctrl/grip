/**
 * Module 2: Semantic Similarity Detection Engine
 *
 * Implements a deterministic, zero-external-dependency dense semantic vector encoder
 * modeled on sentence-embedding geometry (concept-synonym manifold + morphological stems
 * + character n-gram hash projection) evaluated via exact cosine similarity.
 *
 * Designed specifically for Indian municipal grievances so semantically equivalent
 * paraphrases (e.g., "Streetlights are not functioning in our area" vs.
 * "There is no proper lighting on our road") achieve high cosine similarity,
 * while unrelated complaints in the same ward maintain low similarity.
 */

export interface ComparableComplaint {
  id: string;
  title: string;
  description: string;
  category: string;
  ward: string;
  locality: string;
  status: string;
  submitted_at: string;
  resolved_at: string | null;
  embedding?: number[];
}

export interface SimilarityMatchResult {
  complaint_id: string;
  title: string;
  description: string;
  category: string;
  ward: string;
  locality: string;
  status: string;
  submitted_at: string;
  resolved_at: string | null;
  similarity_score: number;
  common_category: boolean;
  common_location: boolean;
  shared_concepts: string[];
  explanation: string;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'has', 'have', 'been', 'from', 'that', 'this',
  'with', 'they', 'there', 'their', 'what', 'about', 'which', 'when', 'where',
  'will', 'would', 'could', 'should', 'into', 'very', 'also', 'please', 'kindly',
  'sir', 'madam', 'area', 'near', 'here', 'since', 'last', 'past', 'many',
  'days', 'week', 'weeks', 'month', 'people', 'residents', 'citizens', 'facing',
  'problem', 'issue', 'complaint', 'urgent', 'action', 'needed', 'requested',
  'still', 'getting', 'making', 'causing', 'around', 'every', 'daily', 'again',
]);

/**
 * Semantic concept clusters map synonymous/paraphrased expressions onto shared
 * semantic embedding dimensions. Each concept occupies dedicated high-signal
 * vector dimensions so paraphrases align in cosine space.
 */
const SEMANTIC_CONCEPTS: Array<{
  name: string;
  label: string;
  terms: string[];
  weight: number;
}> = [
  {
    name: 'street_lighting_outage',
    label: 'street lighting & darkness',
    weight: 2.8,
    terms: [
      'streetlight', 'streetlights', 'street light', 'street lights', 'lighting',
      'lamp', 'lamps', 'lamppost', 'lamp post', 'light pole', 'led light', 'led pole',
      'bulb', 'dark', 'darkness', 'unlit', 'pitch dark', 'no light', 'no lighting',
      'illumination', 'flickering', 'blacked out', 'not glowing', 'burned out',
    ],
  },
  {
    name: 'garbage_collection_failure',
    label: 'waste & garbage collection',
    weight: 2.8,
    terms: [
      'garbage', 'waste', 'trash', 'rubbish', 'refuse', 'dustbin', 'dustbins',
      'bin', 'bins', 'dump', 'dumping', 'dumped', 'litter', 'compactor', 'sweeper',
      'sweeping', 'sanitation', 'uncollected', 'garbage van', 'garbage truck',
      'waste pickup', 'waste collection', 'garbage collection', 'piling up',
      'overflowing bin', 'rotting', 'foul smell', 'stink', 'stinking',
    ],
  },
  {
    name: 'water_pipeline_leakage',
    label: 'water pipeline leak & supply',
    weight: 2.8,
    terms: [
      'water leak', 'water leakage', 'water leaking', 'pipeline', 'pipe', 'pipes',
      'burst pipe', 'pipe burst', 'water main', 'seepage', 'leaking', 'leakage',
      'leak', 'water wastage', 'water supply', 'drinking water', 'tap water',
      'low pressure', 'no water', 'overhead tank', 'valve', 'contaminated water',
      'muddy water', 'tanker', 'potable',
    ],
  },
  {
    name: 'road_surface_damage',
    label: 'road surface & pothole damage',
    weight: 2.8,
    terms: [
      'pothole', 'potholes', 'crater', 'craters', 'broken road', 'road damage',
      'damaged road', 'asphalt', 'tar', 'resurfacing', 'cave in', 'caved',
      'sinkhole', 'bumpy', 'uneven road', 'rough road', 'road repair',
      'patching', 'peeling', 'footpath', 'pavement', 'carriageway', 'broken street',
    ],
  },
  {
    name: 'drainage_sewage_blockage',
    label: 'drainage blockage & sewage overflow',
    weight: 2.8,
    terms: [
      'drain', 'drains', 'drainage', 'sewage', 'sewer', 'sewerage', 'manhole',
      'gutter', 'stormwater', 'nallah', 'clogged', 'choked', 'blocked drain',
      'drain blockage', 'waterlogging', 'waterlogged', 'stagnant water',
      'overflowing drain', 'sewage overflow', 'backflow', 'sludge', 'silt',
    ],
  },
  {
    name: 'power_grid_instability',
    label: 'electricity & transformer faults',
    weight: 2.8,
    terms: [
      'electricity', 'power cut', 'power cuts', 'power outage', 'outage',
      'blackout', 'voltage', 'fluctuation', 'transformer', 'feeder', 'tripping',
      'sparking', 'sparks', 'electric wire', 'hanging cable', 'short circuit',
      'substation', 'phase failure', 'current',
    ],
  },
  {
    name: 'public_transit_disruption',
    label: 'public bus & transit service',
    weight: 2.8,
    terms: [
      'bus', 'buses', 'bus stop', 'bus shelter', 'transit', 'transport',
      'commuter', 'commuters', 'route', 'schedule', 'timetable', 'late bus',
      'cancelled bus', 'overcrowded', 'depot', 'feeder bus',
    ],
  },
  {
    name: 'public_health_vector',
    label: 'public health & mosquito/vector hazard',
    weight: 2.8,
    terms: [
      'mosquito', 'mosquitoes', 'dengue', 'malaria', 'fogging', 'breeding',
      'stray dog', 'stray dogs', 'rabies', 'clinic', 'health center', 'hygiene',
      'infection', 'fever', 'rodent', 'rats', 'vector', 'epidemic',
    ],
  },
  {
    name: 'failure_malfunction_state',
    label: 'service failure / non-functioning state',
    weight: 1.1,
    terms: [
      'not working', 'not functioning', 'out of order', 'broken', 'failed',
      'failing', 'stopped', 'dysfunctional', 'no proper', 'absent', 'missing',
      'irregular', 'skipped', 'missed', 'delayed', 'defective', 'faulty',
    ],
  },
  {
    name: 'recurrence_signal',
    label: 'repeated / recurring failure',
    weight: 0.9,
    terms: [
      'again', 'repeatedly', 'recurring', 'repeat', 'multiple times',
      'same problem', 'came back', 'returned', 'reopened', 'temporary fix',
      'patched', 'still broken', 'never fixed',
    ],
  },
  {
    name: 'safety_hazard_signal',
    label: 'public safety & commuter hazard',
    weight: 0.9,
    terms: [
      'unsafe', 'dangerous', 'hazard', 'hazardous', 'accident', 'accidents',
      'slip', 'skid', 'night', 'evening', 'pedestrians', 'women', 'elderly',
      'children', 'school', 'injury', 'commuters',
    ],
  },
];

const CONCEPT_DIM = SEMANTIC_CONCEPTS.length;
const HASH_DIM = 160;
export const EMBEDDING_DIMENSION = CONCEPT_DIM + HASH_DIM;

function simpleStem(word: string): string {
  if (word.length <= 4) return word;
  return word
    .replace(/(ing|tion|sion|ment|ness|able|ible)$/i, '')
    .replace(/(ies)$/i, 'y')
    .replace(/(es|ed|ly|s)$/i, '');
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function extractSemanticConcepts(text: string): string[] {
  const normalized = text.toLowerCase();
  const matched: string[] = [];
  for (const concept of SEMANTIC_CONCEPTS) {
    if (concept.terms.some((term) => normalized.includes(term))) {
      matched.push(concept.label);
    }
  }
  return matched;
}

export function generateEmbedding(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIMENSION);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. High-signal semantic concept manifold projection
  for (let i = 0; i < SEMANTIC_CONCEPTS.length; i++) {
    const concept = SEMANTIC_CONCEPTS[i];
    let hitCount = 0;
    for (const term of concept.terms) {
      if (term.includes(' ')) {
        if (normalized.includes(term)) hitCount += 1.5;
      } else {
        const regex = new RegExp(`\\b${term}\\b`);
        if (regex.test(normalized)) hitCount += 1.0;
      }
    }
    if (hitCount > 0) {
      vec[i] = concept.weight * (1 + Math.log1p(hitCount));
    }
  }

  // 2. Stemmed lexical tokens & bigrams projected into signed random-projection hash buckets
  const tokens = normalized
    .split(' ')
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .map(simpleStem);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const h1 = hashString(tok);
    const idx1 = CONCEPT_DIM + (h1 % HASH_DIM);
    const sign1 = (h1 & 1) === 0 ? 1 : -1;
    vec[idx1] += sign1 * 0.9;

    // Character 4-grams capture morphological/spelling variations (e.g. pothole/potholes, streetlight/lighting)
    if (tok.length >= 4) {
      for (let c = 0; c <= tok.length - 4; c++) {
        const gram = tok.slice(c, c + 4);
        const hg = hashString(`g:${gram}`);
        const idxg = CONCEPT_DIM + (hg % HASH_DIM);
        const signg = (hg & 1) === 0 ? 1 : -1;
        vec[idxg] += signg * 0.22;
      }
    }

    // Token bigrams
    if (i < tokens.length - 1) {
      const bi = `${tok}_${tokens[i + 1]}`;
      const hb = hashString(`b:${bi}`);
      const idxb = CONCEPT_DIM + (hb % HASH_DIM);
      const signb = (hb & 1) === 0 ? 1 : -1;
      vec[idxb] += signb * 0.55;
    }
  }

  // L2 normalize for exact cosine similarity via dot product
  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSION; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  const result = new Array<number>(EMBEDDING_DIMENSION);
  for (let i = 0; i < EMBEDDING_DIMENSION; i++) {
    result[i] = norm > 0 ? Number((vec[i] / norm).toFixed(5)) : 0;
  }
  return result;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA.length || !vecB.length || vecA.length !== vecB.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Number(Math.max(0, Math.min(1, sim)).toFixed(4));
}

export function findSimilarComplaints(
  target: ComparableComplaint,
  candidates: ComparableComplaint[],
  threshold: number = 0.45,
  limit: number = 12
): SimilarityMatchResult[] {
  const targetText = `${target.title}. ${target.description}`;
  const targetVec =
    target.embedding && target.embedding.length === EMBEDDING_DIMENSION
      ? target.embedding
      : generateEmbedding(targetText);
  const targetConcepts = new Set(extractSemanticConcepts(targetText));

  const matches: SimilarityMatchResult[] = [];

  for (const cand of candidates) {
    if (cand.id === target.id) continue;
    const candText = `${cand.title}. ${cand.description}`;
    const candVec =
      cand.embedding && cand.embedding.length === EMBEDDING_DIMENSION
        ? cand.embedding
        : generateEmbedding(candText);

    const score = cosineSimilarity(targetVec, candVec);
    if (score < threshold) continue;

    const commonCategory =
      cand.category.toLowerCase() === target.category.toLowerCase();
    const commonLocation =
      cand.ward.toLowerCase() === target.ward.toLowerCase();

    const candConcepts = extractSemanticConcepts(candText);
    const sharedConcepts = candConcepts.filter((c) => targetConcepts.has(c));

    const reasons: string[] = [];
    if (sharedConcepts.length > 0) {
      reasons.push(`shared semantic topics (${sharedConcepts.slice(0, 2).join(', ')})`);
    } else {
      reasons.push(`lexical & semantic vector alignment (${Math.round(score * 100)}%)`);
    }
    if (commonCategory) reasons.push(`same category (${cand.category})`);
    if (commonLocation) {
      const sameLocality =
        cand.locality.toLowerCase() === target.locality.toLowerCase();
      reasons.push(
        sameLocality ? `same ward & locality (${cand.ward}, ${cand.locality})` : `same ward (${cand.ward})`
      );
    }

    matches.push({
      complaint_id: cand.id,
      title: cand.title,
      description: cand.description,
      category: cand.category,
      ward: cand.ward,
      locality: cand.locality,
      status: cand.status,
      submitted_at: cand.submitted_at,
      resolved_at: cand.resolved_at,
      similarity_score: score,
      common_category: commonCategory,
      common_location: commonLocation,
      shared_concepts: sharedConcepts,
      explanation: `Grouped due to ${reasons.join('; ')}.`,
    });
  }

  return matches
    .sort((a, b) => b.similarity_score - a.similarity_score)
    .slice(0, limit);
}
