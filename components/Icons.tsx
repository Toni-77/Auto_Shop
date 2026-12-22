// Small line icons (no icon library needed).

type P = { size?: number };
const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const PhoneIcon = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" /></svg>
);
export const PinIcon = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
);
export const ChatIcon = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M4 4h16v12H8l-4 4z" /></svg>
);

// Service icons, drawn as single paths.
export const SERVICE_ICONS: Record<string, string> = {
  engine: 'M14.7 6.3a4 4 0 00-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 005.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
  brakes: 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 5a4 4 0 100 8 4 4 0 000-8z',
  oil: 'M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z',
  transmission: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1',
  diagnostics: 'M3 13a9 9 0 0118 0M12 13l4-4M7 17h10',
  ac: 'M12 2v20M4 6l16 12M20 6L4 18',
  suspension: 'M8 3h8M8 21h8M9 6l6 2-6 2 6 2-6 2 6 2',
  electrical: 'M4 7h16v12H4zM8 4v3M16 4v3M9 13h3M15 11v4',
};

export const ServiceIcon = ({ name }: { name: string }) => (
  <svg {...base(24)} stroke="#fff"><path d={SERVICE_ICONS[name]} /></svg>
);
