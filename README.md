# Udvexa

Website, admin dashboard and REST API for Udvexa. Built with MongoDB, Express, React, Node and TypeScript.

The repository is organized into two independent applications:

- `frontend/` — React website, student dashboard and admin dashboard
- `backend/` — Express API, MongoDB models, seed data, scripts and API docs

## Start it on your computer

You need [Node.js](https://nodejs.org) 20 or newer. Nothing else has to be installed.

### 1. Install dependencies independently

```powershell
cd backend
npm install

cd ..\frontend
npm install
```

### 2. Run the backend (database + API)

In `backend/`:

```powershell
npm run dev
```

This creates `backend/.env` on first run, starts the local MongoDB (when `MONGODB_URI` points to `127.0.0.1:27018`), and starts the API server on port `5000`.
You can also run them separately (`npm run dev:db` and `npm run dev:api`), or put a MongoDB Atlas address in `backend/.env` (`MONGODB_URI`) and run `npm run dev`.

The first start creates `backend/.env`, downloads MongoDB (about 740 MB, once) and fills the database with starting content.
**Your admin email and password are in `backend/.env`**, under `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Change the password from *My account* after logging in.

If MongoDB will not start on Windows, install Microsoft's [Visual C++ runtime](https://aka.ms/vs/17/release/vc_redist.x64.exe), or use a MongoDB Atlas address in `MONGODB_URI`.

### 3. Run the frontend

In `frontend/`:

```powershell
npm run dev
```

| What | Address |
| --- | --- |
| Website | http://localhost:5173 |
| Student dashboard | http://localhost:5173/dashboard |
| Admin login | http://localhost:5173/admin/login |
| Admin dashboard | http://localhost:5173/admin |
| API documentation | http://localhost:5000/api/docs |

## Folder structure

```text
frontend/
  src/        admin, api, components, config, context, hooks, layouts, pages, seo, services, shared, utils
  public/     brand logos, images, icons, robots.txt, _redirects
  scripts/    prerender-meta.mjs (SEO metadata & sitemap generation)

backend/
  src/        config, docs, middleware, modules, routes, seed, services, shared, utils
  tests/      end-to-end API tests
  scripts/    setup.mjs, dev-db.mjs, preview.mjs, share.mjs
  docs/       API_DOCUMENTATION.md
```

Open `udvexa.code-workspace` in VS Code (`File → Open Workspace from File`) to see Frontend and Backend as separate folders in the sidebar.

## Commands

### Backend (`cd backend`)

| Command | What it does |
| --- | --- |
| `npm run setup` | Create `backend/.env` with random secrets (never overwrites an existing `.env`) |
| `npm run dev:db` | Start local MongoDB on port 27018 |
| `npm run dev` | Create `.env` if missing and start local MongoDB (if port 27018) + API server |
| `npm run dev:api` | Create `.env` if missing and start only the API server with watch mode |
| `npm run dev:all` | Start local MongoDB and API together |
| `npm test` | Run API tests (local database must be running) |
| `npm run typecheck` | Typecheck backend TypeScript |
| `npm run build` | Bundle server and seed script to `backend/dist/` |
| `npm start` | Start production API server (`node dist/server.js`) |
| `npm run seed` | Fill any empty collections (never overwrites your edits) |
| `npm run preview:link` | Start public preview server + Cloudflare tunnel |

### Frontend (`cd frontend`)

| Command | What it does |
| --- | --- |
| `npm run dev` | Start Vite dev server on port 5173 (proxies `/api` to `http://localhost:5000`) |
| `npm run typecheck` | Typecheck frontend TypeScript |
| `npm run build` | Typecheck, build production bundle to `frontend/dist/`, and prerender meta/sitemap |
| `npm run preview` | Preview the built frontend |

## Before launch

1. **Content.** In the admin dashboard, replace the demo testimonials and results, add faculty, and set your phone and WhatsApp number under *Website content*. Check every course's duration and learning modes: they are sensible starting values, not confirmed facts.
2. **Legal pages.** The privacy policy and terms are drafts. Have them reviewed.
3. **Database.** Create a MongoDB Atlas cluster and set `MONGODB_URI` in `backend/.env`.
4. **Images.** Add Cloudinary keys in `backend/.env`.
5. **Email.** Add SMTP details in `backend/.env`. Until then, password-reset and enquiry emails are only printed in the API console.
6. **Optional Integrations (Payments, SMS & Streaming).** Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SMS_API_KEY`, and live streaming credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_IVS_CHANNEL_ARN`, `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`) in `backend/.env` when enabling those external providers. Uploaded videos are stored under `backend/.uploads/` when using local resumable chunk upload.

## Putting it online

**API** (Render, Railway or any Node host — root directory `backend/`): build with `npm install && npm run build`, start with `npm start`. Set everything in `backend/.env.example` except `API_PORT`, with `NODE_ENV=production`, `TRUST_PROXY=1`, `WEB_URL=https://www.udvexa.com` and `WEB_ORIGINS=https://www.udvexa.com`. Run `npm run start:seed` once.

**Website** (Vercel, Netlify or any static host — root directory `frontend/`): set `VITE_API_URL=https://api.udvexa.com/api/v1`, build with `npm install && npm run build`, publish `frontend/dist`. Rebuild after adding courses or articles to refresh the sitemap.

Host the API on `api.udvexa.com`, and redirect `udvexa.in` to `udvexa.com`. The login cookie is only shared within one domain, so logging in from `.in` would not work.

## Adding the mobile app

If you add a React Native mobile app later, you can reuse the validation schemas and types from `src/shared/index.ts`. Send `X-Client: mobile` with auth requests to receive the refresh token in the response, and store it in secure device storage. See [backend/docs/API_DOCUMENTATION.md](backend/docs/API_DOCUMENTATION.md).

New features (tests, payments, live classes) each become a folder in `backend/src/modules`, mounted in `backend/src/routes/v1.ts`.

## Replacing photos, logo and demo content

- **Course cards and brochures**: in Admin, open Courses and edit a course. The "Course card" group holds the target year, badge, dates, timings and the brochure PDF (stored in MongoDB, up to 10 MB). Untick the demo boxes once the real fees and dates are in.
- **Goal cards**: photos are under `goals` in `frontend/src/config/images.ts`; colours and wording are in `frontend/src/config/goals.ts`.
- **Enrol Now requests** appear in Admin, Enquiries, with the type Enrolment. No payment is taken.
- **Photos:** every dummy photo is listed in `frontend/src/config/images.ts`. Put your own in `frontend/public/images` and change the matching line. A photo added to a course, category or teacher in the admin dashboard takes priority. The dummy photos load from Unsplash, so they need an internet connection.
- **Logo:** the files are in `frontend/public/brand` (full, with tagline, white, and icon only).
- **Course fees, syllabus, batches and timings:** Admin > Courses > edit a course. Untick "Mark fee as demo" and "Mark timings as demo" once the details are real.
- **Teachers:** Admin > Faculty profiles. Edit the demo profiles, add a photo, and untick "Mark as demo content".
