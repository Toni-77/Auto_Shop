'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminListQuotes } from '@/actions/admin';
import { carName, prettyPhone, type QuoteStatus, type QuoteSummary } from '@/lib/admin-types';
import { CameraIcon, Empty, ErrorNote, Loading, StatusBadge, fmtMoney, timeAgo, useAdmin } from './shared';
import QuoteDetailView from './QuoteDetail';

const FILTERS: { id: string; label: string; match: (s: QuoteStatus) => boolean }[] = [
  { id: 'open', label: 'Open', match: (s) => s === 'new' || s === 'contacted' || s === 'quoted' },
  { id: 'new', label: 'New', match: (s) => s === 'new' },
  { id: 'won', label: 'Won', match: (s) => s === 'won' },
  { id: 'completed', label: 'Completed', match: (s) => s === 'completed' },
  { id: 'lost', label: 'Lost', match: (s) => s === 'lost' },
  { id: 'all', label: 'All', match: () => true },
];

export default function QuotesScreen({
  openId,
  setOpenId,
  version,
}: {
  openId: string | null;
  setOpenId: (id: string | null) => void;
  version: number;
}) {
  const { call } = useAdmin();
  const [quotes, setQuotes] = useState<QuoteSummary[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('open');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setError('');
    const res = await call(adminListQuotes);
    if (res.ok) setQuotes(res.data);
    else setError(res.error);
  }, [call]);

  useEffect(() => {
    if (!openId) load();
  }, [load, openId, version]);

  const shown = useMemo(() => {
    if (!quotes) return [];
    const f = FILTERS.find((x) => x.id === filter)!;
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return quotes.filter(
      (x) =>
        f.match(x.status) &&
        (!q ||
          x.name.toLowerCase().includes(q) ||
          carName(x.vehicle).toLowerCase().includes(q) ||
          (qDigits.length >= 3 && x.phone.includes(qDigits))),
    );
  }, [quotes, filter, search]);

  if (openId) return <QuoteDetailView id={openId} onBack={() => setOpenId(null)} version={version} />;

  const count = (id: string) => quotes?.filter((x) => FILTERS.find((f) => f.id === id)!.match(x.status)).length ?? 0;

  return (
    <section>
      <div className="a-head">
        <h1 className="a-h1">Quotes</h1>
        <input
          className="a-search"
          type="search"
          placeholder="Search name, phone or car"
          aria-label="Search quotes"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="a-chips" role="tablist" aria-label="Filter quotes">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'is-on' : ''} onClick={() => setFilter(f.id)}>
            {f.label}
            {quotes && f.id !== 'all' && <span className="a-chip-n">{count(f.id)}</span>}
          </button>
        ))}
      </div>

      {error && <ErrorNote text={error} onRetry={load} />}
      {!quotes && !error && <Loading />}
      {quotes && shown.length === 0 && <Empty>{search ? 'No quotes match your search.' : 'Nothing here right now.'}</Empty>}

      <ul className="a-list a-cards">
        {shown.map((q) => (
          <li key={q.id}>
            <button type="button" className="a-card a-qcard" onClick={() => setOpenId(q.id)}>
              <div className="a-qcard-top">
                <StatusBadge status={q.status} />
                <span className="a-muted a-small">{timeAgo(q.createdAt)}</span>
              </div>
              <strong className="a-qcard-name">{q.name}</strong>
              <span>{carName(q.vehicle)}</span>
              <span className="a-muted">{q.kind === 'problem' ? 'Problem: ' : ''}{q.what}</span>
              <div className="a-qcard-foot">
                <span className="a-muted">{prettyPhone(q.phone)}</span>
                <span className="a-row">
                  {q.photoCount > 0 && <span className="a-muted a-small a-ico"><CameraIcon /> {q.photoCount}</span>}
                  {q.price != null && <strong className="gold-text">{fmtMoney(q.price)}</strong>}
                </span>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
