import { QuoteProvider } from '@/components/QuoteDrawer';
import { FULL_ADDRESS, SHOP } from '@/lib/shop-info';

// Business details for Google search (hours, address, phone).
const localBusiness = {
  '@context': 'https://schema.org',
  '@type': 'AutoRepair',
  name: SHOP.name,
  url: SHOP.siteUrl,
  telephone: '+1-773-870-5750',
  image: `${SHOP.siteUrl}/og-image.jpg`,
  logo: `${SHOP.siteUrl}/logo.png`,
  foundingDate: String(SHOP.founded),
  address: {
    '@type': 'PostalAddress',
    streetAddress: SHOP.street,
    addressLocality: SHOP.city,
    addressRegion: SHOP.region,
    postalCode: SHOP.postalCode,
    addressCountry: 'US',
  },
  openingHoursSpecification: SHOP.openingHoursSpec.map((h) => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: h.days,
    opens: h.opens,
    closes: h.closes,
  })),
  hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(FULL_ADDRESS)}`,
};

// The public website: business details for Google plus the Get a Quote drawer.
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusiness) }} />
      <QuoteProvider>{children}</QuoteProvider>
    </>
  );
}
