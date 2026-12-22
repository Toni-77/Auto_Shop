'use client';

// Phones only: Call · Get Quote · Directions, always at the bottom of the screen.

import { useQuote } from '@/components/QuoteDrawer';
import { ChatIcon, PhoneIcon, PinIcon } from '@/components/Icons';
import { DIRECTIONS_URL, SHOP } from '@/lib/shop-info';

export function MobileBar() {
  const { open } = useQuote();
  return (
    <nav className="mobile-bar" aria-label="Quick actions">
      <a href={SHOP.phoneHref}><PhoneIcon size={20} />Call</a>
      <button type="button" className="mb-quote" onClick={() => open()}><ChatIcon size={20} />Get Quote</button>
      <a href={DIRECTIONS_URL} target="_blank" rel="noopener"><PinIcon size={20} />Directions</a>
    </nav>
  );
}
