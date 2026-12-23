'use client';

// The Google reviews shown on the website. Every change here is saved and goes live right away.

import { useCallback, useEffect, useRef, useState } from 'react';
import { adminGetReviews, adminSaveReviews } from '@/actions/admin';
import {
  MAX_REVIEWS,
  monthsSince,
  postedLabel,
  type ReviewSettings,
  type ReviewSettingsView,
  type SavedReview,
} from '@/lib/admin-types';
import { Empty, ErrorNote, Loading, pad, timeAgo, useAdmin } from './shared';

const GOOGLE_URL =
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent('DNA Motor Works, 5525 N Wolcott Ave, Chicago, IL 60640');

/** The month `n` months before now, as YYYY-MM. */
function monthsAgo(n: number) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** The "how long ago" choice that matches a saved month. */
const agoOf = (posted: string) => {
  const n = monthsSince(posted);
  return n < 12 ? n : Math.floor(n / 12) * 12;
};

const blank = (): SavedReview => ({ id: '', author: '', rating: 5, posted: monthsAgo(0), text: '', hidden: false });

export default function ReviewsScreen() {
  const { call, toast } = useAdmin();
  const [data, setData] = useState<ReviewSettingsView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<SavedReview | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [rating, setRating] = useState('');
  const [count, setCount] = useState('');

  const show = useCallback((d: ReviewSettingsView) => {
    setData(d);
    setRating(d.rating.toFixed(1));
    setCount(String(d.count));
  }, []);

  const load = useCallback(async () => {
    setError('');
    const res = await call(adminGetReviews);
    if (res.ok) show(res.data);
    else setError(res.error);
  }, [call, show]);

  useEffect(() => {
    load();
  }, [load]);

  /** Saves a change; returns an error message, or '' when it worked. */
  async function save(change: Partial<ReviewSettings>, done: string): Promise<string> {
    if (!data) return '';
    setBusy(true);
    const next = { rating: data.rating, count: data.count, reviews: data.reviews, ...change };
    const res = await call((t) => adminSaveReviews(t, next, data.version));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return res.error;
    }
    setError('');
    // Keep whatever is being typed in the rating boxes unless that is what was saved.
    if (change.rating != null) show(res.data);
    else setData(res.data);
    toast(done);
    return '';
  }

  if (!data) return error ? <ErrorNote text={error} onRetry={load} /> : <Loading />;

  const { reviews } = data;
  const live = reviews.filter((r) => !r.hidden).length;
  const totalsChanged = Number(rating) !== data.rating || Number(count) !== data.count;

  function move(i: number, by: number) {
    const next = [...reviews];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    save({ reviews: next }, 'Order saved');
  }

  return (
    <section>
      <div className="a-head">
        <div>
          <h1 className="a-h1">Reviews</h1>
          <p className="a-muted r-sub">
            {live} on the website{reviews.length > live ? `, ${reviews.length - live} hidden` : ''}
            {data.updatedAt && ` · changed ${timeAgo(data.updatedAt)}`}
          </p>
        </div>
        <div className="a-row a-wrap">
          <a className="a-btn a-btn-quiet" href={GOOGLE_URL} target="_blank" rel="noopener">Open Google</a>
          <button type="button" className="a-btn a-btn-red" disabled={busy || reviews.length >= MAX_REVIEWS} onClick={() => setEditing(blank())}>+ Review</button>
        </div>
      </div>

      {error && !editing && <ErrorNote text={error} onRetry={load} />}

      <form
        className="a-card a-pad r-totals"
        onSubmit={(e) => {
          e.preventDefault();
          save({ rating: Number(rating), count: Number(count) }, 'Rating is live on the website');
        }}
      >
        <h2 className="a-h2">Your Google rating</h2>
        <div className="r-totals-row">
          <label className="a-field">
            <span>Rating</span>
            <input type="number" inputMode="decimal" min="1" max="5" step="0.1" required value={rating} onChange={(e) => setRating(e.target.value)} />
          </label>
          <label className="a-field">
            <span>Number of reviews</span>
            <input type="number" inputMode="numeric" min="0" step="1" required value={count} onChange={(e) => setCount(e.target.value)} />
          </label>
          <button className="a-btn a-btn-red" disabled={busy || !totalsChanged}>Save</button>
        </div>
        <p className="a-muted a-small r-hint">Copy both numbers from your Google listing.</p>
      </form>

      {live > 8 && <p className="a-note">You’re showing {live} reviews. 6 to 8 works best, because few visitors watch longer than that.</p>}
      {reviews.length === 0 && <Empty>No reviews yet. The website shows only your rating until you add one.</Empty>}

      <ol className="a-list">
        {reviews.map((r, i) => (
          <li key={r.id} className={`a-card a-pad r-item${r.hidden ? ' is-hidden' : ''}`}>
            <div className="a-card-head">
              <strong className="a-strong">{r.author}</strong>
              {r.hidden && <span className="a-badge a-st-lost">Hidden</span>}
            </div>
            <p className="r-meta">
              <span className="gold-text" aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(r.rating)}</span>{' '}
              <span className="a-muted">{postedLabel(r.posted)}</span>
            </p>
            <p className="r-text">{r.text}</p>
            {deleting === r.id ? (
              <div className="a-inline-form a-delete">
                <p>Delete {r.author}’s review from the website? It stays on Google.</p>
                <div className="a-row">
                  <button type="button" className="a-btn a-btn-red a-btn-sm" disabled={busy} onClick={async () => {
                    await save({ reviews: reviews.filter((x) => x.id !== r.id) }, 'Review deleted');
                    setDeleting(null);
                  }}>Delete</button>
                  <button type="button" className="a-btn a-btn-sm" onClick={() => setDeleting(null)}>Keep</button>
                </div>
              </div>
            ) : (
              <div className="r-actions">
                <button type="button" className="a-btn a-btn-sm" disabled={busy || i === 0} aria-label={`Move ${r.author} earlier`} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="a-btn a-btn-sm" disabled={busy || i === reviews.length - 1} aria-label={`Move ${r.author} later`} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="a-btn a-btn-sm" disabled={busy} onClick={() => setEditing(r)}>Edit</button>
                <button type="button" className="a-btn a-btn-sm" disabled={busy} onClick={() =>
                  save({ reviews: reviews.map((x) => (x.id === r.id ? { ...x, hidden: !x.hidden } : x)) }, r.hidden ? 'Showing on the website' : 'Hidden from the website')
                }>{r.hidden ? 'Show' : 'Hide'}</button>
                <button type="button" className="a-link a-link-danger r-del" disabled={busy} onClick={() => setDeleting(r.id)}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ol>

      {editing && (
        <ReviewForm
          review={editing}
          busy={busy}
          onClose={() => { setEditing(null); setError(''); }}
          onSave={async (r) => {
            const next = r.id
              ? reviews.map((x) => (x.id === r.id ? r : x))
              : [{ ...r, id: `r${Date.now().toString(36)}` }, ...reviews];
            const problem = await save({ reviews: next }, r.hidden ? 'Review saved (still hidden)' : 'Review is live on the website');
            if (!problem) setEditing(null);
            return problem;
          }}
        />
      )}
    </section>
  );
}

function ReviewForm({
  review,
  busy,
  onClose,
  onSave,
}: {
  review: SavedReview;
  busy: boolean;
  onClose: () => void;
  onSave: (r: SavedReview) => Promise<string>;
}) {
  const [r, setR] = useState(review);
  const [problem, setProblem] = useState('');
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    title.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const agos = [...Array.from({ length: 12 }, (_, i) => i), 12, 24, 36, 48, 60];
  const current = agoOf(r.posted);
  if (!agos.includes(current)) agos.push(current);

  return (
    <div className="a-modal" role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div className="a-modal-bg" onClick={onClose} />
      <div className="a-modal-panel">
        <div className="a-modal-head">
          <h2 id="review-title" ref={title} tabIndex={-1}>{review.id ? 'Edit review' : 'Add a review'}</h2>
          <button type="button" className="a-icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <form className="a-modal-body" onSubmit={async (e) => { e.preventDefault(); setProblem(await onSave(r)); }}>
          {problem && <p className="a-alert" role="alert">{problem}</p>}
          <p className="a-note">Copy real reviews from Google word for word, with the name as it appears there.</p>
          <label className="a-field">
            <span>Reviewer’s name</span>
            <input required maxLength={80} autoComplete="off" value={r.author} onChange={(e) => setR({ ...r, author: e.target.value })} />
          </label>
          <div className="a-grid2 r-two">
            <label className="a-field">
              <span>Stars</span>
              <select value={r.rating} onChange={(e) => setR({ ...r, rating: Number(e.target.value) })}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n > 1 ? 's' : ''}</option>)}
              </select>
            </label>
            <label className="a-field">
              <span>Posted</span>
              <select value={current} onChange={(e) => setR({ ...r, posted: monthsAgo(Number(e.target.value)) })}>
                {agos.map((n) => <option key={n} value={n}>{postedLabel(monthsAgo(n))}</option>)}
              </select>
            </label>
          </div>
          <label className="a-field">
            <span>Review</span>
            <textarea required rows={8} maxLength={4000} value={r.text} onChange={(e) => setR({ ...r, text: e.target.value })} />
          </label>
          {r.text.length > 450 && <p className="a-muted a-small r-hint">This is a long one. Shorter reviews are easier to read on a phone.</p>}
          <div className="a-modal-foot">
            <button type="button" className="a-btn a-btn-quiet" onClick={onClose}>Cancel</button>
            <button className="a-btn a-btn-red" disabled={busy}>{busy ? 'Saving…' : 'Save review'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
