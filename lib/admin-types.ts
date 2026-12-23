// Shapes shared by the admin page and its server actions.

export const QUOTE_STATUSES = ['new', 'contacted', 'quoted', 'won', 'completed', 'lost'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export const STATUS_LABELS: Record<QuoteStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  quoted: 'Quoted',
  won: 'Won',
  completed: 'Completed',
  lost: 'Lost',
};

/** The usual next step for each status (shown as the main button). */
export const NEXT_STATUS: Partial<Record<QuoteStatus, QuoteStatus>> = {
  new: 'contacted',
  contacted: 'quoted',
  quoted: 'won',
  won: 'completed',
};

export const LOST_REASONS = ['Price', 'Went elsewhere', 'No reply', 'Not needed', 'Other'] as const;

export type Vehicle = {
  id?: string;
  year: string;
  make: string;
  model: string;
  mileage?: string;
  plate?: string;
  vin?: string;
};

/** Ready-made tags; any other short text works too. */
export const TAG_PRESETS = ['VIP', 'Fleet', 'Slow payer', 'Family', 'Referral'] as const;

export type HistoryEntry = { status: string; at: string; by: string; note?: string };

export type QuoteSummary = {
  id: string;
  createdAt: string; // ISO
  status: QuoteStatus;
  kind: 'known' | 'problem';
  name: string;
  phone: string; // 10 digits
  vehicle: Vehicle;
  what: string; // services or symptoms, joined
  price: number | null;
  photoCount: number;
  appointmentId: string | null;
  customerId: string | null;
};

export type QuoteDetail = QuoteSummary & {
  email: string;
  preferred: string;
  drivable: string;
  timeline: string;
  when: string[];
  description: string;
  textConsent: boolean;
  priceNote: string;
  lostReason: string;
  notes: string;
  photos: string[]; // data: URLs
  photosDeleted: boolean;
  history: HistoryEntry[];
  completedAt: string | null;
};

export type QuoteUpdate = {
  status?: QuoteStatus;
  price?: number | null;
  priceNote?: string;
  lostReason?: string;
  notes?: string;
};

export type AppointmentStatus = 'scheduled' | 'done' | 'cancelled';

export type Appointment = {
  id: string;
  start: string; // ISO
  durationMin: number;
  name: string;
  phone: string;
  vehicle: Vehicle;
  service: string;
  notes: string;
  quoteId: string | null;
  customerId: string | null;
  status: AppointmentStatus;
};

export type AppointmentInput = {
  id?: string;
  start: string; // ISO
  durationMin: number;
  name: string;
  phone: string;
  vehicle: Vehicle;
  service: string;
  notes: string;
  quoteId?: string | null;
  customerId?: string | null;
  /** Save even if the day is blocked. */
  force?: boolean;
};

export type BlockedDay = { date: string; reason: string }; // date = YYYY-MM-DD

export type Overview = {
  newCount: number;
  openCount: number;
  wonThisMonth: number;
  wonThisMonthTotal: number;
  today: Appointment[];
  recentNew: QuoteSummary[];
};

/** A customer card. Requests and appointments link to it by `id`, never by phone. */
export type Customer = {
  id: string;
  name: string;
  phone: string; // main, 10 digits
  phone2: string; // optional second number
  previousPhones: string[]; // old main numbers, kept so search and matching still work
  email: string;
  address: string;
  tags: string[];
  notes: string;
  vehicles: Vehicle[];
  archived: boolean;
};

export type CustomerSummary = Omit<Customer, 'notes'> & {
  quoteCount: number;
  visitCount: number;
  lastActivity: string; // ISO
};

export type CustomerDetail = Customer & {
  quoteCount: number;
  visitCount: number;
  lastActivity: string;
  quotes: QuoteSummary[];
  appointments: Appointment[];
};

export type CustomerInput = {
  id?: string;
  name: string;
  phone: string;
  phone2: string;
  email: string;
  address: string;
  tags: string[];
};

/** Another card already uses this phone number. */
export type PhoneConflict = { customerId: string; name: string; phone: string; quotes: number; visits: number };

/** One Google review shown on the website, copied by hand on the Reviews screen. */
export type SavedReview = {
  id: string;
  author: string;
  rating: number; // 1-5
  posted: string; // YYYY-MM, so "3 months ago" stays correct as time passes
  text: string;
  hidden: boolean;
};

export type ReviewSettings = {
  rating: number; // the shop's overall Google rating
  count: number; // how many Google reviews in total
  reviews: SavedReview[]; // in the order shown on the website
};

export type ReviewSettingsView = ReviewSettings & {
  /** Changes on every save; sent back so two people can't overwrite each other. */
  version: string;
  updatedAt: string | null; // ISO
  updatedBy: string;
};

export const MAX_REVIEWS = 30;

export function monthsSince(posted: string, now = new Date()): number {
  const [y, m] = posted.split('-').map(Number);
  return Math.max(0, now.getFullYear() * 12 + now.getMonth() - (y * 12 + m - 1));
}

/** "3 months ago", worded the way Google does. */
export function postedLabel(posted: string): string {
  const n = monthsSince(posted);
  if (n === 0) return 'this month';
  if (n === 1) return 'a month ago';
  if (n < 12) return `${n} months ago`;
  if (n < 24) return 'a year ago';
  return `${Math.floor(n / 12)} years ago`;
}

export type Result<T = null> =
  | { ok: true; data: T; warning?: string }
  | { ok: false; error: string; signedOut?: boolean; warning?: string; conflict?: PhoneConflict };

export const prettyPhone = (d: string) =>
  d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d;

export const carName = (v: Vehicle) => [v.year, v.make, v.model].filter(Boolean).join(' ');

export const allPhones = (c: Pick<Customer, 'phone' | 'phone2' | 'previousPhones'>) =>
  [...new Set([c.phone, c.phone2, ...c.previousPhones].filter(Boolean))];
