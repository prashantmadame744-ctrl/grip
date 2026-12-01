import type Database from 'better-sqlite3';
import type { ComplaintCategory, ComplaintStatus, PriorityLevel } from '../../src/types/grip.ts';
import { CATEGORY_TO_DEPARTMENT, classifyComplaint } from '../ai/classification.ts';
import { rebuildIssueClusters } from '../ai/clusteringAndRootCause.ts';
import { detectRepeatIncident, type RepeatDetectionInput } from '../ai/repeatDetection.ts';
import { generateEmbedding } from '../ai/similarity.ts';

interface SeedComplaintSpec {
  title: string;
  description: string;
  category: ComplaintCategory;
  state: string;
  district: string;
  ward: string;
  locality: string;
  daysAgo: number;
  status: ComplaintStatus;
  resolvedDaysAfter?: number;
  submittedBy: string;
  isAnonymous: number;
  feedback?: { rating: number; resolvedConfirm: number; comment: string };
}

const DEPARTMENTS_SEED = [
  {
    name: CATEGORY_TO_DEPARTMENT['Water Supply'],
    code: 'WSPE',
    head_officer: 'Er. Rajesh Kulkarni',
    contact_email: 'water.supply@civic-demo.gov.in',
    sla_days: 4,
  },
  {
    name: CATEGORY_TO_DEPARTMENT['Waste Management'],
    code: 'SWMS',
    head_officer: 'Dr. Meera Deshmukh',
    contact_email: 'sanitation@civic-demo.gov.in',
    sla_days: 3,
  },
  {
    name: CATEGORY_TO_DEPARTMENT['Road Maintenance'],
    code: 'RDCW',
    head_officer: 'Er. Arvind Nair',
    contact_email: 'roads@civic-demo.gov.in',
    sla_days: 10,
  },
  {
    name: CATEGORY_TO_DEPARTMENT['Drainage and Sewage'],
    code: 'SWDS',
    head_officer: 'Er. Sunita Patil',
    contact_email: 'drainage@civic-demo.gov.in',
    sla_days: 5,
  },
  {
    name: CATEGORY_TO_DEPARTMENT['Street Lighting'],
    code: 'USLE',
    head_officer: 'Er. Vikram Joshi',
    contact_email: 'streetlights@civic-demo.gov.in',
    sla_days: 4,
  },
  {
    name: CATEGORY_TO_DEPARTMENT.Electricity,
    code: 'PDGM',
    head_officer: 'Er. Pradeep Verma',
    contact_email: 'powergrid@civic-demo.gov.in',
    sla_days: 2,
  },
  {
    name: CATEGORY_TO_DEPARTMENT['Public Transport'],
    code: 'MTBO',
    head_officer: 'Shri Anoop Menon',
    contact_email: 'transit@civic-demo.gov.in',
    sla_days: 7,
  },
  {
    name: CATEGORY_TO_DEPARTMENT['Public Health'],
    code: 'PHVC',
    head_officer: 'Dr. Kavita Iyer',
    contact_email: 'publichealth@civic-demo.gov.in',
    sla_days: 3,
  },
  {
    name: CATEGORY_TO_DEPARTMENT.Other,
    code: 'GCAD',
    head_officer: 'Shri Harish Rao',
    contact_email: 'civicadmin@civic-demo.gov.in',
    sla_days: 7,
  },
];

function isoDaysAgo(daysAgo: number, hourOffset: number = 10): string {
  const d = new Date(Date.now() - daysAgo * 86400000);
  d.setUTCHours(hourOffset % 24, (daysAgo * 13) % 60, 0, 0);
  return d.toISOString();
}

function buildSyntheticDataset(): SeedComplaintSpec[] {
  const items: SeedComplaintSpec[] = [];

  // =========================================================================
  // SCENARIO 1: Ward 12 (Shivajinagar East) — Repeated Garbage Collection Failures
  // 20 complaints over 52 days; preventive action completed 18 days ago with
  // sharp drop in post-action frequency (only 2 post-action complaints).
  // =========================================================================
  const w12GarbagePhrases: Array<[string, string, string, number, ComplaintStatus, number | undefined]> = [
    [
      'Garbage van skipped Sector 3 lane',
      'Municipal garbage collection truck has not arrived in Sector 3 for four days. Household waste bags are piling up beside the corner dustbin.',
      'Sector 3 Market Lane', 54, 'Closed', 3,
    ],
    [
      'Overflowing community dustbin near Bus Depot',
      'The large garbage bin near Shivajinagar Bus Depot is overflowing onto the footpath with rotting kitchen waste and foul smell.',
      'Bus Depot Cross', 51, 'Closed', 2,
    ],
    [
      'Uncollected solid waste piling up on Cross 4',
      'Sanitation sweepers and waste collection vehicles did not cover Cross 4 this week. Stray cattle are scattering rubbish across the lane.',
      'Cross 4 Residency', 48, 'Closed', 3,
    ],
    [
      'No door-to-door garbage pickup in Ward 12',
      'Door to door waste collection has become completely irregular in Sector 3. Residents have no option but to dump refuse near the vacant plot.',
      'Sector 3 Market Lane', 45, 'Resolved', 2,
    ],
    [
      'Rotting garbage heap creating severe stink',
      'Even after last week clearance, garbage has piled up again at the Bus Depot corner bin. Foul smell is unbearable for pedestrians.',
      'Bus Depot Cross', 43, 'Closed', 3,
    ],
    [
      'Garbage compactor vehicle not visiting Cross 4',
      'Our street in Ward 12 was skipped again by the municipal garbage pickup truck for three straight mornings. Waste bins are full.',
      'Cross 4 Residency', 40, 'Closed', 2,
    ],
    [
      'Trash bins overflowing again near Gandhi Chowk',
      'Sanitation waste bins near Gandhi Chowk are overflowing onto the road. Previous complaint was marked closed but collection stopped again.',
      'Gandhi Chowk', 38, 'Resolved', 2,
    ],
    [
      'Refuse and litter accumulating outside apartments',
      'Waste collection schedule is erratic in Sector 3 Market Lane. Uncollected trash bags have been sitting outside gates for five days.',
      'Sector 3 Market Lane', 36, 'Closed', 2,
    ],
    [
      'Municipal sweeper and garbage truck absent',
      'No garbage truck or sanitation worker came to Cross 4 Residency since Monday. Dry and wet rubbish is rotting near the corner.',
      'Cross 4 Residency', 34, 'Closed', 3,
    ],
    [
      'Repeated waste dumping overflow at Bus Depot',
      'The corner garbage bin at Bus Depot Cross is spilling waste onto the street again despite being cleared ten days ago.',
      'Bus Depot Cross', 32, 'Resolved', 2,
    ],
    [
      'Irregular solid waste pickup in Ward 12 lanes',
      'Garbage van arrives only twice a week instead of daily in Gandhi Chowk. Overflowing bins are causing severe sanitation nuisance.',
      'Gandhi Chowk', 30, 'Closed', 2,
    ],
    [
      'Uncollected refuse heaps blocking sidewalk',
      'Piles of uncollected household garbage and plastic trash are blocking the footpath in Sector 3 Market Lane again.',
      'Sector 3 Market Lane', 28, 'Closed', 2,
    ],
    [
      'Garbage collection stopped after previous closure',
      'Last complaint was resolved temporarily, but waste collection van again missed Cross 4 Residency for four days running.',
      'Cross 4 Residency', 26, 'Resolved', 2,
    ],
    [
      'Overflowing rubbish bin near school gate',
      'Rotting garbage and uncollected trash near Gandhi Chowk school gate are attracting flies and emitting strong foul odor.',
      'Gandhi Chowk', 24, 'Closed', 2,
    ],
    [
      'Sanitation pickup missed all week in Sector 3',
      'Solid waste collection truck skipped our entire lane in Sector 3 Market Lane. Dustbins are overflowing onto the carriageway.',
      'Sector 3 Market Lane', 22, 'Resolved', 2,
    ],
    [
      'Daily waste van not coming to Bus Depot Cross',
      'No municipal garbage collection since Thursday at Bus Depot Cross. Rubbish bags are tearing open along the roadside.',
      'Bus Depot Cross', 21, 'Closed', 2,
    ],
    [
      'Stinking garbage dump returning near Cross 4',
      'Garbage dump has returned within days of clearance at Cross 4 Residency. Collection route clearly misses our inner lane.',
      'Cross 4 Residency', 20, 'Resolved', 1,
    ],
    [
      'Waste bins full and uncollected in Gandhi Chowk',
      'Household trash and market waste have been overflowing from municipal bins in Gandhi Chowk for three days.',
      'Gandhi Chowk', 19, 'Resolved', 1,
    ],
    // Post-intervention (action completed 18 days ago -> only 2 minor incidents in 18 days!)
    [
      'Evening market bin slightly overfilled near Chowk',
      'Morning garbage pickup happened on time, but weekend market waste filled the Gandhi Chowk bin by late evening.',
      'Gandhi Chowk', 9, 'Resolved', 1,
    ],
    [
      'Single missed pickup on inner Sector 3 lane',
      'Secondary garbage van was delayed by one morning on Sector 3 Market Lane, leaving two bins full.',
      'Sector 3 Market Lane', 3, 'Open', undefined,
    ],
  ];

  w12GarbagePhrases.forEach(([title, desc, loc, daysAgo, status, resAfter], idx) => {
    items.push({
      title,
      description: desc,
      category: 'Waste Management',
      state: 'Maharashtra',
      district: 'Pune',
      ward: 'Ward 12 (Shivajinagar East)',
      locality: loc,
      daysAgo,
      status,
      resolvedDaysAfter: resAfter,
      submittedBy: idx % 3 === 0 ? 'Anonymous Citizen' : `Citizen W12-${idx + 1}`,
      isAnonymous: idx % 3 === 0 ? 1 : 0,
      feedback:
        status === 'Resolved' || status === 'Closed'
          ? daysAgo < 18
            ? { rating: 4, resolvedConfirm: 1, comment: 'Pickup schedule has been much more regular since the new route timings.' }
            : idx % 4 === 0
              ? { rating: 2, resolvedConfirm: 0, comment: 'Bin was cleared once but started overflowing again within 4 days.' }
              : undefined
          : undefined,
    });
  });

  // =========================================================================
  // SCENARIO 2: Ward 4 (Kothrud West) — Recurring Water Pipeline Leakage
  // 18 complaints over 60 days; active high-priority cluster (action In Progress)
  // =========================================================================
  const w4WaterPhrases: Array<[string, string, string, number, ComplaintStatus, number | undefined]> = [
    [
      'Water pipeline leaking near Paud Road Junction',
      'Underground drinking water pipeline is leaking continuously at Paud Road Junction, wasting thousands of liters of clean water daily.',
      'Paud Road Junction', 58, 'Closed', 4,
    ],
    [
      'Low water pressure and pipe seepage in Lane 2',
      'Clean tap water is seeping up through the road surface near Lane 2, causing very low water pressure in residential overhead tanks.',
      'Dahanukar Lane 2', 52, 'Closed', 3,
    ],
    [
      'Burst water supply pipe flooding footpath',
      'Main water supply pipe joint burst early morning during pumping hours at Paud Road Junction. Water is flowing into the gutter.',
      'Paud Road Junction', 46, 'Resolved', 3,
    ],
    [
      'Water leakage resumed after temporary pipe clamp',
      'The metal clamp put on the leaking water pipeline last week has come loose again. Drinking water is gushing out during morning supply.',
      'Paud Road Junction', 40, 'Closed', 3,
    ],
    [
      'Muddy contaminated tap water after pipeline leak',
      'Due to the recurring underground water pipe leak on Dahanukar Lane 2, morning drinking water from taps is muddy and smells of soil.',
      'Dahanukar Lane 2', 35, 'Closed', 2,
    ],
    [
      'Continuous water wastage from cracked supply valve',
      'The municipal water distribution valve chamber near Ideal Colony Gate is leaking heavily every morning when supply starts.',
      'Ideal Colony Gate', 31, 'Resolved', 3,
    ],
    [
      'Water main leak returned at same Paud Road spot',
      'Same underground water pipeline at Paud Road Junction started leaking again barely a week after the previous ticket was closed.',
      'Paud Road Junction', 26, 'Closed', 2,
    ],
    [
      'Zero water pressure on upper floors due to main leak',
      'Because of heavy water pipeline leakage along Dahanukar Lane 2, homes are getting almost no potable water pressure during supply hours.',
      'Dahanukar Lane 2', 22, 'Resolved', 2,
    ],
    [
      'Drinking water gushing from road joint again',
      'Clean potable water is bubbling up from the asphalt seam at Ideal Colony Gate for the fourth time in two months.',
      'Ideal Colony Gate', 18, 'Closed', 3,
    ],
    [
      'Pipe joint failure recurring near Paud Road',
      'Water supply line burst again right next to the patched section at Paud Road Junction. Heavy water wastage every morning from 6 AM to 9 AM.',
      'Paud Road Junction', 14, 'Resolved', 2,
    ],
    [
      'Seepage from municipal water line damaging road',
      'Constant water leakage from the buried supply pipe in Dahanukar Lane 2 is turning the road soggy and cutting supply pressure.',
      'Dahanukar Lane 2', 11, 'In Progress', undefined,
    ],
    [
      'Heavy water pipeline leak at Paud Road corner',
      'Morning water supply is flooding the corner near Paud Road Junction due to another pipe joint burst. Needs permanent pipe replacement.',
      'Paud Road Junction', 8, 'In Progress', undefined,
    ],
    [
      'Contaminated muddy water supply in Ideal Colony',
      'Tap water has turned brownish again in Ideal Colony Gate following the recurring pipeline leak in the distribution main.',
      'Ideal Colony Gate', 6, 'Open', undefined,
    ],
    [
      'Multiple homes reporting no tap water pressure',
      'Entire row of buildings on Dahanukar Lane 2 received barely 10 minutes of low pressure water due to the active pipeline burst nearby.',
      'Dahanukar Lane 2', 5, 'Open', undefined,
    ],
    [
      'Water pipeline leaking heavily near Paud Road',
      'Large stream of drinking water leaking from underground pipe at Paud Road Junction this morning. Already reported previously.',
      'Paud Road Junction', 4, 'Open', undefined,
    ],
    [
      'Urgent water pipe burst wasting drinking water',
      'Clean drinking water pipeline burst again at Paud Road Junction. Footpath is flooded and pressure in surrounding homes dropped to zero.',
      'Paud Road Junction', 3, 'Open', undefined,
    ],
    [
      'Same water line leaking at Paud Road Junction',
      'Clean drinking water pipeline leaking heavily at Paud Road Junction, footpath flooded and zero pressure in homes.',
      'Paud Road Junction', 2, 'Open', undefined,
    ],
    [
      'Valve chamber overflowing potable water daily',
      'Municipal water valve chamber at Ideal Colony Gate is still leaking continuously during morning supply hours.',
      'Ideal Colony Gate', 1, 'Open', undefined,
    ],
  ];

  w4WaterPhrases.forEach(([title, desc, loc, daysAgo, status, resAfter], idx) => {
    items.push({
      title,
      description: desc,
      category: 'Water Supply',
      state: 'Maharashtra',
      district: 'Pune',
      ward: 'Ward 4 (Kothrud West)',
      locality: loc,
      daysAgo,
      status,
      resolvedDaysAfter: resAfter,
      submittedBy: idx % 2 === 0 ? 'Anonymous Citizen' : `Resident Kothrud-${idx + 1}`,
      isAnonymous: idx % 2 === 0 ? 1 : 0,
      feedback:
        status === 'Closed' && idx % 3 === 0
          ? { rating: 2, resolvedConfirm: 0, comment: 'Temporary clamp failed again within 10 days.' }
          : undefined,
    });
  });

  // =========================================================================
  // SCENARIO 3: Ward 7 (Indiranagar North) — Repeated Streetlight Failures
  // 17 varied-phrasing complaints (testing paraphrase semantic similarity!)
  // Preventive action completed 14 days ago -> dropped to 1 minor report
  // =========================================================================
  const w7LightPhrases: Array<[string, string, string, number, ComplaintStatus, number | undefined]> = [
    [
      'Streetlights are not functioning in our area',
      'Streetlights are not functioning along 12th Main Link Road for the past week. Commuters are walking in complete darkness after sunset.',
      '12th Main Link Road', 56, 'Closed', 3,
    ],
    [
      'There is no proper lighting on our road',
      'There is no proper lighting on our road near Indiranagar Park Stretch after 7 PM. Two-wheelers and pedestrians face high accident risk.',
      'Indiranagar Park Stretch', 51, 'Closed', 2,
    ],
    [
      'Entire stretch pitch dark at night',
      'Eight consecutive lamp posts along 12th Main Link Road have stopped glowing. It is completely unlit and unsafe for women returning home.',
      '12th Main Link Road', 47, 'Closed', 3,
    ],
    [
      'LED light poles flickering and turning off',
      'Street illumination poles near Metro Feeder Lane keep flickering at 8 PM and then stay blacked out all night.',
      'Metro Feeder Lane', 43, 'Resolved', 2,
    ],
    [
      'Road darkness returned after bulb replacement',
      'Electricians replaced bulbs last week, but the streetlights on 12th Main Link Road failed again yesterday evening.',
      '12th Main Link Road', 39, 'Closed', 3,
    ],
    [
      'No street illumination near bus stop',
      'Lamp posts near Indiranagar Park Stretch bus shelter are completely dead again. Pedestrians cannot see potholes in the dark.',
      'Indiranagar Park Stretch', 35, 'Closed', 2,
    ],
    [
      'Unlit street causing evening safety hazard',
      'Zero lighting along Metro Feeder Lane since three nights. Previously resolved ticket did not fix the underlying pole line outage.',
      'Metro Feeder Lane', 32, 'Resolved', 2,
    ],
    [
      'Multiple street lamps out of order again',
      'All six LED street lamps between the clinic and circle on 12th Main Link Road are not working at night.',
      '12th Main Link Road', 29, 'Closed', 2,
    ],
    [
      'Street light feeder tripping every evening',
      'The entire row of road lights on Indiranagar Park Stretch switches off around 7:30 PM leaving the avenue pitch dark.',
      'Indiranagar Park Stretch', 27, 'Closed', 2,
    ],
    [
      'Broken road lighting near Metro Feeder',
      'There is no illumination on Metro Feeder Lane after dark. Light poles look intact but none of the lamps turn on.',
      'Metro Feeder Lane', 24, 'Resolved', 2,
    ],
    [
      'Dark road stretch unsafe for senior citizens',
      'Streetlights are not functioning again on 12th Main Link Road. Senior citizens cannot walk safely after evening hours.',
      '12th Main Link Road', 22, 'Closed', 2,
    ],
    [
      'Repeated streetlight blackout on Park Stretch',
      'Road lamps went dead for the fourth time this month at Indiranagar Park Stretch despite earlier repairs.',
      'Indiranagar Park Stretch', 20, 'Resolved', 2,
    ],
    [
      'Lamp posts not glowing near 12th Main',
      'Evening darkness across 12th Main Link Road because street light poles have stopped working once again.',
      '12th Main Link Road', 18, 'Closed', 2,
    ],
    [
      'No proper street lighting near Metro lane',
      'Metro Feeder Lane has zero functioning streetlights right now. Completely dark after sunset.',
      'Metro Feeder Lane', 17, 'Resolved', 2,
    ],
    [
      'Street lamps dead across two blocks',
      'Continuous streetlight failure across 12th Main Link Road and Indiranagar Park Stretch; needs electrical feeder inspection.',
      '12th Main Link Road', 16, 'Resolved', 1,
    ],
    [
      'All road lights went out during light rain',
      'As soon as light drizzle started, the streetlights on 12th Main Link Road tripped off leaving the whole stretch unlit.',
      '12th Main Link Road', 15, 'Resolved', 1,
    ],
    // Post-intervention (completed 14 days ago -> only 1 single pole bulb report)
    [
      'Single pole light dim near park gate',
      'Main stretch streetlights are working reliably now, only one individual lamp near Indiranagar Park Stretch gate is dim.',
      'Indiranagar Park Stretch', 4, 'Open', undefined,
    ],
  ];

  w7LightPhrases.forEach(([title, desc, loc, daysAgo, status, resAfter], idx) => {
    items.push({
      title,
      description: desc,
      category: 'Street Lighting',
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      ward: 'Ward 7 (Indiranagar North)',
      locality: loc,
      daysAgo,
      status,
      resolvedDaysAfter: resAfter,
      submittedBy: idx % 3 === 0 ? 'Anonymous Citizen' : `Commuter W7-${idx + 1}`,
      isAnonymous: idx % 3 === 0 ? 1 : 0,
      feedback:
        daysAgo < 20 && (status === 'Resolved' || status === 'Closed')
          ? { rating: 5, resolvedConfirm: 1, comment: 'After the feeder box overhaul, lights have stayed on continuously even during rain.' }
          : undefined,
    });
  });

  // =========================================================================
  // SCENARIO 4: Ward 19 (Hadapsar Industrial) — Repeated Road Damage & Potholes
  // 16 complaints — Active cluster with unverified AI hypothesis awaiting officer decision
  // =========================================================================
  const w19RoadPhrases: Array<[string, string, string, number, ComplaintStatus, number | undefined]> = [
    [
      'Deep potholes on Magarpatta Approach Road',
      'Multiple deep potholes have opened up across Magarpatta Approach Road causing two-wheelers to skid daily.',
      'Magarpatta Approach Road', 55, 'Closed', 6,
    ],
    [
      'Broken asphalt carriageway near Industrial Gate 2',
      'Road surface near Industrial Gate 2 has completely peeled away, leaving gravel and sharp craters across both lanes.',
      'Industrial Gate 2', 49, 'Closed', 5,
    ],
    [
      'Cold-mix patch washed away within two weeks',
      'The pothole repair done on Magarpatta Approach Road already crumbled under truck traffic. Large craters are back.',
      'Magarpatta Approach Road', 41, 'Closed', 4,
    ],
    [
      'Road cave-in hazard near Gadital Chowk',
      'A section of the main road near Gadital Chowk has sunk by six inches creating a severe accident hazard for commuters.',
      'Gadital Chowk', 36, 'Resolved', 5,
    ],
    [
      'Severe bumpy road and potholes returning',
      'Asphalt resurfacing near Industrial Gate 2 broke down again. Buses and autos have to swerve dangerously around deep pits.',
      'Industrial Gate 2', 31, 'Closed', 4,
    ],
    [
      'Craters on carriageway causing traffic jams',
      'Deep potholes returned along Magarpatta Approach Road right after previous repair was closed. Morning traffic crawls to a halt.',
      'Magarpatta Approach Road', 26, 'Resolved', 3,
    ],
    [
      'Damaged road edge and broken footpath slabs',
      'Heavy trucks have crushed the road shoulder and footpath near Industrial Gate 2. Pedestrians are forced onto the broken road.',
      'Industrial Gate 2', 22, 'Closed', 4,
    ],
    [
      'Pothole cluster reappeared near Gadital Chowk',
      'Same stretch near Gadital Chowk is full of deep water-filled potholes again. Patchwork is not holding up.',
      'Gadital Chowk', 18, 'Resolved', 3,
    ],
    [
      'Two-wheeler rider injured on broken road',
      'A commuter slipped and got injured yesterday evening due to unmarked deep potholes on Magarpatta Approach Road.',
      'Magarpatta Approach Road', 14, 'In Progress', undefined,
    ],
    [
      'Asphalt peeling across entire left lane',
      'Left carriageway near Industrial Gate 2 has completely disintegrated into loose stones and deep craters again.',
      'Industrial Gate 2', 11, 'In Progress', undefined,
    ],
    [
      'Recurring road surface collapse at Approach Road',
      'Third time in two months that Magarpatta Approach Road has developed large potholes after temporary tar filling.',
      'Magarpatta Approach Road', 8, 'Open', undefined,
    ],
    [
      'Broken street near Gadital bus stop',
      'Huge craters in front of Gadital Chowk bus stop make boarding dangerous and splash muddy water on commuters.',
      'Gadital Chowk', 6, 'Open', undefined,
    ],
    [
      'Deep road pits damaging vehicle axles',
      'Repeatedly damaged road stretch at Magarpatta Approach Road has massive potholes again. Urgent hot-mix resurfacing needed.',
      'Magarpatta Approach Road', 5, 'Open', undefined,
    ],
    [
      'Uneven broken tarmac outside Gate 2',
      'Severe road damage outside Industrial Gate 2 with exposed aggregate and collapsed edges.',
      'Industrial Gate 2', 3, 'Open', undefined,
    ],
    [
      'Large crater formed on Magarpatta Approach',
      'Deep crater on Magarpatta Approach Road right where temporary patching was done three weeks ago.',
      'Magarpatta Approach Road', 2, 'Open', undefined,
    ],
    [
      'Dangerous potholes still open at Gadital Chowk',
      'Potholes on Gadital Chowk carriageway are widening every day under heavy commercial traffic.',
      'Gadital Chowk', 1, 'Open', undefined,
    ],
  ];

  w19RoadPhrases.forEach(([title, desc, loc, daysAgo, status, resAfter], idx) => {
    items.push({
      title,
      description: desc,
      category: 'Road Maintenance',
      state: 'Maharashtra',
      district: 'Pune',
      ward: 'Ward 19 (Hadapsar Industrial)',
      locality: loc,
      daysAgo,
      status,
      resolvedDaysAfter: resAfter,
      submittedBy: idx % 2 === 0 ? 'Anonymous Citizen' : `Commuter W19-${idx + 1}`,
      isAnonymous: idx % 2 === 0 ? 1 : 0,
    });
  });

  // =========================================================================
  // SCENARIO 5: Ward 15 (Jayanagar South) — Recurring Drainage & Sewage Blockage
  // 15 complaints — Pending officer approval on preventive action
  // =========================================================================
  const w15DrainPhrases: Array<[string, string, string, number, ComplaintStatus, number | undefined]> = [
    [
      'Stormwater drain choked near 4th Block Market',
      'The main roadside stormwater drain near 4th Block Market is clogged with silt and plastic debris, causing stagnant water.',
      '4th Block Market', 53, 'Closed', 3,
    ],
    [
      'Sewage manhole overflowing on 9th Cross',
      'Underground sewer manhole on 9th Cross is overflowing dirty sewage water onto the residential street.',
      '9th Cross Residential', 47, 'Closed', 2,
    ],
    [
      'Waterlogging after brief shower due to blocked drain',
      'Even 15 minutes of rain flooded 4th Block Market road because stormwater drain inlets are completely choked.',
      '4th Block Market', 42, 'Closed', 3,
    ],
    [
      'Gutter overflow returning after manual cleaning',
      'Drain blockage returned on 9th Cross within ten days of manual rod clearing. Foul sewage sludge is pooling near homes.',
      '9th Cross Residential', 36, 'Resolved', 2,
    ],
    [
      'Choked culvert causing stagnant water near school',
      'Blocked drainage culvert near South End Circle is causing stagnant dirty water to accumulate outside the school gate.',
      'South End Circle', 31, 'Closed', 3,
    ],
    [
      'Sewer line backflow into ground floor courtyards',
      'Blocked main sewer line on 9th Cross caused sewage backflow into two ground-floor compounds this morning.',
      '9th Cross Residential', 26, 'Closed', 2,
    ],
    [
      'Clogged stormwater chamber overflowing again',
      'The drainage chamber at 4th Block Market is blocked with silt again despite being marked resolved last month.',
      '4th Block Market', 21, 'Resolved', 2,
    ],
    [
      'Foul sewage water stagnating at South End Circle',
      'Overflowing sewer manhole at South End Circle has left stagnant black water across the pedestrian crossing.',
      'South End Circle', 17, 'Closed', 2,
    ],
    [
      'Drainage completely blocked near vegetable stalls',
      'Stormwater drain along 4th Block Market is filled with silt and organic waste, causing persistent waterlogging.',
      '4th Block Market', 13, 'In Progress', undefined,
    ],
    [
      'Manhole lid displaced and sewage spilling out',
      'Blocked sewer chamber on 9th Cross is overflowing continuously; manhole cover is loose and hazardous.',
      '9th Cross Residential', 10, 'In Progress', undefined,
    ],
    [
      'Recurring waterlogging at 4th Block junction',
      'Roadside drain choked once more at 4th Block Market; knee-deep waterlogging occurred after evening rain.',
      '4th Block Market', 7, 'Open', undefined,
    ],
    [
      'Sewage overflow emitting unbearable stench',
      'Recurring drainage and sewage blockage on 9th Cross Residential lane. Residents worried about waterborne illness.',
      '9th Cross Residential', 5, 'Open', undefined,
    ],
    [
      'Blocked nallah inlet flooding South End lane',
      'Stormwater nallah grill at South End Circle is completely choked with debris, causing water backup onto the road.',
      'South End Circle', 4, 'Open', undefined,
    ],
    [
      'Repeated sewer choke on 9th Cross',
      'Fourth incident of sewer line blockage and manhole overflow on 9th Cross in six weeks. Needs full jetting desilting.',
      '9th Cross Residential', 2, 'Open', undefined,
    ],
    [
      'Stagnant drain water accumulating at 4th Block',
      'Blocked roadside gutter at 4th Block Market continues to overflow stagnant effluent onto the footpath.',
      '4th Block Market', 1, 'Open', undefined,
    ],
  ];

  w15DrainPhrases.forEach(([title, desc, loc, daysAgo, status, resAfter], idx) => {
    items.push({
      title,
      description: desc,
      category: 'Drainage and Sewage',
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      ward: 'Ward 15 (Jayanagar South)',
      locality: loc,
      daysAgo,
      status,
      resolvedDaysAfter: resAfter,
      submittedBy: idx % 2 === 0 ? 'Anonymous Citizen' : `Resident W15-${idx + 1}`,
      isAnonymous: idx % 2 === 0 ? 1 : 0,
    });
  });

  // =========================================================================
  // SCENARIO 6: Ward 22 (Baner Link) — Frequent Voltage Fluctuation & Tripping
  // 11 complaints — Active cluster
  // =========================================================================
  const w22PowerPhrases: Array<[string, string, string, number, ComplaintStatus, number | undefined]> = [
    [
      'Frequent evening power cuts on Baner Link Road',
      'Electricity feeder keeps tripping 3 to 4 times every evening between 7 PM and 10 PM along Baner Link Road.',
      'Baner Link Road', 44, 'Closed', 2,
    ],
    [
      'Severe voltage fluctuation damaging appliances',
      'Wild voltage swings in Balewadi Phata area caused household inverter and refrigerator stabilizers to trip repeatedly.',
      'Balewadi Phata', 38, 'Closed', 2,
    ],
    [
      'Distribution transformer sparking during peak load',
      'Sparks seen coming from the pole-mounted electricity transformer near Baner Link Road during evening peak demand.',
      'Baner Link Road', 31, 'Resolved', 1,
    ],
    [
      'Power outage returned every evening this week',
      'After temporary fuse replacement, evening power cuts and feeder tripping resumed on Baner Link Road.',
      'Baner Link Road', 25, 'Closed', 2,
    ],
    [
      'Low voltage phase failure in Balewadi apartments',
      'One electrical phase dropped to 150V causing fans and lifts to malfunction across Balewadi Phata.',
      'Balewadi Phata', 19, 'Resolved', 2,
    ],
    [
      'Unscheduled two-hour blackout again',
      'Feeder tripped again at 8 PM leaving Baner Link Road without electricity for over two hours.',
      'Baner Link Road', 14, 'Closed', 1,
    ],
    [
      'Transformer humming loudly and tripping breaker',
      'Electricity transformer at Balewadi Phata is overheating and tripping the neighborhood feeder daily.',
      'Balewadi Phata', 10, 'In Progress', undefined,
    ],
    [
      'Repeated voltage spikes on Baner Link',
      'High voltage fluctuation followed by sudden power cut occurred twice last night on Baner Link Road.',
      'Baner Link Road', 7, 'Open', undefined,
    ],
    [
      'Power cut during work-from-home hours',
      'Electricity feeder outage hit Baner Link Road again for 90 minutes without prior notice.',
      'Baner Link Road', 4, 'Open', undefined,
    ],
    [
      'Sparking jumper wire on feeder pole',
      'Loose jumper cable near Balewadi Phata transformer is sparking and causing intermittent power blackouts.',
      'Balewadi Phata', 2, 'Open', undefined,
    ],
    [
      'Evening feeder tripping still unresolved',
      'Daily power tripping and voltage drops continue across Baner Link Road despite earlier complaint closures.',
      'Baner Link Road', 1, 'Open', undefined,
    ],
  ];

  w22PowerPhrases.forEach(([title, desc, loc, daysAgo, status, resAfter], idx) => {
    items.push({
      title,
      description: desc,
      category: 'Electricity',
      state: 'Maharashtra',
      district: 'Pune',
      ward: 'Ward 22 (Baner Link)',
      locality: loc,
      daysAgo,
      status,
      resolvedDaysAfter: resAfter,
      submittedBy: idx % 2 === 0 ? 'Anonymous Citizen' : `Resident W22-${idx + 1}`,
      isAnonymous: idx % 2 === 0 ? 1 : 0,
    });
  });

  // =========================================================================
  // STANDALONE / UNRELATED / SAME-WARD DIFFERENT-ISSUE COMPLAINTS (25 records)
  // Critical for testing false-positive prevention and broad category coverage!
  // =========================================================================
  const standaloneSpecs: Array<[string, string, ComplaintCategory, string, string, string, string, number, ComplaintStatus, number | undefined]> = [
    // Same ward as Ward 12 garbage, but completely different issues!
    [
      'City bus shelter roof leaking at Shivajinagar',
      'Commuter bus shelter roof sheet is rusted and broken near Bus Depot Cross; passengers get drenched waiting for route 42.',
      'Public Transport', 'Maharashtra', 'Pune', 'Ward 12 (Shivajinagar East)', 'Bus Depot Cross', 23, 'Open', undefined,
    ],
    [
      'Mosquito fogging needed near Shivajinagar clinic',
      'Rising mosquito breeding and two suspected dengue cases reported near Gandhi Chowk primary health clinic.',
      'Public Health', 'Maharashtra', 'Pune', 'Ward 12 (Shivajinagar East)', 'Gandhi Chowk', 12, 'In Progress', undefined,
    ],
    [
      'Broken streetlight pole near Sector 3 temple',
      'One individual street light pole near Sector 3 temple was hit by a delivery van and tilted.',
      'Street Lighting', 'Maharashtra', 'Pune', 'Ward 12 (Shivajinagar East)', 'Sector 3 Market Lane', 6, 'Open', undefined,
    ],
    // Same ward as Ward 4 water, different issues!
    [
      'Bus frequency reduced on Kothrud-Station route',
      'Morning commuter buses on Route 103 from Paud Road Junction are arriving every 40 minutes instead of 15 minutes causing overcrowding.',
      'Public Transport', 'Maharashtra', 'Pune', 'Ward 4 (Kothrud West)', 'Paud Road Junction', 19, 'Under Review', undefined,
    ],
    [
      'Stray dog vaccination drive requested in Dahanukar',
      'Residents request municipal public health anti-rabies vaccination and sterilization camp in Dahanukar Lane 2.',
      'Public Health', 'Maharashtra', 'Pune', 'Ward 4 (Kothrud West)', 'Dahanukar Lane 2', 15, 'Resolved', 4,
    ],
    [
      'Faded zebra crossing paint near school',
      'Pedestrian zebra crossing paint near Ideal Colony Gate school has faded completely and needs repainting.',
      'Road Maintenance', 'Maharashtra', 'Pune', 'Ward 4 (Kothrud West)', 'Ideal Colony Gate', 9, 'Open', undefined,
    ],
    // Same ward as Ward 7 streetlights, different issues!
    [
      'Park bench damaged in Indiranagar garden',
      'Two concrete benches inside the neighborhood municipal park near Indiranagar Park Stretch have cracked armrests.',
      'Other', 'Karnataka', 'Bengaluru Urban', 'Ward 7 (Indiranagar North)', 'Indiranagar Park Stretch', 27, 'Closed', 5,
    ],
    [
      'Metro feeder bus skipping evening stop',
      'Feeder bus MF-14 frequently skips the Metro Feeder Lane stop after 8 PM leaving office commuters stranded.',
      'Public Transport', 'Karnataka', 'Bengaluru Urban', 'Ward 7 (Indiranagar North)', 'Metro Feeder Lane', 13, 'Open', undefined,
    ],
    [
      'Water tanker timing confusion in 12th Main',
      'One-time municipal water tanker scheduled for maintenance shutoff arrived three hours late at 12th Main Link Road.',
      'Water Supply', 'Karnataka', 'Bengaluru Urban', 'Ward 7 (Indiranagar North)', '12th Main Link Road', 8, 'Resolved', 1,
    ],
    // Ward 28 (Malviya Nagar, Jaipur) — Mixed isolated issues (each category < 3 so no false clusters)
    [
      'Single pothole outside Malviya Nagar post office',
      'One localized pothole developed next to the post office entrance on Gaurav Tower Road after cable laying.',
      'Road Maintenance', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Gaurav Tower Road', 29, 'Resolved', 4,
    ],
    [
      'Low water pressure on Sunday morning',
      'Water supply pressure was briefly low on Sunday morning in Sector 6 Malviya Nagar during overhead tank cleaning.',
      'Water Supply', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Sector 6 Block B', 24, 'Closed', 2,
    ],
    [
      'Mosquito breeding near park fountain',
      'Unused decorative fountain in Malviya Nagar Central Park has stagnant rainwater breeding mosquitoes; fogging requested.',
      'Public Health', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Central Park Lane', 18, 'Resolved', 3,
    ],
    [
      'Bus route timetable board missing at stand',
      'City bus stand near Gaurav Tower Road lacks a printed route timetable board for senior citizens.',
      'Public Transport', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Gaurav Tower Road', 16, 'Under Review', undefined,
    ],
    [
      'Overgrown tree branches touching footpath signage',
      'Low hanging neem tree branches on Sector 6 Block B footpath are obstructing pedestrian signboards.',
      'Other', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Sector 6 Block B', 14, 'Open', undefined,
    ],
    [
      'One flickering lamp post in Central Park Lane',
      'A single street lamp outside house 42 on Central Park Lane flickers intermittently at night.',
      'Street Lighting', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Central Park Lane', 11, 'Open', undefined,
    ],
    [
      'Localized drain grate rusted near bakery',
      'Metal stormwater grate outside Sector 6 bakery is rusted and needs replacement before rains.',
      'Drainage and Sewage', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Sector 6 Block B', 7, 'Open', undefined,
    ],
    [
      'Garbage bin lid broken at Central Park gate',
      'The hinged lid on the dry-waste recycling bin at Central Park Lane entrance is detached.',
      'Waste Management', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Central Park Lane', 5, 'Open', undefined,
    ],
    [
      'Brief voltage dip during substation switchover',
      'Ten-minute power fluctuation reported in Gaurav Tower Road commercial lane during afternoon load shift.',
      'Electricity', 'Rajasthan', 'Jaipur', 'Ward 28 (Malviya Nagar)', 'Gaurav Tower Road', 3, 'Closed', 1,
    ],
    // Additional cross-ward diversity across Ward 15, 19, 22
    [
      'Primary health center vaccine storage notice unclear',
      'Citizens visiting Jayanagar South urban health clinic need clear display of weekly immunization hours.',
      'Public Health', 'Karnataka', 'Bengaluru Urban', 'Ward 15 (Jayanagar South)', '4th Block Market', 20, 'Resolved', 3,
    ],
    [
      'Request for pedestrian signal timer at South End',
      'Pedestrian crossing at South End Circle needs a countdown timer for elderly shoppers.',
      'Other', 'Karnataka', 'Bengaluru Urban', 'Ward 15 (Jayanagar South)', 'South End Circle', 10, 'Under Review', undefined,
    ],
    [
      'Industrial zone bus stop lacks seating bench',
      'Workers waiting at Industrial Gate 2 bus stop have no shaded seating bench during afternoon shifts.',
      'Public Transport', 'Maharashtra', 'Pune', 'Ward 19 (Hadapsar Industrial)', 'Industrial Gate 2', 17, 'Open', undefined,
    ],
    [
      'Fogging drive needed near Hadapsar scrap yard',
      'High mosquito menace reported by families near Gadital Chowk after light showers; vector control team requested.',
      'Public Health', 'Maharashtra', 'Pune', 'Ward 19 (Hadapsar Industrial)', 'Gadital Chowk', 6, 'Open', undefined,
    ],
    [
      'Illegal flex banner blocking junction visibility',
      'Large unauthorized banner tied to railings at Baner Link Road junction blocks driver sightlines.',
      'Other', 'Maharashtra', 'Pune', 'Ward 22 (Baner Link)', 'Baner Link Road', 12, 'Resolved', 2,
    ],
    [
      'Public library reading room AC malfunction',
      'Municipal community reading hall near Balewadi Phata has non-functioning ventilation fan.',
      'Other', 'Maharashtra', 'Pune', 'Ward 22 (Baner Link)', 'Balewadi Phata', 8, 'Under Review', undefined,
    ],
    [
      'School zone speed limit signboard knocked down',
      'Metal speed limit signboard near Baner Link school gate fell down and needs re-bolting.',
      'Road Maintenance', 'Maharashtra', 'Pune', 'Ward 22 (Baner Link)', 'Baner Link Road', 4, 'Open', undefined,
    ],
  ];

  standaloneSpecs.forEach(
    ([title, desc, cat, state, dist, ward, loc, daysAgo, status, resAfter], idx) => {
      items.push({
        title,
        description: desc,
        category: cat,
        state,
        district: dist,
        ward,
        locality: loc,
        daysAgo,
        status,
        resolvedDaysAfter: resAfter,
        submittedBy: idx % 2 === 0 ? 'Anonymous Citizen' : `Citizen S-${idx + 1}`,
        isAnonymous: idx % 2 === 0 ? 1 : 0,
      });
    }
  );

  // Sort chronologically oldest -> newest so repeat detection builds real historical chains
  return items.sort((a, b) => b.daysAgo - a.daysAgo);
}

export function seedDatabaseIfEmpty(db: Database.Database, forceReset: boolean = false): {
  seeded: boolean;
  complaintsCount: number;
  clustersCount: number;
} {
  const existingCount = (
    db.prepare(`SELECT COUNT(*) as cnt FROM complaints`).get() as { cnt: number }
  ).cnt;

  if (existingCount > 0 && !forceReset) {
    const clusterCount = (
      db.prepare(`SELECT COUNT(*) as cnt FROM issue_clusters`).get() as { cnt: number }
    ).cnt;
    return { seeded: false, complaintsCount: existingCount, clustersCount: clusterCount };
  }

  if (forceReset) {
    db.exec(`
      DELETE FROM complaint_feedback;
      DELETE FROM action_updates;
      DELETE FROM preventive_actions;
      DELETE FROM root_cause_hypotheses;
      DELETE FROM cluster_complaints;
      DELETE FROM issue_clusters;
      DELETE FROM complaint_status_history;
      DELETE FROM complaints;
    `);
  }

  // Ensure departments exist
  const insertDept = db.prepare(`
    INSERT OR IGNORE INTO departments (name, code, head_officer, contact_email, sla_days)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const d of DEPARTMENTS_SEED) {
    insertDept.run(d.name, d.code, d.head_officer, d.contact_email, d.sla_days);
  }

  const deptMap = new Map<string, number>();
  const deptRows = db.prepare(`SELECT id, name FROM departments`).all() as Array<{
    id: number;
    name: string;
  }>;
  for (const r of deptRows) {
    deptMap.set(r.name, r.id);
  }

  const specs = buildSyntheticDataset();
  const insertedHistory: RepeatDetectionInput[] = [];

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (
      id, title, description, category, department_id, state, district, ward, locality,
      status, priority, submitted_by, is_anonymous, is_synthetic, submitted_at, resolved_at,
      ai_category, ai_department, ai_priority, ai_keywords_json, ai_extracted_location,
      embedding_json, repeat_classification, repeat_explanation, related_complaint_ids_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertStatusHistory = db.prepare(`
    INSERT INTO complaint_status_history (complaint_id, previous_status, new_status, updated_by, remarks, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertFeedback = db.prepare(`
    INSERT INTO complaint_feedback (complaint_id, rating, issue_resolved_confirm, comment, submitted_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const year = new Date().getFullYear();

  const seedTx = db.transaction(() => {
    specs.forEach((spec, idx) => {
      const id = `GRIP-${year}-${String(idx + 1001).padStart(5, '0')}`;
      const submittedAt = isoDaysAgo(spec.daysAgo, 8 + (idx % 10));
      const resolvedAt =
        spec.resolvedDaysAfter !== undefined
          ? isoDaysAgo(Math.max(0, spec.daysAgo - spec.resolvedDaysAfter), 16)
          : null;

      const aiClass = classifyComplaint(spec.title, spec.description, spec.category);
      const deptName = CATEGORY_TO_DEPARTMENT[spec.category];
      const deptId = deptMap.get(deptName) ?? deptRows[0].id;
      const embedding = generateEmbedding(`${spec.title}. ${spec.description}`);

      const candidate: RepeatDetectionInput = {
        id,
        title: spec.title,
        description: spec.description,
        category: spec.category,
        ward: spec.ward,
        locality: spec.locality,
        status: spec.status,
        submitted_at: submittedAt,
        resolved_at: resolvedAt,
        embedding,
        submitted_by: spec.submittedBy,
        is_anonymous: spec.isAnonymous,
      };

      const repeatResult = detectRepeatIncident(candidate, insertedHistory, 0.45);
      insertedHistory.push(candidate);

      insertComplaint.run(
        id,
        spec.title,
        spec.description,
        spec.category,
        deptId,
        spec.state,
        spec.district,
        spec.ward,
        spec.locality,
        spec.status,
        aiClass.priority as PriorityLevel,
        spec.submittedBy,
        spec.isAnonymous,
        submittedAt,
        resolvedAt,
        aiClass.category,
        aiClass.department,
        aiClass.priority,
        JSON.stringify(aiClass.keywords),
        aiClass.extracted_location,
        JSON.stringify(embedding),
        repeatResult.classification,
        repeatResult.explanation,
        JSON.stringify(repeatResult.related_complaint_ids),
        submittedAt,
        resolvedAt || submittedAt
      );

      insertStatusHistory.run(
        id,
        null,
        'Open',
        spec.submittedBy,
        'Grievance registered on Citizen Portal (Synthetic Demo Record).',
        submittedAt
      );

      if (spec.status === 'Under Review' || spec.status === 'In Progress') {
        insertStatusHistory.run(
          id,
          'Open',
          spec.status,
          'Ward Nodal Officer (Demo)',
          `Assigned to ${deptName} for field inspection.`,
          isoDaysAgo(Math.max(0, spec.daysAgo - 1), 14)
        );
      } else if (spec.status === 'Resolved' || spec.status === 'Closed') {
        insertStatusHistory.run(
          id,
          'Open',
          'In Progress',
          'Ward Nodal Officer (Demo)',
          `Field crew dispatched by ${deptName}.`,
          isoDaysAgo(Math.max(0, spec.daysAgo - 1), 11)
        );
        insertStatusHistory.run(
          id,
          'In Progress',
          spec.status,
          'Department Engineer (Demo)',
          'Field repair/clearance completed and ticket marked closed.',
          resolvedAt || submittedAt
        );
      }

      if (spec.feedback) {
        insertFeedback.run(
          id,
          spec.feedback.rating,
          spec.feedback.resolvedConfirm,
          spec.feedback.comment,
          resolvedAt || submittedAt
        );
      }
    });
  });

  seedTx();

  // Build semantic clusters and AI root-cause hypotheses
  const { clusterCount } = rebuildIssueClusters(db, 0.45);

  // Seed realistic officer verifications & preventive actions on top clusters
  seedInitialInterventions(db, deptMap);

  return {
    seeded: true,
    complaintsCount: specs.length,
    clustersCount: clusterCount,
  };
}

function seedInitialInterventions(
  db: Database.Database,
  deptMap: Map<string, number>
): void {
  const clusters = db
    .prepare(`SELECT id, category, dominant_ward, department_id FROM issue_clusters`)
    .all() as Array<{
    id: string;
    category: ComplaintCategory;
    dominant_ward: string;
    department_id: number;
  }>;

  const insertAction = db.prepare(`
    INSERT INTO preventive_actions (
      cluster_id, hypothesis_id, title, description, supporting_evidence,
      department_id, assigned_officer, priority, status, expected_outcome,
      intervention_details, deadline, approved_by, approved_at, completed_at,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertUpdate = db.prepare(`
    INSERT INTO action_updates (action_id, previous_status, new_status, updated_by, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const updateHyp = db.prepare(`
    UPDATE root_cause_hypotheses
    SET verification_status = ?, verified_by = ?, verified_at = ?, officer_notes = ?,
        verification_history_json = ?, updated_at = datetime('now')
    WHERE cluster_id = ?
  `);

  for (const clu of clusters) {
    const hyp = db
      .prepare(`SELECT id, hypothesis_text FROM root_cause_hypotheses WHERE cluster_id = ?`)
      .get(clu.id) as { id: number; hypothesis_text: string } | undefined;
    if (!hyp) continue;

    // 1. Ward 12 Waste Management -> Officer Confirmed + COMPLETED preventive action 18 days ago!
    if (clu.dominant_ward.includes('Ward 12') && clu.category === 'Waste Management') {
      const verifiedAt = isoDaysAgo(21, 11);
      const completedAt = isoDaysAgo(18, 17);
      updateHyp.run(
        'confirmed',
        'Dr. Meera Deshmukh (Sanitation Head)',
        verifiedAt,
        'GPS audit confirmed Ward 12 Route-B vehicle skipped inner Cross 4 & Sector 3 lanes on 3 days/week due to truck breakdown.',
        JSON.stringify([
          {
            timestamp: verifiedAt,
            officer_name: 'Dr. Meera Deshmukh',
            officer_role: 'Department Engineer',
            action: 'confirmed',
            notes: 'Verified via vehicle GPS logs and ward supervisor attendance registers.',
          },
        ]),
        clu.id
      );

      const res = insertAction.run(
        clu.id,
        hyp.id,
        'Dedicated Backup Compactor & Fixed 7 AM Route Enforcement — Ward 12',
        'Reassigned Route-B sanitation vehicle with GPS geofence checkpoints covering Sector 3 Market Lane, Cross 4 Residency, and Bus Depot Cross; added secondary evening market clearance.',
        '18 recurring waste collection complaints across 5 weeks in Ward 12, including 7 post-closure recurrences.',
        deptMap.get(CATEGORY_TO_DEPARTMENT['Waste Management']) ?? clu.department_id,
        'Dr. Meera Deshmukh',
        'Critical',
        'completed',
        'Sustained daily bin clearance and reduction in repeat overflowing-bin complaints.',
        'Deployed backup mini-tipper for narrow lanes and enabled morning supervisor photo sign-off at Gandhi Chowk & Cross 4.',
        isoDaysAgo(16, 18),
        'Municipal Commissioner (Demo)',
        verifiedAt,
        completedAt,
        isoDaysAgo(21, 12),
        completedAt
      );
      const actionId = Number(res.lastInsertRowid);
      insertUpdate.run(actionId, null, 'approved', 'Municipal Commissioner (Demo)', 'Approved route reallocation and backup vehicle deployment.', verifiedAt);
      insertUpdate.run(actionId, 'approved', 'in_progress', 'Dr. Meera Deshmukh', 'GPS checkpoints configured and crew rosters updated.', isoDaysAgo(20, 10));
      insertUpdate.run(actionId, 'in_progress', 'completed', 'Dr. Meera Deshmukh', 'New schedule active across all 4 Ward 12 localities. Monitoring recurrence.', completedAt);
    }

    // 2. Ward 7 Street Lighting -> Officer Confirmed + COMPLETED preventive action 14 days ago!
    if (clu.dominant_ward.includes('Ward 7') && clu.category === 'Street Lighting') {
      const verifiedAt = isoDaysAgo(16, 10);
      const completedAt = isoDaysAgo(14, 16);
      updateHyp.run(
        'confirmed',
        'Er. Vikram Joshi (Street Lighting)',
        verifiedAt,
        'Field electricians found corroded waterproof gaskets in Feeder Box #7B causing timer relay trips during evening moisture.',
        JSON.stringify([
          {
            timestamp: verifiedAt,
            officer_name: 'Er. Vikram Joshi',
            officer_role: 'Department Engineer',
            action: 'confirmed',
            notes: 'Confirmed relay moisture ingress at 12th Main Feeder Box #7B.',
          },
        ]),
        clu.id
      );

      const res = insertAction.run(
        clu.id,
        hyp.id,
        'Feeder Box #7B Relay Replacement & Waterproofing — Ward 7',
        'Replace corroded twilight switch relay, install IP65 weatherproof feeder enclosure, and audit all 24 LED poles on 12th Main & Indiranagar Park Stretch.',
        '16 differently worded streetlight outage complaints across Ward 7 over 6 weeks with repeated post-repair tripping.',
        deptMap.get(CATEGORY_TO_DEPARTMENT['Street Lighting']) ?? clu.department_id,
        'Er. Vikram Joshi',
        'High',
        'completed',
        'Elimination of feeder-level blackouts during evening hours and drizzle.',
        'Replaced contactor relay, sealed junction boxes with IP65 enclosures, and tested load continuity across all 24 poles.',
        isoDaysAgo(12, 18),
        'Municipal Commissioner (Demo)',
        verifiedAt,
        completedAt,
        isoDaysAgo(16, 11),
        completedAt
      );
      const actionId = Number(res.lastInsertRowid);
      insertUpdate.run(actionId, null, 'approved', 'Municipal Commissioner (Demo)', 'Approved immediate feeder overhaul.', verifiedAt);
      insertUpdate.run(actionId, 'approved', 'completed', 'Er. Vikram Joshi', 'IP65 feeder box installed and all 24 luminaires verified working.', completedAt);
    }

    // 3. Ward 4 Water Supply -> Officer Confirmed + IN PROGRESS preventive action
    if (clu.dominant_ward.includes('Ward 4') && clu.category === 'Water Supply') {
      const verifiedAt = isoDaysAgo(6, 10);
      updateHyp.run(
        'confirmed',
        'Er. Rajesh Kulkarni (Water Supply)',
        verifiedAt,
        'Excavation confirmed 18-year-old cast-iron pipe collar near Paud Road Junction suffers repeated blowouts under 6 AM pumping surge.',
        JSON.stringify([
          {
            timestamp: verifiedAt,
            officer_name: 'Er. Rajesh Kulkarni',
            officer_role: 'Department Engineer',
            action: 'confirmed',
            notes: 'Confirmed aging pipe collar fatigue at Paud Road Junction during morning supply surge.',
          },
        ]),
        clu.id
      );

      const res = insertAction.run(
        clu.id,
        hyp.id,
        '120m Ductile Iron Pipeline Section Replacement — Ward 4',
        'Replace corroded 150mm cast-iron stretch between Paud Road Junction and Dahanukar Lane 2 with ductile iron pipe and pressure-reducing valve.',
        '18 recurring water pipeline leak and low-pressure complaints in Ward 4 with repeated clamp failures.',
        deptMap.get(CATEGORY_TO_DEPARTMENT['Water Supply']) ?? clu.department_id,
        'Er. Rajesh Kulkarni',
        'Critical',
        'in_progress',
        'Permanent halt to recurring joint bursts and restoration of clean tap water pressure.',
        'Pipe materials procured; trenching along Paud Road Junction scheduled for completion this week.',
        isoDaysAgo(-10, 18),
        'Municipal Commissioner (Demo)',
        verifiedAt,
        null,
        isoDaysAgo(6, 11),
        isoDaysAgo(2, 15)
      );
      const actionId = Number(res.lastInsertRowid);
      insertUpdate.run(actionId, null, 'approved', 'Municipal Commissioner (Demo)', 'Sanctioned permanent pipe replacement work order.', verifiedAt);
      insertUpdate.run(actionId, 'approved', 'in_progress', 'Er. Rajesh Kulkarni', 'Pipe inventory delivered to Ward 4 depot; excavation underway.', isoDaysAgo(2, 15));
    }

    // 4. Ward 15 Drainage -> PROPOSED action pending officer approval
    if (clu.dominant_ward.includes('Ward 15') && clu.category === 'Drainage and Sewage') {
      const res = insertAction.run(
        clu.id,
        hyp.id,
        'Mechanical Jetting Desilting & Mesh Grates — Ward 15',
        'Perform high-pressure mechanical jetting across 4th Block Market and 9th Cross sewer chambers and install removable silt-trap mesh screens.',
        '15 recurring drainage blockage and manhole overflow complaints in Ward 15 across 7 weeks.',
        deptMap.get(CATEGORY_TO_DEPARTMENT['Drainage and Sewage']) ?? clu.department_id,
        'Er. Sunita Patil',
        'High',
        'proposed',
        'Prevent rapid re-clogging of stormwater inlets and reduce manhole backflow incidents.',
        null,
        isoDaysAgo(-14, 18),
        null,
        null,
        null,
        isoDaysAgo(3, 10),
        isoDaysAgo(3, 10)
      );
      const actionId = Number(res.lastInsertRowid);
      insertUpdate.run(actionId, null, 'proposed', 'GRIP AI Recommendation Engine', 'Draft preventive action generated from cluster evidence; awaiting officer approval.', isoDaysAgo(3, 10));
    }
  }
}
