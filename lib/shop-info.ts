// One place for the shop's details. Change them here and the whole site updates.

export const SHOP = {
  name: 'DNA Motor Works',
  owner: 'Afrim Taipi',
  founded: 2019,
  phoneDisplay: '(773) 870-5750',
  phoneHref: 'tel:+17738705750',
  smsHref: 'sms:+17738705750',
  street: '5525 N Wolcott Ave, Garage #13',
  city: 'Chicago',
  region: 'IL',
  postalCode: '60640',
  siteUrl: 'https://dna-motor-works.netlify.app',
  hours: [
    { days: 'Monday – Friday', time: '9 AM – 6 PM' },
    { days: 'Saturday', time: '9 AM – 3 PM' },
    { days: 'Sunday', time: 'Closed' },
  ],
  // For Google's structured data (24-hour clock).
  openingHoursSpec: [
    { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '09:00', closes: '18:00' },
    { days: ['Saturday'], opens: '09:00', closes: '15:00' },
  ],
  replyPromise: 'We reply by text or call within a few business hours.',
} as const;

export const FULL_ADDRESS = `${SHOP.street}, ${SHOP.city}, ${SHOP.region} ${SHOP.postalCode}`;

export const DIRECTIONS_URL =
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent(`DNA Motor Works, ${FULL_ADDRESS}`);

export const MAP_EMBED_URL =
  'https://www.google.com/maps?output=embed&q=' +
  encodeURIComponent(`5525 N Wolcott Ave, Chicago, IL 60640`);
