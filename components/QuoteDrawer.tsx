'use client';

// The Get a Quote drawer: a side drawer on desktop, a bottom sheet on phones.
// Any button can open it with useQuote().open(tile?) — a tile skips the first step.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { submitQuote } from '@/actions/quote';
import {
  CONTACT_PREF,
  DRIVABLE,
  KNOWN_SERVICES,
  MAX_PHOTOS,
  START_TILES,
  SYMPTOMS,
  TIMELINE,
  WHEN_IT_HAPPENS,
  type StartTile,
} from '@/lib/quote-options';
import { SHOP } from '@/lib/shop-info';

type Ctx = { open: (tile?: StartTile) => void };
const QuoteContext = createContext<Ctx>({ open: () => {} });
export const useQuote = () => useContext(QuoteContext);

type Kind = 'known' | 'problem';

const EMPTY = {
  kind: 'known' as Kind,
  services: [] as string[],
  symptoms: [] as string[],
  when: [] as string[],
  description: '',
  year: '',
  make: '',
  model: '',
  mileage: '',
  drivable: 'Yes',
  name: '',
  phone: '',
  email: '',
  preferred: 'Text',
  timeline: 'As soon as possible',
  textConsent: false,
};

const STEP_TITLES = ['What brings you in?', 'Your vehicle', 'The details', 'How do we reach you?'];

/**
 * Shrinks a photo in the browser to a JPEG under ~180 KB, small enough to store for
 * free in Firestore and to send quickly from a phone.
 */
const PHOTO_TARGET_BYTES = 180 * 1024;
async function shrinkPhoto(file: File): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const name = file.name.replace(/\.\w+$/, '') + '.jpg';
    // Try progressively smaller sizes / lower quality until it fits.
    const attempts: [number, number][] = [
      [1280, 0.75], [1280, 0.6], [1024, 0.6], [900, 0.55], [720, 0.5],
    ];
    let last: Blob | null = null;
    for (const [maxSide, quality] of attempts) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      last = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
      if (last && last.size <= PHOTO_TARGET_BYTES) break;
    }
    if (!last) return null;
    return new File([last], name, { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

function Chips({
  options,
  selected,
  onToggle,
  label,
  single,
}: {
  options: readonly string[];
  selected: string[];
  onToggle: (v: string) => void;
  label: string;
  single?: boolean;
}) {
  return (
    <fieldset className="q-fieldset">
      <legend className="q-label">{label}</legend>
      <div className="q-chips" role={single ? 'radiogroup' : undefined}>
        {options.map((o) => {
          const on = selected.includes(o);
          return (
            <button
              key={o}
              type="button"
              className={`q-chip${on ? ' is-on' : ''}`}
              aria-pressed={single ? undefined : on}
              role={single ? 'radio' : undefined}
              aria-checked={single ? on : undefined}
              onClick={() => onToggle(o)}
            >
              {o}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function QuoteProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [f, setF] = useState(EMPTY);
  const [photos, setPhotos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const startedAt = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);

  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) =>
    setF((p) => ({ ...p, [k]: v }));
  const toggle = (k: 'services' | 'symptoms' | 'when', v: string) =>
    setF((p) => ({ ...p, [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] }));

  /** Picking a start tile sets the request type and pre-selects that service or symptom. */
  const applyTile = useCallback((t: StartTile) => {
    setF((p) => {
      const add = (list: string[]) => (t.preset && !list.includes(t.preset) ? [...list, t.preset] : list);
      return {
        ...p,
        kind: t.kind,
        services: t.kind === 'known' ? add(p.services) : p.services,
        symptoms: t.kind === 'problem' ? add(p.symptoms) : p.symptoms,
      };
    });
    setError('');
    setStep(1);
  }, []);

  const open = useCallback(
    (tile?: StartTile) => {
      opener.current = document.activeElement as HTMLElement | null;
      if (!startedAt.current) startedAt.current = Date.now();
      setError('');
      if (done) {
        // A finished request starts fresh next time.
        setDone(false);
        setF(EMPTY);
        setPhotos([]);
        setPreviews([]);
        setStep(0);
      }
      if (tile) applyTile(tile);
      else if (done) setStep(0);
      setOpen(true);
      window.history.pushState({ quoteDrawer: true }, '');
    },
    [done, applyTile],
  );

  const close = useCallback(() => {
    setOpen(false);
    if (window.history.state?.quoteDrawer) window.history.back();
    opener.current?.focus?.();
  }, []);

  // Phone back button closes the drawer; Escape closes it; the page behind doesn't scroll.
  useEffect(() => {
    if (!isOpen) return;
    const onPop = () => {
      setOpen(false);
      opener.current?.focus?.();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab' && panelRef.current) {
        const items = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([tabindex="-1"]), textarea, select, a[href]',
        );
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [isOpen, close]);

  // Move focus to the step heading whenever the step changes.
  useEffect(() => {
    if (isOpen) panelRef.current?.querySelector<HTMLElement>('[data-step-title]')?.focus();
  }, [isOpen, step, done]);

  // Make sure an error message is on screen, even at the bottom of a long step.
  useEffect(() => {
    if (error) panelRef.current?.querySelector('.q-error')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [error]);

  async function addPhotos(list: FileList | null) {
    if (!list) return;
    const room = MAX_PHOTOS - photos.length;
    const picked = Array.from(list).slice(0, room);
    const shrunk = (await Promise.all(picked.map(shrinkPhoto))).filter((x): x is File => !!x);
    if (shrunk.length < picked.length) setError('One photo couldn’t be read. Try a JPG or PNG.');
    setPhotos((p) => [...p, ...shrunk]);
    setPreviews((p) => [...p, ...shrunk.map((s) => URL.createObjectURL(s))]);
  }

  function removePhoto(i: number) {
    URL.revokeObjectURL(previews[i]);
    setPhotos((p) => p.filter((_, j) => j !== i));
    setPreviews((p) => p.filter((_, j) => j !== i));
  }

  function checkStep(s: number): string {
    if (s === 1) {
      if (!/^(19[5-9]\d|20[0-4]\d)$/.test(f.year.trim())) return 'Please enter the vehicle year (e.g. 2018).';
      if (!f.make.trim()) return 'Please enter the make (e.g. Ford).';
      if (!f.model.trim()) return 'Please enter the model (e.g. F-150).';
    }
    if (s === 2) {
      if (f.kind === 'known' && f.services.length === 0) return 'Please pick at least one service.';
      if (f.kind === 'problem' && f.symptoms.length === 0 && f.description.trim().length < 5)
        return 'Please pick what’s happening or describe it briefly.';
    }
    if (s === 3) {
      if (!f.name.trim()) return 'Please enter your name.';
      const digits = f.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (digits.length !== 10) return 'Please enter a 10-digit phone number.';
      if (f.preferred === 'Email' && !f.email.trim()) return 'Please add your email, or choose text or call.';
      if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) return 'Please check your email address.';
      if (f.preferred === 'Text' && !f.textConsent) return 'Please check the box so we can text you, or choose call.';
    }
    return '';
  }

  function next() {
    const problem = checkStep(step);
    setError(problem);
    if (!problem) setStep((s) => s + 1);
  }

  async function send() {
    const problem = checkStep(3);
    setError(problem);
    if (problem) return;
    setSending(true);
    const form = new FormData();
    form.set(
      'data',
      JSON.stringify({
        kind: f.kind,
        vehicle: { year: f.year, make: f.make, model: f.model, mileage: f.mileage },
        drivable: f.drivable,
        services: f.kind === 'known' ? f.services : [],
        symptoms: f.kind === 'problem' ? f.symptoms : [],
        when: f.kind === 'problem' ? f.when : [],
        description: f.description,
        contact: { name: f.name, phone: f.phone, email: f.email, preferred: f.preferred },
        timeline: f.timeline,
        textConsent: f.textConsent,
      }),
    );
    form.set('website', honeypot.current?.value ?? '');
    form.set('elapsedMs', String(Date.now() - startedAt.current));
    photos.forEach((p) => form.append('photos', p));
    const res = await submitQuote(form).catch(() => ({
      ok: false as const,
      error: `Sorry, that didn’t go through. Please call ${SHOP.phoneDisplay}.`,
    }));
    setSending(false);
    if (res.ok) {
      setDone(true);
      setError('');
    } else {
      setError(res.error);
    }
  }

  const ctx = useMemo(() => ({ open }), [open]);
  const pickTile = applyTile;

  return (
    <QuoteContext.Provider value={ctx}>
      {children}
      {isOpen && (
        <div className="q-root">
          <div className="q-backdrop" onClick={close} aria-hidden="true" />
          <div
            ref={panelRef}
            className="q-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="q-title"
          >
            <div className="q-handle" aria-hidden="true" />
            <div className="q-head">
              <div className="q-head-row">
                <h2 id="q-title" className="q-title" tabIndex={-1} data-step-title>
                  {done ? 'Request Sent' : STEP_TITLES[step]}
                </h2>
                <button type="button" className="q-close" aria-label="Close" onClick={close}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </div>
              {!done && (
                <>
                  <div className="q-progress" aria-hidden="true">
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i} className={i <= step ? 'is-on' : ''} />
                    ))}
                  </div>
                  <p className="q-steptext">
                    Step {step + 1} of 4
                    {step > 1 && f.year && f.make ? ` · ${f.year} ${f.make} ${f.model}` : ''}
                  </p>
                </>
              )}
            </div>

            <div className="q-body">
              {/* Hidden from people; bots fill it in. */}
              <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" className="q-trap" aria-hidden="true" />

              {done ? (
                <div className="q-done">
                  <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#e8c95a" strokeWidth="2" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <path d="M7 12.5l3.2 3.2L17 9" />
                  </svg>
                  <p className="q-done-big">Thanks{f.name ? `, ${f.name.split(' ')[0]}` : ''}! We got your request.</p>
                  <p>{SHOP.replyPromise} Need us sooner? Call <a href={SHOP.phoneHref}>{SHOP.phoneDisplay}</a>.</p>
                </div>
              ) : step === 0 ? (
                <div className="q-tiles-wrap">
                  <p className="q-hint">Tap one. You can add more on the next screens.</p>
                  <p className="q-group">I know what I need</p>
                  <div className="q-tiles">
                    {START_TILES.filter((t) => t.kind === 'known').map((t) => (
                      <button key={t.label} type="button" className="tile tile-silver" onClick={() => pickTile(t)}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <p className="q-group">Something’s wrong</p>
                  <div className="q-tiles">
                    {START_TILES.filter((t) => t.kind === 'problem').map((t) => (
                      <button key={t.label} type="button" className="tile tile-red" onClick={() => pickTile(t)}>
                        {t.label === 'Not sure' ? 'Not sure — inspect it' : t.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : step === 1 ? (
                <>
                  <div className="q-grid3">
                    <div className="q-field">
                      <label htmlFor="q-year" className="q-label">Year</label>
                      <input id="q-year" className="q-input" inputMode="numeric" maxLength={4} placeholder="2018" value={f.year} onChange={(e) => set('year', e.target.value.replace(/\D/g, ''))} />
                    </div>
                    <div className="q-field">
                      <label htmlFor="q-make" className="q-label">Make</label>
                      <input id="q-make" className="q-input" placeholder="Ford" autoCapitalize="words" value={f.make} onChange={(e) => set('make', e.target.value)} />
                    </div>
                    <div className="q-field">
                      <label htmlFor="q-model" className="q-label">Model</label>
                      <input id="q-model" className="q-input" placeholder="F-150" value={f.model} onChange={(e) => set('model', e.target.value)} />
                    </div>
                  </div>
                  <div className="q-field">
                    <label htmlFor="q-miles" className="q-label">Mileage (approx., optional)</label>
                    <input id="q-miles" className="q-input" inputMode="numeric" placeholder="84,000" value={f.mileage} onChange={(e) => set('mileage', e.target.value.replace(/[^\d,]/g, ''))} />
                  </div>
                  <Chips label="Is it safe to drive?" options={DRIVABLE} selected={[f.drivable]} onToggle={(v) => set('drivable', v)} single />
                  <p className="q-hint">VIN and engine size are optional — we’ll ask only if we need them.</p>
                </>
              ) : step === 2 ? (
                <>
                  <div className="q-switch" role="group" aria-label="Type of request">
                    <button type="button" className={f.kind === 'known' ? 'is-on' : ''} aria-pressed={f.kind === 'known'} onClick={() => set('kind', 'known')}>I know what I need</button>
                    <button type="button" className={f.kind === 'problem' ? 'is-on' : ''} aria-pressed={f.kind === 'problem'} onClick={() => set('kind', 'problem')}>Something’s wrong</button>
                  </div>
                  {f.kind === 'known' ? (
                    <Chips label="Pick services" options={KNOWN_SERVICES} selected={f.services} onToggle={(v) => toggle('services', v)} />
                  ) : (
                    <>
                      <Chips label="What’s happening?" options={SYMPTOMS} selected={f.symptoms} onToggle={(v) => toggle('symptoms', v)} />
                      <Chips label="When does it happen?" options={WHEN_IT_HAPPENS} selected={f.when} onToggle={(v) => toggle('when', v)} />
                    </>
                  )}
                  <div className="q-field">
                    <label htmlFor="q-desc" className="q-label">{f.kind === 'known' ? 'Anything else? (optional)' : 'Describe it in your own words'}</label>
                    <textarea id="q-desc" className="q-input q-textarea" maxLength={2000} placeholder={f.kind === 'known' ? 'e.g. front brakes squeal, synthetic oil please' : 'e.g. grinding noise from front left when braking, started last week'} value={f.description} onChange={(e) => set('description', e.target.value)} />
                  </div>
                  <div className="q-field">
                    <span className="q-label">Photos (optional, up to {MAX_PHOTOS})</span>
                    <div className="q-photos">
                      {previews.map((src, i) => (
                        <div key={src} className="q-thumb">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt={`Photo ${i + 1}`} />
                          <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => removePhoto(i)}>×</button>
                        </div>
                      ))}
                      {photos.length < MAX_PHOTOS && (
                        <label className="q-add-photo">
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#e8c95a" strokeWidth="2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                          <span>Add photo</span>
                          <input type="file" accept="image/*" multiple className="q-file" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
                        </label>
                      )}
                    </div>
                    <p className="q-hint">A photo of the dash light or the problem area helps us quote faster.</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="q-field">
                    <label htmlFor="q-name" className="q-label">Name</label>
                    <input id="q-name" className="q-input" autoComplete="name" value={f.name} onChange={(e) => set('name', e.target.value)} />
                  </div>
                  <div className="q-field">
                    <label htmlFor="q-phone" className="q-label">Mobile phone</label>
                    <input id="q-phone" className="q-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="(773) 555-0100" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
                  </div>
                  <div className="q-field">
                    <label htmlFor="q-email" className="q-label">Email {f.preferred === 'Email' ? '' : '(optional)'}</label>
                    <input id="q-email" className="q-input" type="email" inputMode="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
                  </div>
                  <Chips label="Best way to reach you" options={CONTACT_PREF} selected={[f.preferred]} onToggle={(v) => set('preferred', v)} single />
                  {f.preferred === 'Text' && (
                    <label className="q-check">
                      <input type="checkbox" checked={f.textConsent} onChange={(e) => set('textConsent', e.target.checked)} />
                      <span>OK to text me about this request. Msg &amp; data rates may apply.</span>
                    </label>
                  )}
                  <Chips label="When do you need it?" options={TIMELINE} selected={[f.timeline]} onToggle={(v) => set('timeline', v)} single />
                </>
              )}

              {error && (
                <p className="q-error" role="alert">{error}</p>
              )}
            </div>

            <div className="q-foot">
              {done ? (
                <button type="button" className="btn btn-red q-next" onClick={close}>Close</button>
              ) : (
                <>
                  {step > 0 && (
                    <button type="button" className="btn btn-ghost" onClick={() => { setError(''); setStep((s) => s - 1); }}>Back</button>
                  )}
                  {step > 0 && step < 3 && (
                    <button type="button" className="btn btn-red q-next" onClick={next}>
                      {step === 1 ? 'Next: The details' : 'Next: Contact info'}
                    </button>
                  )}
                  {step === 3 && (
                    <button type="button" className="btn btn-red q-next" onClick={send} disabled={sending}>
                      {sending ? 'Sending…' : 'Send for a quote'}
                    </button>
                  )}
                  {step === 0 && (
                    <a className="q-call" href={SHOP.phoneHref}>Rather talk? Call {SHOP.phoneDisplay}</a>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </QuoteContext.Provider>
  );
}
