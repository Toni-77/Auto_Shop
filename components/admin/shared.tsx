'use client';

// Shared pieces for the admin screens: navigation context, formatting, text-message links.

import { createContext, useContext, type ReactNode } from 'react';
import type { Appointment, QuoteStatus, Result, Vehicle } from '@/lib/admin-types';
import { STATUS_LABELS, carName } from '@/lib/admin-types';
import { SHOP } from '@/lib/shop-info';

export type Tab = 'overview' | 'quotes' | 'calendar' | 'customers' | 'reviews';

/** What the appointment form should start with (from a quote, a customer, or blank). */
export type AppointmentDraft = {
  id?: string;
  quoteId?: string | null;
  customerId?: string | null;
  name?: string;
  phone?: string;
  vehicle?: Vehicle;
  service?: string;
  notes?: string;
  start?: string; // ISO
  end?: string; // ISO
  durationMin?: number;
};

export type AdminCtx = {
  email: string;
  /** Runs a server action with a fresh sign-in token; signs out if the session expired. */
  call: <T>(fn: (token: string) => Promise<Result<T>>) => Promise<Result<T>>;
  go: (tab: Tab) => void;
  openQuote: (id: string) => void;
  openCustomer: (id: string) => void;
  schedule: (draft: AppointmentDraft) => void;
  toast: (text: string, tone?: 'ok' | 'error') => void;
  refreshBadge: () => void;
};

export const AdminContext = createContext<AdminCtx | null>(null);
export const useAdmin = () => {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('Admin context missing');
  return ctx;
};

// ---------- dates (always in the browser's time zone, which is the shop's) ----------

export const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDayKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Monday of the week that contains `d`. */
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
export const fmtDay = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
export const fmtDayLong = (d: Date | string) =>
  new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
export const fmtDateTime = (iso: string) => `${fmtDay(iso)}, ${fmtTime(iso)}`;
export const fmtMoney = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 ? 2 : 0 });

export function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs > 1 ? 's' : ''} ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`;
  return fmtDay(iso);
}

export const endOf = (a: Appointment) => new Date(new Date(a.start).getTime() + a.durationMin * 60000).toISOString();

export function durationLabel(min: number) {
  if (min >= 1440 && min % 1440 === 0) return `${min / 1440} day${min > 1440 ? 's' : ''}`;
  if (min >= 480 && min % 480 === 0 && min < 1440) return 'All day';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}

/** The shop's opening hours for a given date (0 = Sunday), as [openHour, closeHour] or null. */
export function hoursFor(d: Date): [number, number] | null {
  const day = d.getDay();
  if (day === 0) return null;
  if (day === 6) return [9, 15];
  return [9, 18];
}

// ---------- contact links ----------

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'there';

/** Opens the phone's messages app with the text filled in (works on iPhone and Android). */
export const smsHref = (phone: string, body: string) => `sms:+1${phone}?&body=${encodeURIComponent(body)}`;
export const telHref = (phone: string) => `tel:+1${phone}`;

export function quoteText(q: { name: string; vehicle: Vehicle; what: string; price: number | null; priceNote?: string }) {
  const car = carName(q.vehicle);
  const base = `Hi ${firstName(q.name)}, this is ${SHOP.name} about your ${car}${q.what ? ` (${q.what.toLowerCase()})` : ''}.`;
  if (q.price != null) {
    return `${base} Our quote is ${fmtMoney(q.price)}${q.priceNote ? ` — ${q.priceNote}` : ''}. Want to set up a time to bring it in?`;
  }
  return `${base} `;
}

export function confirmText(a: { name: string; start: string; vehicle: Vehicle; service: string }) {
  return (
    `Hi ${firstName(a.name)}, you're confirmed at ${SHOP.name} on ${fmtDayLong(a.start)} at ${fmtTime(a.start)}` +
    ` for your ${carName(a.vehicle)}${a.service ? ` (${a.service.toLowerCase()})` : ''}.` +
    ` Address: ${SHOP.street}, ${SHOP.city}. Questions? Reply here or call ${SHOP.phoneDisplay}.`
  );
}

// ---------- small UI pieces ----------

export function StatusBadge({ status }: { status: QuoteStatus }) {
  return <span className={`a-badge a-st-${status}`}>{STATUS_LABELS[status]}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="a-empty">{children}</p>;
}

export function Loading() {
  return <p className="a-empty" aria-busy="true">Loading…</p>;
}

export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="a-alert" role="alert">
      <span>{text}</span>
      {onRetry && <button type="button" className="a-btn a-btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export const PhoneIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" /></svg>
);
export const TextIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 4h16v12H8l-4 4z" /></svg>
);
export const CameraIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
);
