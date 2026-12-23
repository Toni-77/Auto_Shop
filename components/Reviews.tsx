'use client';

// Google reviews in metallic cards that scroll slowly.
// Pauses on hover, keyboard focus or touch, and has a Pause button. People who turn on
// "reduce motion" get a still row they can swipe instead.

import { useState } from 'react';
import type { ReviewData } from '@/lib/reviews';

function Stars({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span className="stars" aria-label={`${rating} out of 5 stars`}>
      {'★'.repeat(full)}
      <span className="stars-off">{'★'.repeat(5 - full)}</span>
    </span>
  );
}

export function Reviews({ data }: { data: ReviewData }) {
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  // Repeat the list so the scroll loops without a gap, even with only one or two reviews.
  const shown = data.reviews.length;
  const half = shown ? Array.from({ length: Math.ceil(5 / shown) }, () => data.reviews).flat() : [];
  const loop = [...half, ...half];

  return (
    <section id="reviews" className="section reviews">
      <div className="eyebrow">Customer reviews</div>
      <h2 className="chrome h2">What People Say</h2>

      <a className="rating-plate" href={data.googleUrl} target="_blank" rel="noopener">
        <span className="rating-num gold">{data.rating.toFixed(1)}</span>
        <span className="rating-meta">
          <Stars rating={data.rating} />
          <span>Based on {data.count} reviews on Google</span>
        </span>
      </a>

      {shown > 0 && <div
        className={`rv-wrap${paused || held ? ' is-paused' : ''}`}
        onTouchStart={() => setHeld(true)}
        onTouchEnd={() => setHeld(false)}
        onTouchCancel={() => setHeld(false)}
      >
        <ul className="rv-track" style={{ animationDuration: `${half.length * 14}s` }}>
          {loop.map((r, i) => (
            <li key={i} className="rv-card plate" aria-hidden={i >= shown ? true : undefined}>
              <span className="rivet tl" /><span className="rivet tr" />
              <Stars rating={r.rating} />
              <p className="rv-text">{r.text}</p>
              <div className="rv-by">
                {r.authorPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="rv-avatar" src={r.authorPhoto} alt="" referrerPolicy="no-referrer" width={40} height={40} />
                ) : (
                  <span className="rv-avatar" aria-hidden="true">
                    {r.author.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="rv-who">
                  {r.authorUrl ? (
                    <a href={r.authorUrl} target="_blank" rel="noopener" tabIndex={i >= shown ? -1 : undefined}>{r.author}</a>
                  ) : (
                    <span className="rv-name">{r.author}</span>
                  )}
                  <span className="rv-when">{r.when ? `${r.when} · ` : ''}on Google</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>}

      <div className="rv-actions">
        {shown > 0 && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
          {paused ? 'Play reviews' : 'Pause reviews'}
        </button>}
        <a className="btn btn-silver btn-sm" href={data.googleUrl} target="_blank" rel="noopener">See all on Google</a>
        <a className="btn btn-red btn-sm" href={data.writeReviewUrl} target="_blank" rel="noopener">Leave us a review</a>
      </div>
      <p className="rv-credit">Reviews from Google</p>
    </section>
  );
}
