import {
  COMPLAINT_CATEGORIES,
  type ComplaintCategory,
  type PriorityLevel,
} from '../../src/types/grip.ts';

export interface ClassificationResult {
  category: ComplaintCategory;
  department: string;
  keywords: string[];
  priority: PriorityLevel;
  extracted_location: string | null;
  confidence: number;
  explanation: string;
}

export const CATEGORY_TO_DEPARTMENT: Record<ComplaintCategory, string> = {
  'Water Supply': 'Water Supply & Pipeline Engineering Dept',
  'Waste Management': 'Solid Waste & Sanitation Dept',
  'Road Maintenance': 'Roads & Civil Works Dept',
  'Drainage and Sewage': 'Stormwater Drainage & Sewerage Dept',
  'Street Lighting': 'Urban Street Lighting & Electrical Dept',
  Electricity: 'Power Distribution & Grid Maintenance Dept',
  'Public Transport': 'Municipal Transit & Bus Operations Dept',
  'Public Health': 'Public Health & Vector Control Dept',
  Other: 'General Civic Administration Dept',
};

interface CategoryRule {
  category: ComplaintCategory;
  strongPhrases: string[];
  keywords: string[];
}

const CATEGORY_RULES: CategoryRule[] = [
  {
    category: 'Water Supply',
    strongPhrases: [
      'water pipeline',
      'pipe burst',
      'water leakage',
      'water leaking',
      'no water supply',
      'contaminated water',
      'low water pressure',
      'drinking water',
      'overhead tank',
      'water main',
      'water tanker',
      'muddy water',
    ],
    keywords: [
      'water',
      'pipeline',
      'pipe',
      'leak',
      'leakage',
      'leaking',
      'tap',
      'supply',
      'pressure',
      'tanker',
      'borewell',
      'valve',
      'contaminated',
      'potable',
      'burst',
      'seepage',
    ],
  },
  {
    category: 'Waste Management',
    strongPhrases: [
      'garbage collection',
      'waste collection',
      'garbage truck',
      'garbage van',
      'overflowing bin',
      'uncollected garbage',
      'solid waste',
      'door to door',
      'dumping yard',
      'dustbin overflow',
      'waste pickup',
    ],
    keywords: [
      'garbage',
      'waste',
      'trash',
      'rubbish',
      'refuse',
      'dustbin',
      'bin',
      'dump',
      'dumping',
      'sanitation',
      'sweeper',
      'sweeping',
      'compactor',
      'litter',
      'stink',
      'foul',
      'rotting',
      'collection',
    ],
  },
  {
    category: 'Road Maintenance',
    strongPhrases: [
      'road damage',
      'deep pothole',
      'potholes on',
      'broken road',
      'road cave',
      'asphalt peeling',
      'unpaved road',
      'speed breaker',
      'footpath broken',
      'road repair',
      'crater on road',
    ],
    keywords: [
      'road',
      'pothole',
      'potholes',
      'asphalt',
      'tar',
      'crater',
      'pavement',
      'footpath',
      'sidewalk',
      'carriageway',
      'resurfacing',
      'patching',
      'bumpy',
      'damaged',
      'collapsed',
      'median',
      'divider',
    ],
  },
  {
    category: 'Drainage and Sewage',
    strongPhrases: [
      'drainage blocked',
      'drain blockage',
      'sewage overflow',
      'sewer line',
      'stormwater drain',
      'manhole overflow',
      'open manhole',
      'clogged drain',
      'waterlogging',
      'gutter overflow',
      'choked drain',
    ],
    keywords: [
      'drain',
      'drainage',
      'sewage',
      'sewer',
      'manhole',
      'gutter',
      'clogged',
      'choked',
      'blocked',
      'waterlogging',
      'waterlogged',
      'stagnant',
      'stormwater',
      'nallah',
      'overflowing',
      'sludge',
      'effluent',
    ],
  },
  {
    category: 'Street Lighting',
    strongPhrases: [
      'street light',
      'streetlight',
      'streetlights',
      'no proper lighting',
      'lamp post',
      'light pole',
      'dark road',
      'dark stretch',
      'unlit street',
      'led pole',
      'road lighting',
      'lights not functioning',
      'lights not working',
    ],
    keywords: [
      'streetlight',
      'streetlights',
      'lighting',
      'lamp',
      'lamps',
      'dark',
      'darkness',
      'unlit',
      'pole',
      'bulb',
      'led',
      'flickering',
      'illumination',
      'night',
      'evening',
    ],
  },
  {
    category: 'Electricity',
    strongPhrases: [
      'power cut',
      'power outage',
      'voltage fluctuation',
      'transformer sparking',
      'transformer tripping',
      'feeder trip',
      'electric wire',
      'hanging cable',
      'frequent blackout',
    ],
    keywords: [
      'electricity',
      'power',
      'voltage',
      'transformer',
      'outage',
      'blackout',
      'feeder',
      'tripping',
      'sparks',
      'sparking',
      'substation',
      'phase',
      'current',
      'wire',
      'short-circuit',
    ],
  },
  {
    category: 'Public Transport',
    strongPhrases: [
      'bus stop',
      'bus shelter',
      'city bus',
      'bus frequency',
      'route cancelled',
      'late bus',
      'auto stand',
      'metro feeder',
    ],
    keywords: [
      'bus',
      'buses',
      'transit',
      'transport',
      'commuter',
      'commuters',
      'route',
      'shelter',
      'schedule',
      'timetable',
      'depot',
      'overcrowded',
      'conductor',
      'stop',
    ],
  },
  {
    category: 'Public Health',
    strongPhrases: [
      'mosquito breeding',
      'dengue cases',
      'fogging required',
      'stray dog',
      'primary health',
      'health clinic',
      'food adulteration',
      'epidemic risk',
      'vector control',
    ],
    keywords: [
      'mosquito',
      'mosquitoes',
      'dengue',
      'malaria',
      'fogging',
      'clinic',
      'hospital',
      'health',
      'hygiene',
      'vaccination',
      'stray',
      'rabies',
      'infection',
      'disease',
      'fever',
      'pest',
      'rodent',
    ],
  },
];

const CRITICAL_TERMS = [
  'accident',
  'injury',
  'injured',
  'live wire',
  'electrocution',
  'sparking',
  'open manhole',
  'contaminated',
  'sewage entering',
  'dengue',
  'epidemic',
  'hospital',
  'school children',
  'flooded',
  'sinkhole',
  'collapsed',
  'burst main',
  'unsafe at night',
  'emergency',
];

const HIGH_TERMS = [
  'days',
  'weeks',
  'repeated',
  'recurring',
  'again',
  'overflowing',
  'no water',
  'pitch dark',
  'completely dark',
  'severe',
  'major',
  'hazardous',
  'broken',
  'blocked',
  'stinking',
  'foul smell',
  'not functioning',
  'not working',
  'zero lighting',
];

const LOW_TERMS = [
  'minor',
  'slight',
  'request',
  'suggestion',
  'trimming',
  'cosmetic',
  'signboard',
  'painting',
];

function extractLocationFromText(text: string): string | null {
  const wardMatch = text.match(/\bward\s*(?:no\.?\s*)?(\d{1,3})\b/i);
  const sectorMatch = text.match(
    /\b(sector\s*\d+[a-z]?|phase\s*\d+|block\s*[a-z0-9]+|cross\s*\d+|lane\s*\d+|main\s+road|market\s+road|station\s+road|ring\s+road|colony|nagar|vihar|layout|chowk|junction)\b/i
  );

  const parts: string[] = [];
  if (wardMatch) parts.push(`Ward ${wardMatch[1]}`);
  if (sectorMatch) parts.push(sectorMatch[0]);
  return parts.length > 0 ? parts.join(', ') : null;
}

export function classifyComplaint(
  title: string,
  description: string,
  userProvidedCategory?: string
): ClassificationResult {
  const combined = `${title} ${description}`.toLowerCase();
  const tokens = combined
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  const tokenSet = new Set(tokens);

  const scores = new Map<ComplaintCategory, { score: number; matched: string[] }>();
  for (const cat of COMPLAINT_CATEGORIES) {
    scores.set(cat, { score: 0, matched: [] });
  }

  for (const rule of CATEGORY_RULES) {
    const entry = scores.get(rule.category)!;
    for (const phrase of rule.strongPhrases) {
      if (combined.includes(phrase)) {
        entry.score += 4.0;
        entry.matched.push(phrase);
      }
    }
    for (const kw of rule.keywords) {
      if (tokenSet.has(kw)) {
        entry.score += 1.6;
        if (!entry.matched.includes(kw)) entry.matched.push(kw);
      } else if (kw.length >= 5 && combined.includes(kw)) {
        entry.score += 1.1;
        if (!entry.matched.includes(kw)) entry.matched.push(kw);
      }
    }
  }

  // Disambiguate street lighting vs road maintenance when "road" + "lighting/dark" appear together
  const streetLightEntry = scores.get('Street Lighting')!;
  const roadEntry = scores.get('Road Maintenance')!;
  if (
    (combined.includes('lighting') ||
      combined.includes('streetlight') ||
      combined.includes('street light') ||
      combined.includes('lamp') ||
      combined.includes('dark') ||
      combined.includes('unlit')) &&
    streetLightEntry.score > 0
  ) {
    streetLightEntry.score += 2.5;
  }

  // Disambiguate drainage vs water supply when sewage/drain/waterlogging appear
  const drainEntry = scores.get('Drainage and Sewage')!;
  const waterEntry = scores.get('Water Supply')!;
  if (
    (combined.includes('drain') ||
      combined.includes('sewage') ||
      combined.includes('sewer') ||
      combined.includes('manhole') ||
      combined.includes('waterlog')) &&
    drainEntry.score > 0
  ) {
    drainEntry.score += 2.0;
  }
  if (
    (combined.includes('drinking water') ||
      combined.includes('water pipeline') ||
      combined.includes('water supply') ||
      combined.includes('water leak')) &&
    waterEntry.score > 0
  ) {
    waterEntry.score += 2.0;
  }

  let bestCategory: ComplaintCategory = 'Other';
  let bestScore = 0;
  let totalScore = 0;

  for (const [cat, info] of scores.entries()) {
    totalScore += info.score;
    if (info.score > bestScore) {
      bestScore = info.score;
      bestCategory = cat;
    }
  }

  if (bestScore === 0 && userProvidedCategory) {
    const valid = COMPLAINT_CATEGORIES.find(
      (c) => c.toLowerCase() === userProvidedCategory.toLowerCase()
    );
    if (valid) bestCategory = valid;
  }

  const matchedKeywords = Array.from(
    new Set(scores.get(bestCategory)?.matched ?? [])
  ).slice(0, 8);

  // Determine priority from risk/urgency lexical cues
  let priority: PriorityLevel = 'Medium';
  const criticalHits = CRITICAL_TERMS.filter((term) => combined.includes(term));
  const highHits = HIGH_TERMS.filter((term) => combined.includes(term));
  const lowHits = LOW_TERMS.filter((term) => combined.includes(term));

  if (criticalHits.length >= 1) {
    priority = 'Critical';
  } else if (highHits.length >= 2 || (highHits.length >= 1 && bestScore >= 4)) {
    priority = 'High';
  } else if (lowHits.length >= 1 && highHits.length === 0) {
    priority = 'Low';
  }

  const confidence =
    totalScore > 0
      ? Number(Math.min(0.97, Math.max(0.45, bestScore / (totalScore + 1.5) + 0.25)).toFixed(2))
      : 0.4;

  const extracted_location = extractLocationFromText(`${title} ${description}`);
  const department = CATEGORY_TO_DEPARTMENT[bestCategory];

  const explanation =
    matchedKeywords.length > 0
      ? `Classified as ${bestCategory} (${Math.round(confidence * 100)}% lexical confidence) based on terms: ${matchedKeywords.slice(0, 5).join(', ')}.`
      : `Defaulted to ${bestCategory} due to limited domain-specific keywords in complaint text.`;

  return {
    category: bestCategory,
    department,
    keywords: matchedKeywords,
    priority,
    extracted_location,
    confidence,
    explanation,
  };
}
