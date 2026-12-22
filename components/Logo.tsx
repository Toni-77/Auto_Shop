// The DNA Motor Works badge, saved as pictures so a phone's forced dark mode can't recolor it.
// Small sizes use a simpler badge with bigger lettering, so the name stays readable.

export function Logo({ width = 200, className, title = 'DNA Motor Works' }: { width?: number; className?: string; title?: string }) {
  const src = width <= 200 ? '/badge-small.png' : '/badge.png';
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={width} height={width / 2} alt={title} className={className ? `logo ${className}` : 'logo'} />;
}
