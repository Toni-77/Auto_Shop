import { Logo } from '@/components/Logo';
import { MobileBar } from '@/components/MobileBar';
import { QuoteButton, QuoteTiles } from '@/components/QuoteButton';
import { Reviews } from '@/components/Reviews';
import { PhoneIcon, PinIcon, ServiceIcon } from '@/components/Icons';
import { getReviews } from '@/lib/reviews';
import { DIRECTIONS_URL, MAP_EMBED_URL, SHOP } from '@/lib/shop-info';

// Reviews come from Google on each visit, so this page is rendered per request.
export const dynamic = 'force-dynamic';

const SERVICES = [
  { icon: 'engine', name: 'Engine Repair', desc: 'Full diagnostics and repair for all engine makes and models. Fixed right the first time.' },
  { icon: 'brakes', name: 'Brake Service', desc: 'Pads, rotors, fluid flushes and full brake system inspections.' },
  { icon: 'oil', name: 'Oil & Fluids', desc: 'Oil changes, transmission fluid and coolant flushes to keep every system smooth.' },
  { icon: 'transmission', name: 'Transmission', desc: 'Manual and automatic repair, rebuild and fluid service for all vehicles.' },
  { icon: 'diagnostics', name: 'Diagnostics', desc: 'Modern scan tools to pinpoint issues fast. No guessing, no unnecessary parts.' },
  { icon: 'ac', name: 'AC & Heating', desc: 'Recharge, leak detection and compressor work to stay comfortable year-round.' },
  { icon: 'suspension', name: 'Suspension & Steering', desc: 'Struts, shocks, tie rods and alignment for a ride that handles right.' },
  { icon: 'electrical', name: 'Electrical & Battery', desc: 'Battery testing and replacement, alternator repair and electrical diagnostics.' },
];

const STRIP = ['Engine Repair', 'Brakes', 'Oil Change', 'Transmission', 'Diagnostics', 'AC & Heating', 'Suspension'];

export default async function Home() {
  const reviews = await getReviews();

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>

      <header className="site-header">
        <nav className="hdr-left" aria-label="Main">
          <a href="#services">Services</a>
          <a href="#about">About</a>
          <a href="#reviews">Reviews</a>
        </nav>
        <a href="#top" className="hdr-logo" aria-label="DNA Motor Works home">
          <Logo width={180} title="DNA Motor Works" />
        </a>
        <div className="hdr-right">
          <a className="hdr-phone" href={SHOP.phoneHref}>{SHOP.phoneDisplay}</a>
          <QuoteButton className="btn btn-red btn-sm">Get a Quote</QuoteButton>
        </div>
      </header>

      <main id="main">
        <section id="top" className="hero">
          <div className="eyebrow eyebrow-light">Trusted since {SHOP.founded} · Chicago, IL</div>
          <a className="hero-rating" href="#reviews">
            <span className="gold-star" aria-hidden="true">★</span> {reviews.rating.toFixed(1)} · {reviews.count} Google reviews
          </a>
          <h1 className="hero-title chrome">DNA<br />Motor Works</h1>
          <div className="hero-sub gold">Auto Repair</div>
          <p className="hero-text">No-nonsense diagnostics. Honest pricing. Work that lasts. We keep your vehicle on the road, the right way.</p>
          <div className="hero-btns">
            <QuoteButton className="btn btn-red btn-lg">Get a Free Quote</QuoteButton>
            <a className="btn btn-silver btn-lg" href={SHOP.phoneHref}><PhoneIcon /> Call {SHOP.phoneDisplay}</a>
          </div>
        </section>

        <div className="steel-strip" aria-label="Services we offer">
          {STRIP.map((s, i) => (
            <span key={s}>
              {i > 0 && <span className="diamond" aria-hidden="true">◆</span>}
              {s}
            </span>
          ))}
        </div>

        <section id="services" className="section services brushed">
          <div className="section-head">
            <div>
              <div className="eyebrow">What we do</div>
              <h2 className="chrome h2">Our Services</h2>
            </div>
            <p className="lead">From a quick oil change to a full engine rebuild, we handle it with the precision your vehicle deserves.</p>
          </div>
          <div className="svc-grid">
            {SERVICES.map((s) => (
              <article key={s.name} className="svc-card plate">
                <span className="rivet tl" /><span className="rivet tr" /><span className="rivet bl" /><span className="rivet br" />
                <div className="svc-icon"><ServiceIcon name={s.icon} /></div>
                <h3>{s.name}</h3>
                <p>{s.desc}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="about" className="section about">
          <div className="about-badge">
            <div className="steel-plate">
              <Logo width={360} title="DNA Motor Works badge" />
              <div className="plate-caption">Est. {SHOP.founded} · Chicago</div>
            </div>
          </div>
          <div className="about-text">
            <div className="eyebrow">Who we are</div>
            <h2 className="chrome h2">Built on Trust &amp; Steel</h2>
            <p>DNA Motor Works was founded in {SHOP.founded} by {SHOP.owner}, a third-generation mechanic who believed the industry deserved more honesty. Our ASE-certified technicians handle everything from routine maintenance to the jobs other shops turn away.</p>
            <p>We do the job responsibly: quality parts that carry the manufacturer’s warranty, installed right, with a clear explanation of what was done and why.</p>
            <p>No upsells. No runaround. Just straight talk and solid work.</p>
            <ul className="badges">
              <li className="badge-silver">ASE Certified</li>
              <li className="badge-silver">All Makes &amp; Models</li>
              <li className="badge-gold">Since {SHOP.founded}</li>
              <li className="badge-silver">Warranty-Backed Parts</li>
            </ul>
          </div>
        </section>

        <Reviews data={reviews} />

        <section id="quote" className="section quote">
          <div className="quote-panel plate">
            <div className="section-head">
              <div>
                <div className="eyebrow">Free quote · about 1 minute</div>
                <h2 className="chrome h2">What brings you in?</h2>
              </div>
              <p className="lead">Tap one to start. {SHOP.replyPromise}</p>
            </div>
            <QuoteTiles />
            <div className="tile-legend">
              <span><i className="dot dot-silver" /> Services you already know you need</span>
              <span><i className="dot dot-red" /> Something’s wrong — we’ll quote an inspection</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="ft-cols">
          <div className="ft-brand">
            <Logo width={220} />
            <p>Honest auto repair in Chicago since {SHOP.founded}.</p>
          </div>
          <div className="ft-visit">
            <h2 className="chrome h3">Visit the Shop</h2>
            <address>
              {SHOP.street}<br />{SHOP.city}, {SHOP.region} {SHOP.postalCode}
            </address>
            <a className="ft-phone" href={SHOP.phoneHref}>{SHOP.phoneDisplay}</a>
            <a className="btn btn-silver btn-sm" href={DIRECTIONS_URL} target="_blank" rel="noopener"><PinIcon size={16} /> Get Directions</a>
          </div>
          <div className="ft-hours">
            <h2 className="chrome h3">Hours</h2>
            <dl className="hours plate-flat">
              {SHOP.hours.map((h) => (
                <div key={h.days}>
                  <dt>{h.days}</dt>
                  <dd className={h.time === 'Closed' ? 'closed' : ''}>{h.time}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <div className="ft-map">
          <iframe
            title="Map showing DNA Motor Works at 5525 N Wolcott Ave, Chicago"
            src={MAP_EMBED_URL}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
        <div className="ft-bottom">
          <span>© {new Date().getFullYear()} {SHOP.name}. All rights reserved.</span>
          <span>ASE Certified Technicians</span>
        </div>
      </footer>

      <MobileBar />
    </>
  );
}
