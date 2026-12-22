'use client';

import { useCallback, useEffect, useState } from 'react';
import { adminOverview, adminSetAppointmentStatus } from '@/actions/admin';
import { carName, prettyPhone, type Overview } from '@/lib/admin-types';
import {
  ErrorNote,
  Loading,
  PhoneIcon,
  StatusBadge,
  TextIcon,
  addDays,
  confirmText,
  durationLabel,
  fmtDayLong,
  fmtMoney,
  fmtTime,
  smsHref,
  startOfDay,
  telHref,
  timeAgo,
  useAdmin,
} from './shared';

export default function OverviewScreen({ version }: { version: number }) {
  const { call, go, openQuote, schedule, toast } = useAdmin();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const now = new Date();
    const today = startOfDay(now);
    const res = await call((t) =>
      adminOverview(t, {
        dayStart: today.toISOString(),
        dayEnd: addDays(today, 1).toISOString(),
        monthStart: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
      }),
    );
    if (res.ok) setData(res.data);
    else setError(res.error);
  }, [call]);

  useEffect(() => {
    load();
  }, [load, version]);

  async function markDone(id: string) {
    const res = await call((t) => adminSetAppointmentStatus(t, id, 'done'));
    if (res.ok) {
      toast('Marked as done');
      load();
    } else toast(res.error, 'error');
  }

  return (
    <section>
      <div className="a-head">
        <div>
          <h1 className="a-h1">Overview</h1>
          <p className="a-muted">{fmtDayLong(new Date())}</p>
        </div>
        <button type="button" className="a-btn a-btn-red" onClick={() => schedule({})}>+ Appointment</button>
      </div>

      {error && <ErrorNote text={error} onRetry={load} />}
      {!data && !error && <Loading />}

      {data && (
        <>
          <div className="a-stats">
            <button type="button" className="a-stat a-card is-hot" onClick={() => go('quotes')}>
              <span className="a-stat-num">{data.newCount}</span>
              <span>New requests</span>
            </button>
            <button type="button" className="a-stat a-card" onClick={() => go('quotes')}>
              <span className="a-stat-num">{data.openCount}</span>
              <span>Open quotes</span>
            </button>
            <div className="a-stat a-card">
              <span className="a-stat-num">{data.wonThisMonth}</span>
              <span>Won this month</span>
            </div>
            <div className="a-stat a-card">
              <span className="a-stat-num gold-text">{fmtMoney(data.wonThisMonthTotal)}</span>
              <span>Quoted value won</span>
            </div>
          </div>

          <div className="a-two">
            <div className="a-card a-pad">
              <div className="a-card-head">
                <h2 className="a-h2">Today</h2>
                <button type="button" className="a-link" onClick={() => go('calendar')}>Calendar →</button>
              </div>
              {data.today.length === 0 ? (
                <p className="a-muted">No appointments today.</p>
              ) : (
                <ul className="a-list">
                  {data.today.map((a) => (
                    <li key={a.id} className={`a-item ${a.status === 'done' ? 'is-done' : ''}`}>
                      <div className="a-item-main">
                        <strong>{fmtTime(a.start)}</strong> · {a.name}
                        <div className="a-muted">{carName(a.vehicle)}{a.service ? ` · ${a.service}` : ''} · {durationLabel(a.durationMin)}</div>
                      </div>
                      <div className="a-row">
                        <a className="a-btn a-btn-sm" href={telHref(a.phone)} aria-label={`Call ${a.name}`}><PhoneIcon /></a>
                        <a className="a-btn a-btn-sm" href={smsHref(a.phone, confirmText(a))} aria-label={`Text ${a.name}`}><TextIcon /></a>
                        {a.status === 'scheduled' ? (
                          <button type="button" className="a-btn a-btn-sm" onClick={() => markDone(a.id)}>Done</button>
                        ) : (
                          <span className="a-badge a-st-completed">Done</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="a-card a-pad">
              <div className="a-card-head">
                <h2 className="a-h2">New requests</h2>
                <button type="button" className="a-link" onClick={() => go('quotes')}>All quotes →</button>
              </div>
              {data.recentNew.length === 0 ? (
                <p className="a-muted">You’re all caught up.</p>
              ) : (
                <ul className="a-list">
                  {data.recentNew.map((q) => (
                    <li key={q.id}>
                      <button type="button" className="a-item a-item-btn" onClick={() => openQuote(q.id)}>
                        <div className="a-item-main">
                          <strong>{q.name}</strong> · {carName(q.vehicle)}
                          <div className="a-muted">{q.what} · {prettyPhone(q.phone)}</div>
                        </div>
                        <div className="a-item-side">
                          <StatusBadge status={q.status} />
                          <span className="a-muted a-small">{timeAgo(q.createdAt)}</span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
