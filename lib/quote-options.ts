// The choices shown in the Get a Quote drawer. The server checks answers against these lists.

export const KNOWN_SERVICES = [
  'Oil change',
  'Brakes',
  'Tires',
  'Battery',
  'AC / heat',
  'Alignment',
  'Tune-up / spark plugs',
  'Transmission service',
  'Inspection',
  'Other repair',
] as const;

export const SYMPTOMS = [
  'Warning light',
  'Strange noise',
  'Leak',
  'Vibration',
  'Smell',
  "Won't start",
  'Overheating',
  'Pulls to one side',
] as const;

export const WHEN_IT_HAPPENS = [
  'Braking',
  'Turning',
  'Highway speed',
  'Cold start',
  'All the time',
] as const;

export const DRIVABLE = ['Yes', 'No / needs tow', 'Not sure'] as const;
export const CONTACT_PREF = ['Text', 'Call', 'Email'] as const;
export const TIMELINE = ['As soon as possible', 'This week', 'Flexible'] as const;

/** The start tiles. `kind` decides which questions come next. */
export type StartTile = { label: string; kind: 'known' | 'problem'; preset?: string };

export const START_TILES: StartTile[] = [
  { label: 'Oil change', kind: 'known', preset: 'Oil change' },
  { label: 'Brakes', kind: 'known', preset: 'Brakes' },
  { label: 'Tires', kind: 'known', preset: 'Tires' },
  { label: 'Battery', kind: 'known', preset: 'Battery' },
  { label: 'AC / heat', kind: 'known', preset: 'AC / heat' },
  { label: 'Other repair', kind: 'known', preset: 'Other repair' },
  { label: 'Warning light', kind: 'problem', preset: 'Warning light' },
  { label: 'Strange noise', kind: 'problem', preset: 'Strange noise' },
  { label: 'Leak / smell', kind: 'problem', preset: 'Leak' },
  { label: 'Not sure', kind: 'problem' },
];

export const MAX_PHOTOS = 3;
