// Google reviews for the shop.
//
// By default (free) the site shows the rating, count and reviews SAVED below, copied
// from Google. To update them, edit SAVED_RATING, SAVED_COUNT and the SAVED list.
//
// Optional: with GOOGLE_PLACES_API_KEY and GOOGLE_PLACE_ID set (needs a Google Cloud
// billing account), they load live from the Places API (New) instead.
import 'server-only';

export type Review = {
  author: string;
  authorUrl?: string;
  authorPhoto?: string;
  rating: number;
  when: string;
  text: string;
  url?: string;
};

export type ReviewData = {
  rating: number;
  count: number;
  reviews: Review[];
  googleUrl: string;
  writeReviewUrl: string;
  live: boolean;
};

const PLACE_ID = process.env.GOOGLE_PLACE_ID;

const MAPS_SEARCH =
  'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent('DNA Motor Works, 5525 N Wolcott Ave, Chicago, IL 60640');

// Copied from Google in October 2026. Update these when your rating or review count changes.
const SAVED_RATING = 5.0;
const SAVED_COUNT = 55;

// Copied word for word from Google (October 2026).
const SAVED: Review[] = [
  {
    author: 'Mary Trela',
    rating: 5,
    when: '3 months ago',
    text: 'Wow! Can I give more than 5 stars?!?! This place is fantastic! Honest, fair prices, quick turnaround. Won’t go anywhere else even though I moved to the west side!',
  },
  {
    author: 'Q. H.',
    rating: 5,
    when: '8 months ago',
    text: 'I came in to see Afrim and the team with some pretty beat up brake pads and rotators; they were able to efficiently change the parts, and I was in and out in no time! They kept me updated and provided pictures of everything- I was very pleased with their work and left the shop feeling safe in my car, and glad to have such a smooth ride after!! They are also very kind and friendly! Thank you to the entire team!! Amazing work!!',
  },
  {
    author: 'Dini Knicker',
    rating: 5,
    when: 'a year ago',
    text: 'Highly recommend DNA Motor Works! Afrim, the partner owner and technician, was incredibly kind, professional, and efficient. He replaced the battery and spark plugs on my Lexus RX 350 in just one day. The check engine light is finally off, and my car runs so smoothly now. The price was very reasonable, and I couldn’t be happier with their service. I’ll definitely be recommending them to others! Thank you so much! 🙏',
  },
  {
    author: 'ben91',
    rating: 5,
    when: 'a year ago',
    text: 'I’ve been a loyal customer at DNA Motoworks for years, and I can’t recommend them enough. The owner is extremely knowledgeable mechanic, and he always provides top-notch service for both regular maintenance and repairs. What stands out to me the most is their honesty and transparency – they take the time to explain exactly what’s needed and never try to upsell unnecessary services. The prices are always fair, and they consistently meet their timelines. It’s rare to find a shop that combines such skill, reliability, and integrity. If you’re looking for a mechanic you can trust, this is the place to go! Highly recommend…',
  },
  {
    author: 'S. M.',
    rating: 5,
    when: 'a year ago',
    text: 'I have all my vehicles serviced by these people and I can freely say that I am very satisfied with their services. Afrim is very punctual and precise and I trust him very much. I can freely recommend this car service to everyone 5+stars',
  },
];

function fallback(): ReviewData {
  return {
    rating: SAVED_RATING,
    count: SAVED_COUNT,
    reviews: SAVED,
    googleUrl: MAPS_SEARCH,
    writeReviewUrl: PLACE_ID
      ? `https://search.google.com/local/writereview?placeid=${PLACE_ID}`
      : MAPS_SEARCH,
    live: false,
  };
}

type PlacesResponse = {
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: {
    rating?: number;
    relativePublishTimeDescription?: string;
    text?: { text?: string };
    originalText?: { text?: string };
    authorAttribution?: { displayName?: string; uri?: string; photoUri?: string };
    googleMapsUri?: string;
  }[];
};

export async function getReviews(): Promise<ReviewData> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key || !PLACE_ID) return fallback();
  try {
    // Google's terms don't allow storing review content, so this asks Google each time.
    const res = await fetch(`https://places.googleapis.com/v1/places/${PLACE_ID}`, {
      headers: {
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      console.error('[Reviews] Google returned', res.status, await res.text());
      return fallback();
    }
    const data = (await res.json()) as PlacesResponse;
    const reviews: Review[] = (data.reviews ?? [])
      .map((r) => ({
        author: r.authorAttribution?.displayName ?? 'Google user',
        authorUrl: r.authorAttribution?.uri,
        authorPhoto: r.authorAttribution?.photoUri,
        rating: r.rating ?? 5,
        when: r.relativePublishTimeDescription ?? '',
        text: r.originalText?.text ?? r.text?.text ?? '',
        url: r.googleMapsUri,
      }))
      .filter((r) => r.text.trim() !== '');
    return {
      rating: data.rating ?? fallback().rating,
      count: data.userRatingCount ?? fallback().count,
      reviews: reviews.length ? reviews : SAVED,
      googleUrl: data.googleMapsUri ?? MAPS_SEARCH,
      writeReviewUrl: `https://search.google.com/local/writereview?placeid=${PLACE_ID}`,
      live: reviews.length > 0,
    };
  } catch (error) {
    console.error('[Reviews] Could not load from Google:', error);
    return fallback();
  }
}
