# DNA Motor Works website — setup

This is the new site (Next.js). It replaces the old Vite files (`index.html`,
`index.js`, `index.css`, `firebase.js`) and keeps the same Netlify site and link:
https://dna-motor-works.netlify.app

What's in this version:

- Metallic homepage with the redrawn vintage logo centered in the header
- **Get a Quote** drawer: side drawer on desktop, bottom sheet on phones
- Requests are saved in Firestore (`quotes` collection) with up to 3 photos, and the
  shop gets an email for each one with the photos attached
- Google reviews (rating, count and 5 reviews) scrolling in metallic cards
- Map, hours, Get Directions, and a Call · Get Quote · Directions bar on phones
- Spam protection (hidden trap field, timing check, 5 requests per hour per device)
- Business details for Google search (address, hours, phone)
- **Admin page** at `/admin`: overview, quotes inbox, calendar and customers

**Everything runs on free plans** (Firebase Spark, Netlify, Resend). No credit card needed.

---

## 1. Run it on your computer

You need **Node.js 20 or newer** (nodejs.org, LTS version).

1. Put these files in your `Auto_Shop` folder (see "Replacing the old files" below).
2. Open the folder in VS Code and open a terminal (Terminal → New Terminal).
3. Install everything:
   ```bash
   npm install
   ```
4. Copy `.env.example` to a new file named `.env.local` and fill in the values
   (steps 2, 3 and 5 below explain where each one comes from).
5. Start the site:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000.

The page works without any settings, but sending a quote request shows an error until
the Firebase key is added (step 2).

Before you push, always check that it builds:

```bash
npm run build
```

## 2. Firebase (saving requests and photos)

Project: **auto-shop-v2**.

1. **Service account key.** Firebase console → ⚙️ Project settings → **Service accounts**
   → **Generate new private key**. A `.json` file downloads.
   Paste its whole contents as one line into `FIREBASE_SERVICE_ACCOUNT`, inside single
   quotes in `.env.local`. Keep this file private: never put it in GitHub.
2. **Firestore** should already be on (the old form used it). Requests go into a new
   collection named `quotes`.
3. **Photos need no extra setup.** The form shrinks each photo to about 150 KB and saves
   it in Firestore (`quote_photos` collection), which is included in the free plan.
   Firebase **Storage is not used**, so you don't need the Blaze plan.
4. **Lock the database.** Firestore → **Rules**: paste the contents of `firestore.rules`
   and Publish. Do this when the new site goes live. The old form writes straight from
   the browser and stops working once the rules are locked.

## 3. Alert emails (Resend)

1. Sign up at https://resend.com **with eltondede@yahoo.com**. Without your own domain,
   Resend only delivers to the email you signed up with.
2. API Keys → Create API key → put it in `RESEND_API_KEY`.
3. `ALERT_EMAIL=eltondede@yahoo.com`

Each email has **Text customer** and **Call customer** buttons that work from your phone,
and any photos the customer added are attached.
If you buy a domain later, verify it in Resend and alerts can go to more addresses.

## 4. Google reviews

Change the rating, review count and reviews on the admin page: **Reviews** tab. Changes
go live right away, no code or push needed. Copy reviews word for word from Google.
They are saved in Firestore (`site/reviews`). Until you save something there, the site
shows the starting list in `lib/reviews.ts`.

**Optional, not free:** the site can load reviews live from Google instead. That needs
a Google Cloud billing account (credit card) for the Places API. If you ever want it:
enable **Places API (New)** in Google Cloud, create an API key restricted to it, find
your Place ID at
https://developers.google.com/maps/documentation/places/web-service/place-id, and set
`GOOGLE_PLACES_API_KEY` and `GOOGLE_PLACE_ID`. Nothing else changes.

## 5. Admin page (`/admin`)

Only these two accounts can sign in: **eltondede@yahoo.com** (owner) and
**dedeelton@gmail.com** (developer). To change the list, set `ADMIN_EMAILS`
(comma-separated).

1. **Turn on sign-in.** Firebase console → Build → **Authentication** → Get started →
   **Sign-in method** → enable **Email/Password** → Save.
2. **Create the two accounts.** Authentication → **Users** → **Add user**: add
   eltondede@yahoo.com and dedeelton@gmail.com, each with a strong password.
3. **Stop anyone else signing up.** Authentication → **Settings** → **User actions** →
   uncheck **Enable create (sign-up)** → Save.
4. **Allowed websites.** Authentication → Settings → **Authorized domains**: make sure
   `localhost` and `dna-motor-works.netlify.app` are listed (add the second one).
5. **Web API key.** ⚙️ Project settings → **General** → Your apps → the web app's config →
   copy `apiKey` into `.env.local` as `NEXT_PUBLIC_FIREBASE_API_KEY=...`
   (it's the same value as the old `VITE_FIREBASE_API_KEY`). This key is public by
   design; access is controlled by the sign-in and the server checks.
6. Restart `npm run dev` and open http://localhost:3000/admin.

Forgot a password? Type the email on the sign-in screen and choose **Forgot password?**

**What's on it**

- **Overview:** new requests, open quotes, quotes won this month and their total, and
  today's appointments with Call / Text / Done buttons.
- **Quotes:** every request, filtered by Open / New / Won / Completed / Lost. Each one has
  **Text** and **Call** buttons (your phone opens with the message filled in), status
  steps New → Contacted → Quoted → Won → Completed (or Lost with a reason), a price with
  a short note, photos, private notes, and a history of who changed what and when.
- **Calendar:** a week grid (days across, times down, 6 AM–9 PM; shop hours shaded
  lighter). Phones show one day at a time.
  - **Book a time span:** tap a start time, then an end time. With a mouse you can also
    drag down. The booking form opens with those times; fine-tune to 15 minutes there.
  - **Move or resize:** drag a booking to another time or day, or drag its bottom edge to
    change the length. On a phone, press and hold the booking for a moment first.
  - **Tap a booking** to text a confirmation, call, edit, mark done or cancel.
  - Jobs can overlap freely; each day shows how many jobs and the most at once.
  - Jobs can run over several days. **Block day** under each date closes it.
- **Customers:** customer cards, A–Z (or Most recent). **+ Customer** for calls and walk-ins.
  Each card has a main and second phone, email, address, tags (VIP, Fleet, Slow payer or
  your own), cars with **plate and VIN**, notes, and their requests and visits.
  - Search by name, any phone (including old numbers), plate, VIN or tag.
  - **Changing a phone number** keeps the old one under “Previous numbers”, so the
    history stays and website requests from the old number still land on the card.
    If a number is already on another card, you can move that card's history over.
  - **Archive** hides a customer but keeps everything (they come back automatically if
    they send a new request). **Delete forever** removes them and all their requests,
    photos and appointments, for privacy requests.

The first time the admin page opens after this update, existing requests and
appointments are linked to customer cards automatically (made from their phone numbers).

Customer photos are deleted automatically 90 days after a job is marked completed
(checked whenever the Overview opens). The admin page is hidden from Google.

## 6. Netlify

In Netlify → **Site configuration**:

1. **Environment variables:** add every value from your `.env.local`
   (`FIREBASE_SERVICE_ACCOUNT`, `RESEND_API_KEY`, `ALERT_EMAIL`, `SITE_URL`,
   `NEXT_PUBLIC_FIREBASE_API_KEY`).
   The old `VITE_FIREBASE_...` values are no longer used and can be deleted.
2. **Build & deploy → Build settings:** clear the old **Publish directory** (`dist`)
   and **Build command** fields. The `netlify.toml` file in the project sets them.

## 7. Going live

```bash
git tag v1-original          # bookmark the old site so you can always go back
git push origin v1-original
git add -A
git commit -m "New metallic site with quote drawer, Google reviews and admin page"
git push origin main
```

Netlify rebuilds in a minute or two. If a build fails, Netlify keeps the old site
online. Check the error under **Deploys**, fix it and push again.

## Replacing the old files

Unzip into your `Auto_Shop` folder (keep the hidden `.git` folder). Then delete
the old files that are no longer used:

- `index.html`, `index.js`, `index.css`, `firebase.js`
- `DNA-icon.png`, `garage.png` (new versions are in `public/`)
- the old `node_modules` folder (run `npm install` again afterwards)

`package-lock.json` in the zip replaces the old one.

`node_modules` was committed to GitHub before. The new `.gitignore` keeps it out,
and `git add -A` will record it as deleted.

## Where to change things

| What | File |
|---|---|
| Phone, address, hours, reply promise | `lib/shop-info.ts` |
| Quote choices (services, symptoms) | `lib/quote-options.ts` |
| Google rating, count and reviews | Admin page → Reviews |
| Page text and sections | `app/page.tsx` |
| Colors and styles | `app/globals.css` |
| Logo | `components/Logo.tsx` (PNG copy: `public/logo.png`) |
| Quote steps, ready-made tags | `lib/admin-types.ts` |
| Calendar hours shown, drag snapping | top of `components/admin/CalendarScreen.tsx` |
| Admin screens | `components/admin/` |
| Text message wording | `components/admin/shared.tsx` |
