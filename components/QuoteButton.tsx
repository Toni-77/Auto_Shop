'use client';

import type { ReactNode } from 'react';
import { useQuote } from '@/components/QuoteDrawer';
import { START_TILES } from '@/lib/quote-options';

/** A button that opens the Get a Quote drawer. */
export function QuoteButton({ className, children }: { className?: string; children: ReactNode }) {
  const { open } = useQuote();
  return (
    <button type="button" className={className} onClick={() => open()}>
      {children}
    </button>
  );
}

/** The "What brings you in?" tiles on the page. Each one opens the drawer at step 2. */
export function QuoteTiles() {
  const { open } = useQuote();
  return (
    <div className="tiles">
      {START_TILES.map((t) => (
        <button
          key={t.label}
          type="button"
          className={`tile ${t.kind === 'known' ? 'tile-silver' : 'tile-red'}`}
          onClick={() => open(t)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
