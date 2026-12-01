/**
 * Shared civic location presets and ready-to-try demo complaints.
 * Keeping these in one file makes it easy to adapt GRIP AI to any city or state.
 */

export interface WardLocationPreset {
  state: string;
  district: string;
  ward: string;
  locality: string;
}

export const WARD_LOCATION_PRESETS: WardLocationPreset[] = [
  {
    state: 'Maharashtra',
    district: 'Pune',
    ward: 'Ward 12 (Shivajinagar East)',
    locality: 'Sector 3 Market Lane',
  },
  {
    state: 'Maharashtra',
    district: 'Pune',
    ward: 'Ward 4 (Kothrud West)',
    locality: 'Paud Road Junction',
  },
  {
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    ward: 'Ward 7 (Indiranagar North)',
    locality: '12th Main Link Road',
  },
  {
    state: 'Maharashtra',
    district: 'Pune',
    ward: 'Ward 19 (Hadapsar Industrial)',
    locality: 'Magarpatta Approach Road',
  },
  {
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    ward: 'Ward 15 (Jayanagar South)',
    locality: '4th Block Market',
  },
  {
    state: 'Maharashtra',
    district: 'Pune',
    ward: 'Ward 22 (Baner Link)',
    locality: 'Baner Link Road',
  },
  {
    state: 'Rajasthan',
    district: 'Jaipur',
    ward: 'Ward 28 (Malviya Nagar)',
    locality: 'Gaurav Tower Road',
  },
];

export interface QuickDemoComplaint {
  label: string;
  summary: string;
  title: string;
  description: string;
  category: string;
  locationIndex: number;
}

export const QUICK_DEMO_COMPLAINTS: QuickDemoComplaint[] = [
  {
    label: 'Example 1: Dark Streetlight (Ward 7)',
    summary: 'Shows how GRIP AI matches differently worded complaints.',
    title: 'There is no proper lighting on our road',
    description:
      'After 7 PM the entire stretch near 12th Main Link Road stays completely dark. Pedestrians and cyclists face high safety risk because road lamps are not glowing.',
    category: 'Street Lighting',
    locationIndex: 2,
  },
  {
    label: 'Example 2: Repeat Water Leak (Ward 4)',
    summary: 'Shows how GRIP AI spots a problem that returned after a fix.',
    title: 'Underground water pipe leaking again near junction',
    description:
      'Clean drinking water pipeline started leaking heavily again near Paud Road Junction during morning supply hours. Tap pressure dropped across our building.',
    category: 'Water Supply',
    locationIndex: 1,
  },
  {
    label: 'Example 3: New One-Off Issue (Ward 28)',
    summary: 'Shows that unrelated complaints are NOT falsely marked as repeats.',
    title: 'Broken municipal park gate latch',
    description:
      'The iron entrance gate latch at Central Park Lane in Ward 28 broke off and needs welding so stray cattle cannot enter the walking track.',
    category: 'Other',
    locationIndex: 6,
  },
];
