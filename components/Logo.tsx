import { useId } from 'react';

// The DNA Motor Works badge, redrawn as clean vector art in a vintage enamel style.

function Wing({ nickel, navy, mirror }: { nickel: string; navy: string; mirror?: boolean }) {
  const n = `url(#${nickel})`;
  const v = `url(#${navy})`;
  return (
    <g transform={mirror ? 'translate(640 0) scale(-1 1)' : undefined} stroke="#161616" strokeWidth="4" strokeLinejoin="round">
      <path d="M240 56 L28 56 L52 106 L240 106 Z" fill={n} />
      <path d="M232 66 L46 66 L62 96 L232 96 Z" fill={v} strokeWidth="2" />
      <path d="M222 81 L58 81" stroke="#efe4c8" strokeWidth="2" fill="none" />
      <path d="M240 118 L72 118 L94 162 L240 162 Z" fill={n} />
      <path d="M232 128 L88 128 L101 152 L232 152 Z" fill={v} strokeWidth="2" />
      <path d="M222 140 L98 140" stroke="#efe4c8" strokeWidth="2" fill="none" />
      <path d="M240 174 L116 174 L136 212 L240 212 Z" fill={n} />
      <path d="M232 183 L130 183 L141 203 L232 203 Z" fill={v} strokeWidth="2" />
    </g>
  );
}

function Wrench({ angle }: { angle: number }) {
  return (
    <g transform={`translate(320 209) rotate(${angle}) scale(0.9)`} fill="#efe4c8" stroke="#161616" strokeWidth="2.5">
      <rect x="-5" y="-34" width="10" height="68" rx="3" />
      <circle cx="0" cy="-36" r="11" />
      <circle cx="0" cy="36" r="10" />
      <rect x="-4" y="-50" width="8" height="15" fill="#8e2a22" stroke="none" />
      <circle cx="0" cy="36" r="4.5" fill="#8e2a22" />
    </g>
  );
}

export function Logo({ width = 200, className, title = 'DNA Motor Works' }: { width?: number; className?: string; title?: string }) {
  const id = useId().replace(/:/g, '');
  const nickel = `nickel${id}`;
  const navy = `navy${id}`;
  const oxblood = `oxblood${id}`;
  const aged = `aged${id}`;
  return (
    <svg
      viewBox="0 0 640 320"
      width={width}
      height={width / 2}
      role="img"
      aria-label={title}
      className={className}
    >
      <defs>
        <linearGradient id={nickel} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2f1ec" />
          <stop offset="0.45" stopColor="#bdb9b0" />
          <stop offset="0.55" stopColor="#8d8a81" />
          <stop offset="1" stopColor="#d9d6ce" />
        </linearGradient>
        <linearGradient id={oxblood} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a5352b" />
          <stop offset="1" stopColor="#6e1d17" />
        </linearGradient>
        <linearGradient id={navy} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a374a" />
          <stop offset="1" stopColor="#151d29" />
        </linearGradient>
        <filter id={aged} x="-5%" y="-5%" width="110%" height="115%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={7} result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.93  0 0 0 0 0.89  0 0 0 0 0.78  0 0 0 0.55 -0.12" result="grain" />
          <feComposite in="grain" in2="SourceAlpha" operator="in" result="grainIn" />
          <feDropShadow in="SourceGraphic" dx="0" dy="4" stdDeviation="4" floodColor="#000000" floodOpacity="0.45" result="shadowed" />
          <feMerge>
            <feMergeNode in="shadowed" />
            <feMergeNode in="grainIn" />
          </feMerge>
        </filter>
      </defs>

      <g filter={`url(#${aged})`}>
        <Wing nickel={nickel} navy={navy} />
        <Wing nickel={nickel} navy={navy} mirror />

        <path d="M228 26 H412 L430 60 V182 Q430 248 320 300 Q210 248 210 182 V60 Z" fill={`url(#${nickel})`} stroke="#161616" strokeWidth="4" strokeLinejoin="round" />
        <path d="M240 40 H400 L415 68 V180 Q415 238 320 284 Q225 238 225 180 V68 Z" fill={`url(#${oxblood})`} stroke="#161616" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M247 50 H393 L405 72 V178 Q405 230 320 272 Q235 230 235 178 V72 Z" fill="none" stroke="#efe4c8" strokeWidth="2" strokeLinejoin="round" opacity="0.85" />

        <text x="320" y="72" textAnchor="middle" className="logo-slab" fontSize="13" letterSpacing="4" fill="#efe4c8">★ EST. 2019 ★</text>
        <text x="320" y="128" textAnchor="middle" className="logo-slab" fontSize="60" letterSpacing="2" fill="#efe4c8" stroke="#161616" strokeWidth="7" strokeLinejoin="round" paintOrder="stroke">DNA</text>

        <path d="M150 146 H196 V180 H150 L164 163 Z" fill="#c9bb98" stroke="#161616" strokeWidth="3" strokeLinejoin="round" />
        <path d="M490 146 H444 V180 H490 L476 163 Z" fill="#c9bb98" stroke="#161616" strokeWidth="3" strokeLinejoin="round" />
        <path d="M182 172 L196 180 V172 Z" fill="#161616" />
        <path d="M458 172 L444 180 V172 Z" fill="#161616" />
        <rect x="182" y="138" width="276" height="34" fill="#efe4c8" stroke="#161616" strokeWidth="3" />
        <text x="320" y="162" textAnchor="middle" className="logo-slab" fontSize="19" letterSpacing="3" fill="#1d2838">MOTOR WORKS</text>

        <Wrench angle={42} />
        <Wrench angle={-42} />
        <text x="320" y="268" textAnchor="middle" className="logo-slab" fontSize="11" letterSpacing="3" fill="#efe4c8">CHICAGO</text>
      </g>
    </svg>
  );
}
