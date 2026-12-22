'use client';

// Week grid (days across, times down) for booking time spans.
//  - Tap a start time, then an end time, to book that span. With a mouse you can also drag.
//  - Drag a booking to move it (to another time or day); drag its bottom edge to resize.
//    On a phone, press and hold a booking for a moment before dragging.
//  - Tap a booking to see it, text the customer, edit, mark done or cancel.
// Phones show the same grid one day at a time.

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import {
  adminBlockDay,
  adminListCalendar,
  adminSaveAppointment,
  adminSetAppointmentStatus,
  adminUnblockDay,
} from '@/actions/admin';
import { carName, prettyPhone, type Appointment, type BlockedDay } from '@/lib/admin-types';
import {
  ErrorNote,
  PhoneIcon,
  TextIcon,
  addDays,
  confirmText,
  dayKey,
  durationLabel,
  fmtDay,
  fmtDayLong,
  fmtTime,
  hoursFor,
  smsHref,
  startOfDay,
  startOfWeek,
  telHref,
  useAdmin,
} from './shared';

// ---------- grid geometry ----------
const GRID_START = 6 * 60; // 6:00 AM, in minutes after midnight
const GRID_END = 21 * 60; // 9:00 PM
const SLOT = 30; // minutes per row
const PX = 1.1; // pixels per minute (a 30-minute row is 33 px)
const SNAP = 15; // drags snap to 15 minutes
const HOLD_MS = 350; // touch: hold this long before a booking can be dragged
const GRID_H = (GRID_END - GRID_START) * PX;

const minOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();
const atMin = (day: Date, min: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, min);
const endOfAppt = (a: Appointment) => new Date(new Date(a.start).getTime() + a.durationMin * 60000);
const clockLabel = (min: number) => {
  const h = Math.floor(min / 60);
  return `${((h + 11) % 12) + 1}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
};

type Seg = {
  appt: Appointment;
  s: number; // minutes after midnight on this day (can be < GRID_START)
  e: number;
  first: boolean; // the appointment starts on this day
  last: boolean; // the appointment ends on this day
  lane: number;
  lanes: number;
};

/** The pieces of each appointment that fall on `day`, laid out side by side when they overlap. */
function segmentsFor(appts: Appointment[], day: Date): Seg[] {
  const d0 = startOfDay(day).getTime();
  const d1 = addDays(day, 1).getTime();
  const segs: Seg[] = [];
  for (const a of appts) {
    const s = new Date(a.start).getTime();
    const e = endOfAppt(a).getTime();
    if (e <= d0 || s >= d1) continue;
    segs.push({
      appt: a,
      s: Math.round((Math.max(s, d0) - d0) / 60000),
      e: Math.round((Math.min(e, d1) - d0) / 60000),
      first: s >= d0,
      last: e <= d1,
      lane: 0,
      lanes: 1,
    });
  }
  segs.sort((x, y) => x.s - y.s || y.e - x.e);
  // Group overlapping bookings into clusters and give each a lane.
  let cluster: Seg[] = [];
  let clusterEnd = -1;
  const laneEnds: number[] = [];
  const close = () => {
    const n = Math.max(1, ...cluster.map((c) => c.lane + 1));
    cluster.forEach((c) => (c.lanes = n));
    cluster = [];
    laneEnds.length = 0;
  };
  for (const seg of segs) {
    if (seg.s >= clusterEnd && cluster.length) close();
    let lane = laneEnds.findIndex((end) => end <= seg.s);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = seg.e;
    seg.lane = lane;
    cluster.push(seg);
    clusterEnd = Math.max(clusterEnd, seg.e);
  }
  if (cluster.length) close();
  return segs;
}

/** The most bookings running at the same moment on this day. */
function peakOf(segs: Seg[]) {
  const live = segs.filter((g) => g.appt.status !== 'cancelled');
  let peak = 0;
  for (const g of live) peak = Math.max(peak, live.filter((h) => h.s <= g.s && h.e > g.s).length);
  return peak;
}

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

type Drag = {
  id: string;
  mode: 'move' | 'resize';
  pointerId: number;
  x0: number;
  y0: number;
  col0: number;
  armed: boolean; // allowed to drag (mouse: right away; touch: after holding)
  active: boolean; // actually moving
  cancelled: boolean;
  timer?: ReturnType<typeof setTimeout>;
  dMin: number;
  dCol: number;
};

export default function CalendarScreen({
  version,
  jumpTo,
  clearJump,
}: {
  version: number;
  jumpTo: string | null;
  clearJump: () => void;
}) {
  const { call, toast, schedule } = useAdmin();
  const isPhone = useIsPhone();
  const [wantWeek, setWantWeek] = useState(true);
  const week = wantWeek && !isPhone;
  const [day, setDay] = useState(() => startOfDay(jumpTo ? new Date(jumpTo) : new Date()));
  const [appts, setAppts] = useState<Appointment[] | null>(null);
  const [blocked, setBlocked] = useState<BlockedDay[]>([]);
  const [error, setError] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [anchor, setAnchor] = useState<{ day: Date; min: number } | null>(null);
  const [sel, setSel] = useState<{ col: number; from: number; to: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [open, setOpen] = useState<Appointment | null>(null);
  const [blockAsk, setBlockAsk] = useState<Date | null>(null);
  const [now, setNow] = useState(() => new Date());
  const scrollRef = useRef<HTMLDivElement>(null);
  const colRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragRef = useRef<Drag | null>(null);
  const selRef = useRef<{ col: number; from: number; to: number; moved: boolean } | null>(null);
  const lastPointer = useRef<string>('');

  useEffect(() => {
    if (jumpTo) {
      setDay(startOfDay(new Date(jumpTo)));
      clearJump();
    }
  }, [jumpTo, clearJump]);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  // Open the grid scrolled to 8:30 AM.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = (8.5 * 60 - GRID_START) * PX;
  }, [week]);

  const weekStart = startOfWeek(day);
  const rangeStart = week ? weekStart : startOfDay(day);
  const rangeEnd = addDays(rangeStart, week ? 7 : 1);

  const load = useCallback(async () => {
    setError('');
    // Look back 14 days so long jobs that started earlier still show.
    const res = await call((t) =>
      adminListCalendar(t, {
        from: addDays(rangeStart, -14).toISOString(),
        to: rangeEnd.toISOString(),
        fromDay: dayKey(rangeStart),
        toDay: dayKey(addDays(rangeEnd, -1)),
      }),
    );
    if (res.ok) {
      setAppts(res.data.appointments);
      setBlocked(res.data.blocked);
    } else setError(res.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call, rangeStart.getTime(), rangeEnd.getTime()]);

  useEffect(() => {
    load();
  }, [load, version]);

  const visible = useMemo(
    () => (appts ?? []).filter((a) => showCancelled || a.status !== 'cancelled'),
    [appts, showCancelled],
  );

  // Mon–Sat, plus Sunday when something is booked on it.
  const days: Date[] = useMemo(() => {
    if (!week) return [startOfDay(day)];
    const list = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    return list.filter((d) => d.getDay() !== 0 || segmentsFor(visible, d).length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, day.getTime(), visible]);

  // While dragging, show the booking where it would land.
  const shown: Appointment[] = useMemo(() => {
    if (!drag?.active) return visible;
    return visible.map((a) => {
      if (a.id !== drag.id) return a;
      if (drag.mode === 'resize') return { ...a, durationMin: Math.max(SNAP, a.durationMin + drag.dMin) };
      const s = new Date(a.start);
      const moved = new Date(s.getFullYear(), s.getMonth(), s.getDate() + dayShift(drag), s.getHours(), s.getMinutes() + drag.dMin);
      return { ...a, start: moved.toISOString() };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, drag]);

  function dayShift(d: Drag): number {
    const from = days[d.col0];
    const to = days[Math.min(days.length - 1, Math.max(0, d.col0 + d.dCol))];
    return Math.round((to.getTime() - from.getTime()) / 86400000);
  }

  const blockedOn = (d: Date) => blocked.find((b) => b.date === dayKey(d));

  // ---------- picking a span on empty space ----------

  const minuteAt = (col: number, clientY: number) => {
    const rect = colRefs.current[col]?.getBoundingClientRect();
    if (!rect) return GRID_START;
    return Math.min(GRID_END - 1, Math.max(GRID_START, GRID_START + (clientY - rect.top) / PX));
  };
  const colAt = (clientX: number) => {
    const i = colRefs.current.findIndex((el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return clientX >= r.left && clientX < r.right;
    });
    return i;
  };
  const floorSlot = (m: number) => Math.floor(m / SLOT) * SLOT;

  function bookSpan(startDay: Date, startMin: number, endDay: Date, endMin: number) {
    let a = atMin(startDay, startMin);
    let b = atMin(endDay, endMin);
    if (b <= a) [a, b] = [atMin(endDay, endMin - SLOT), atMin(startDay, startMin + SLOT)];
    setAnchor(null);
    setSel(null);
    schedule({ start: a.toISOString(), end: b.toISOString() });
  }

  function tapAt(col: number, clientY: number) {
    const d = days[col];
    if (blockedOn(d)) {
      toast('This day is blocked. Unblock it to book here.', 'error');
      return;
    }
    const slot = floorSlot(minuteAt(col, clientY));
    if (!anchor) {
      setAnchor({ day: d, min: slot });
      return;
    }
    bookSpan(anchor.day, anchor.min, d, slot + SLOT);
  }

  // Mouse: press on a time and drag down (or up) to select a span. `from`/`to` are the
  // first and last 30-minute rows touched.
  function onColPointerDown(e: RPointerEvent<HTMLDivElement>, col: number) {
    lastPointer.current = e.pointerType;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (blockedOn(days[col])) {
      tapAt(col, e.clientY);
      return;
    }
    const m = floorSlot(minuteAt(col, e.clientY));
    selRef.current = { col, from: m, to: m, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onColPointerMove(e: RPointerEvent<HTMLDivElement>) {
    const s = selRef.current;
    if (!s) return;
    const m = floorSlot(minuteAt(s.col, e.clientY));
    if (m === s.to) return;
    s.to = m;
    s.moved = true;
    setAnchor(null);
    setSel({ col: s.col, from: Math.min(s.from, m), to: Math.max(s.from, m) + SLOT });
  }
  function onColPointerUp(e: RPointerEvent<HTMLDivElement>, col: number) {
    const s = selRef.current;
    selRef.current = null;
    if (!s) return;
    if (s.moved && s.to !== s.from) {
      bookSpan(days[s.col], Math.min(s.from, s.to), days[s.col], Math.max(s.from, s.to) + SLOT);
    } else {
      setSel(null);
      tapAt(col, e.clientY);
    }
  }
  function onColClick(e: React.MouseEvent<HTMLDivElement>, col: number) {
    // Mouse taps are handled on pointer-up; this is for touch and pen.
    if (lastPointer.current === 'mouse') return;
    tapAt(col, e.clientY);
  }

  // ---------- dragging bookings ----------

  function onBlockPointerDown(e: RPointerEvent<HTMLElement>, a: Appointment, col: number) {
    e.stopPropagation();
    lastPointer.current = e.pointerType;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const resize = (e.target as HTMLElement).dataset.resize === '1';
    const d: Drag = {
      id: a.id,
      mode: resize ? 'resize' : 'move',
      pointerId: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      col0: col,
      armed: e.pointerType === 'mouse' || resize,
      active: false,
      cancelled: false,
      dMin: 0,
      dCol: 0,
    };
    if (!d.armed) {
      d.timer = setTimeout(() => {
        d.armed = true;
        navigator.vibrate?.(15);
        setDrag({ ...d });
      }, HOLD_MS);
    }
    dragRef.current = d;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onBlockPointerMove(e: RPointerEvent<HTMLElement>) {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
    if (!d.armed) {
      if (dist > 8) {
        clearTimeout(d.timer);
        d.cancelled = true; // moved before the hold finished: not a tap, not a drag
      }
      return;
    }
    if (!d.active && dist < 4) return;
    d.active = true;
    d.dMin = Math.round((e.clientY - d.y0) / PX / SNAP) * SNAP;
    if (d.mode === 'move') {
      const c = colAt(e.clientX);
      if (c !== -1) d.dCol = c - d.col0;
    }
    setDrag({ ...d });
  }
  async function onBlockPointerUp(e: RPointerEvent<HTMLElement>, shownAppt: Appointment) {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || e.pointerId !== d.pointerId) return;
    clearTimeout(d.timer);
    // The block on screen is the moved preview; work from the saved appointment.
    const a = (appts ?? []).find((x) => x.id === d.id) ?? shownAppt;
    if (!d.active) {
      setDrag(null);
      if (!d.cancelled) setOpen(a);
      return;
    }
    // Save the new time.
    const s = new Date(a.start);
    const shift = dayShift(d);
    const newStart =
      d.mode === 'move'
        ? new Date(s.getFullYear(), s.getMonth(), s.getDate() + shift, s.getHours(), s.getMinutes() + d.dMin)
        : s;
    const newDuration = d.mode === 'resize' ? Math.max(SNAP, a.durationMin + d.dMin) : a.durationMin;
    if (newStart.getTime() === s.getTime() && newDuration === a.durationMin) {
      setDrag(null);
      return;
    }
    setAppts((list) => (list ?? []).map((x) => (x.id === a.id ? { ...x, start: newStart.toISOString(), durationMin: newDuration } : x)));
    setDrag(null);
    const res = await call((t) =>
      adminSaveAppointment(
        t,
        { ...a, start: newStart.toISOString(), durationMin: newDuration },
        dayKey(newStart),
      ),
    );
    if (res.ok) toast(`${a.name}: ${fmtDay(newStart)}, ${fmtTime(newStart.toISOString())} · ${durationLabel(newDuration)}`);
    else toast(res.error, 'error');
    load();
  }
  function onBlockPointerCancel() {
    if (dragRef.current) clearTimeout(dragRef.current.timer);
    dragRef.current = null;
    setDrag(null);
  }

  // ---------- actions ----------

  async function setStatus(a: Appointment, status: Appointment['status']) {
    if (status === 'cancelled' && !window.confirm(`Cancel ${a.name}'s appointment on ${fmtDay(a.start)}?`)) return;
    const res = await call((t) => adminSetAppointmentStatus(t, a.id, status));
    if (res.ok) {
      toast(status === 'done' ? 'Marked as done' : status === 'cancelled' ? 'Appointment cancelled' : 'Appointment restored');
      setOpen(null);
      load();
    } else toast(res.error, 'error');
  }

  async function block(d: Date, reason: string) {
    const res = await call((t) => adminBlockDay(t, dayKey(d), reason));
    if (res.ok) {
      toast(`${fmtDay(d)} blocked`);
      setBlockAsk(null);
      load();
    } else toast(res.error, 'error');
  }
  async function unblock(d: Date) {
    const res = await call((t) => adminUnblockDay(t, dayKey(d)));
    if (res.ok) {
      toast(`${fmtDay(d)} unblocked`);
      load();
    } else toast(res.error, 'error');
  }

  const step = (n: number) => {
    setAnchor(null);
    setDay((d) => addDays(d, week ? 7 * n : n));
  };
  const lastDay = days[days.length - 1] ?? day;
  const title = week
    ? `${fmtDay(days[0] ?? weekStart)} – ${fmtDay(lastDay)}`
    : fmtDayLong(day);
  const todayKey = dayKey(now);
  const rows = Array.from({ length: (GRID_END - GRID_START) / SLOT }, (_, i) => GRID_START + i * SLOT);

  return (
    <section>
      <div className="a-head">
        <h1 className="a-h1">Calendar</h1>
        <button type="button" className="a-btn a-btn-red" onClick={() => schedule({ start: atMin(day, 9 * 60).toISOString() })}>
          + Appointment
        </button>
      </div>

      <div className="a-calbar">
        <div className="a-row a-wrap">
          <button type="button" className="a-btn a-btn-sm" aria-label={week ? 'Previous week' : 'Previous day'} onClick={() => step(-1)}>‹</button>
          <button type="button" className="a-btn a-btn-sm" onClick={() => { setAnchor(null); setDay(startOfDay(new Date())); }}>
            {week ? 'This week' : 'Today'}
          </button>
          <button type="button" className="a-btn a-btn-sm" aria-label={week ? 'Next week' : 'Next day'} onClick={() => step(1)}>›</button>
          <h2 className="a-h2 a-caltitle">{title}</h2>
        </div>
        <div className="a-row a-wrap">
          <input type="date" className="a-date" aria-label="Go to date" value={dayKey(day)} onChange={(e) => e.target.value && setDay(startOfDay(new Date(e.target.value + 'T12:00')))} />
          {!isPhone && (
            <div className="a-seg" role="group" aria-label="Calendar view">
              <button type="button" className={!week ? 'is-on' : ''} aria-pressed={!week} onClick={() => setWantWeek(false)}>Day</button>
              <button type="button" className={week ? 'is-on' : ''} aria-pressed={week} onClick={() => setWantWeek(true)}>Week</button>
            </div>
          )}
        </div>
      </div>

      <div className="g-help">
        {anchor ? (
          <div className="g-anchor" role="status">
            <span>Start: <strong>{fmtDay(anchor.day)}, {clockLabel(anchor.min)}</strong>. Now tap the end time.</span>
            <button type="button" className="a-btn a-btn-sm" onClick={() => setAnchor(null)}>Cancel</button>
          </div>
        ) : (
          <p className="a-muted a-small">
            Tap a start time, then an end time{isPhone ? '' : ' (or drag down)'} to book. Drag a booking to move it, or its bottom edge to change the length{isPhone ? ' — press and hold first' : ''}. Tap a booking to open it.
          </p>
        )}
        <div className="g-legend" aria-hidden="true">
          <span><i className="g-sw g-sw-booked" />Booked</span>
          <span><i className="g-sw g-sw-blocked" />Blocked</span>
          <span><i className="g-sw g-sw-open" />Open</span>
        </div>
      </div>

      {error && <ErrorNote text={error} onRetry={load} />}

      <div className="g-wrap a-card" style={{ ['--cols' as string]: days.length }}>
        <div className="g-scroll" ref={scrollRef}>
          <div className="g-head">
            <div className="g-gutter-head" />
            {days.map((d) => {
              const segs = segmentsFor(shown, d).filter((g) => g.appt.status !== 'cancelled');
              const peak = peakOf(segs);
              const b = blockedOn(d);
              const jobs = new Set(segs.map((g) => g.appt.id)).size;
              return (
                <div key={d.toISOString()} className={`g-dayhead ${dayKey(d) === todayKey ? 'is-today' : ''}`}>
                  <button type="button" className="g-daylink" onClick={() => { setDay(d); setWantWeek(false); }} disabled={!week}>
                    {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </button>
                  <span className="g-count">
                    {jobs ? `${jobs} job${jobs > 1 ? 's' : ''}${peak > 1 ? ` · ${peak} at once` : ''}` : ' '}
                  </span>
                  {b ? (
                    <button type="button" className="g-blocklink is-blocked" onClick={() => unblock(d)} title={b.reason || undefined}>
                      Blocked{b.reason ? ` · ${b.reason}` : ''} — unblock
                    </button>
                  ) : (
                    <button type="button" className="g-blocklink" onClick={() => setBlockAsk(d)}>Block day</button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="g-body" style={{ height: GRID_H }}>
            <div className="g-gutter">
              {rows.map((m) => (
                <div key={m} className={`g-time ${m % 60 ? 'is-half' : ''}`} style={{ top: (m - GRID_START) * PX }}>
                  {clockLabel(m)}
                </div>
              ))}
            </div>

            {days.map((d, col) => {
              const hours = hoursFor(d);
              const b = blockedOn(d);
              const segs = segmentsFor(shown, d);
              const isToday = dayKey(d) === todayKey;
              return (
                <div
                  key={d.toISOString()}
                  ref={(el) => { colRefs.current[col] = el; }}
                  className={`g-col ${b ? 'is-blocked' : ''}`}
                  onPointerDown={(e) => onColPointerDown(e, col)}
                  onPointerMove={onColPointerMove}
                  onPointerUp={(e) => onColPointerUp(e, col)}
                  onClick={(e) => onColClick(e, col)}
                  aria-label={`${fmtDayLong(d)}${b ? ', blocked' : ''}`}
                >
                  {/* Closed hours are shaded. */}
                  {hours ? (
                    <>
                      <div className="g-closed" style={{ top: 0, height: Math.max(0, hours[0] * 60 - GRID_START) * PX }} />
                      <div className="g-closed" style={{ top: (hours[1] * 60 - GRID_START) * PX, bottom: 0 }} />
                    </>
                  ) : (
                    <div className="g-closed" style={{ top: 0, bottom: 0 }} />
                  )}
                  {b && <div className="g-blocked-label">Blocked{b.reason ? `: ${b.reason}` : ''}</div>}

                  {anchor && dayKey(anchor.day) === dayKey(d) && (
                    <div className="g-sel is-anchor" style={{ top: (anchor.min - GRID_START) * PX, height: SLOT * PX }} />
                  )}
                  {sel && sel.col === col && (
                    <div className="g-sel" style={{ top: (sel.from - GRID_START) * PX, height: (sel.to - sel.from) * PX }}>
                      <span>{clockLabel(sel.from)} – {clockLabel(sel.to)}</span>
                    </div>
                  )}

                  {isToday && minOfDay(now) >= GRID_START && minOfDay(now) <= GRID_END && (
                    <div className="g-now" style={{ top: (minOfDay(now) - GRID_START) * PX }} aria-hidden="true" />
                  )}

                  {segs.map((g) => {
                    const a = g.appt;
                    const before = g.e <= GRID_START;
                    const after = g.s >= GRID_END;
                    const top = before ? 0 : after ? GRID_H - 18 : (Math.max(g.s, GRID_START) - GRID_START) * PX;
                    const height = before || after ? 18 : Math.max(18, (Math.min(g.e, GRID_END) - Math.max(g.s, GRID_START)) * PX - 2);
                    const dragging = drag?.id === a.id && (drag.armed || drag.active);
                    const short = height < 40;
                    return (
                      <div
                        key={`${a.id}-${col}`}
                        role="button"
                        tabIndex={0}
                        className={`g-appt is-${a.status} ${dragging ? 'is-dragging' : ''} ${short ? 'is-short' : ''}`}
                        style={{
                          top,
                          height,
                          left: `calc(${(g.lane / g.lanes) * 100}% + 2px)`,
                          width: `calc(${100 / g.lanes}% - 4px)`,
                        }}
                        onPointerDown={(e) => onBlockPointerDown(e, a, col)}
                        onPointerMove={onBlockPointerMove}
                        onPointerUp={(e) => onBlockPointerUp(e, a)}
                        onPointerCancel={onBlockPointerCancel}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(a))}
                        onContextMenu={(e) => e.preventDefault()}
                        aria-label={`${a.name}, ${carName(a.vehicle)}, ${fmtTime(a.start)} for ${durationLabel(a.durationMin)}`}
                      >
                        <strong>
                          {g.first ? '' : '↳ '}
                          {a.name}
                        </strong>
                        {!short && <span>{[a.vehicle.make, a.vehicle.model].filter(Boolean).join(' ')}{a.service ? ` · ${a.service}` : ''}</span>}
                        {!short && g.first && (
                          <span className="g-appt-time">
                            {fmtTime(a.start)} – {g.last ? '' : `${endOfAppt(a).toLocaleDateString('en-US', { weekday: 'short' })} `}
                            {fmtTime(endOfAppt(a).toISOString())}
                          </span>
                        )}
                        {before && <span className="g-appt-time">earlier ↑</span>}
                        {g.last && a.status === 'scheduled' && !before && !after && (
                          <span className="g-resize" data-resize="1" aria-hidden="true" />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="a-row a-wrap a-calfoot">
        <label className="a-check">
          <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Show cancelled
        </label>
        {!appts && !error && <span className="a-muted a-small">Loading…</span>}
      </div>

      {open && (
        <ApptDetails
          a={open}
          onClose={() => setOpen(null)}
          onStatus={setStatus}
          onEdit={() => {
            const a = open;
            setOpen(null);
            schedule({ ...a, end: endOfAppt(a).toISOString() });
          }}
        />
      )}

      {blockAsk && <BlockDay day={blockAsk} onClose={() => setBlockAsk(null)} onBlock={block} />}
    </section>
  );
}

function ApptDetails({
  a,
  onClose,
  onStatus,
  onEdit,
}: {
  a: Appointment;
  onClose: () => void;
  onStatus: (a: Appointment, s: Appointment['status']) => void;
  onEdit: () => void;
}) {
  const { openQuote, openCustomer } = useAdmin();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const end = endOfAppt(a);
  return (
    <div className="a-modal">
      <div className="a-modal-bg" onClick={onClose} aria-hidden="true" />
      <div className="a-modal-panel a-modal-small" role="dialog" aria-modal="true" aria-labelledby="appt-d-title">
        <div className="a-modal-head">
          <h2 id="appt-d-title">{a.name}</h2>
          <button type="button" className="a-icon-btn" aria-label="Close" onClick={onClose} autoFocus>×</button>
        </div>
        <div className="a-modal-body">
          {a.status !== 'scheduled' && (
            <p><span className={`a-badge ${a.status === 'done' ? 'a-st-completed' : 'a-st-lost'}`}>{a.status === 'done' ? 'Done' : 'Cancelled'}</span></p>
          )}
          <p className="a-big">{fmtDayLong(a.start)}</p>
          <p>
            {fmtTime(a.start)} – {dayKey(end) === dayKey(new Date(a.start)) ? fmtTime(end.toISOString()) : `${fmtDay(end)}, ${fmtTime(end.toISOString())}`}
            <span className="a-muted"> · {durationLabel(a.durationMin)}</span>
          </p>
          <dl className="a-dl">
            <dt>Car</dt><dd>{carName(a.vehicle) || '—'}</dd>
            {a.service && (<><dt>Service</dt><dd>{a.service}</dd></>)}
            <dt>Phone</dt><dd>{prettyPhone(a.phone)}</dd>
            {a.notes && (<><dt>Notes</dt><dd className="a-pre">{a.notes}</dd></>)}
          </dl>
          <div className="a-row a-wrap">
            <a className="a-btn a-btn-red" href={smsHref(a.phone, confirmText(a))}><TextIcon /> Text confirmation</a>
            <a className="a-btn" href={telHref(a.phone)}><PhoneIcon /> Call</a>
          </div>
          <div className="a-row a-wrap" style={{ marginTop: 10 }}>
            {a.customerId && <button type="button" className="a-btn a-btn-sm" onClick={() => { onClose(); openCustomer(a.customerId!); }}>Customer</button>}
            {a.quoteId && <button type="button" className="a-btn a-btn-sm" onClick={() => { onClose(); openQuote(a.quoteId!); }}>Quote</button>}
            {a.status === 'scheduled' ? (
              <>
                <button type="button" className="a-btn a-btn-sm" onClick={onEdit}>Edit</button>
                <button type="button" className="a-btn a-btn-sm" onClick={() => onStatus(a, 'done')}>Mark done</button>
                <button type="button" className="a-btn a-btn-sm a-btn-quiet" onClick={() => onStatus(a, 'cancelled')}>Cancel appointment</button>
              </>
            ) : (
              <button type="button" className="a-btn a-btn-sm a-btn-quiet" onClick={() => onStatus(a, 'scheduled')}>Undo</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function BlockDay({ day, onClose, onBlock }: { day: Date; onClose: () => void; onBlock: (d: Date, reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <div className="a-modal">
      <div className="a-modal-bg" onClick={onClose} aria-hidden="true" />
      <form
        className="a-modal-panel a-modal-small"
        role="dialog"
        aria-modal="true"
        aria-labelledby="block-title"
        onSubmit={(e) => { e.preventDefault(); onBlock(day, reason); }}
      >
        <div className="a-modal-head">
          <h2 id="block-title">Block {fmtDay(day)}</h2>
          <button type="button" className="a-icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <div className="a-modal-body">
          <label className="a-field">
            <span>Reason (optional)</span>
            <input autoFocus value={reason} maxLength={100} placeholder="e.g. Holiday, shop closed" onChange={(e) => setReason(e.target.value)} />
          </label>
          <p className="a-muted a-small">Bookings already on this day stay. You can still book it by choosing “Save anyway”.</p>
          <div className="a-modal-foot">
            <button type="button" className="a-btn" onClick={onClose}>Cancel</button>
            <button className="a-btn a-btn-red">Block day</button>
          </div>
        </div>
      </form>
    </div>
  );
}
