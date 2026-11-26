# Campora

Campora is a responsive campus community platform for campus updates, peer study and materials sharing, food rescue, skills and mentorship, climate readiness, and campus resource tracking.

## Run locally

Requires Python 3.10 or later. Both services use only Python’s standard library. Start the frontend and backend API together:

```sh
python3 run_local.py
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The frontend runs on port 5173 and calls the separate API at `http://127.0.0.1:8000`. The API creates `data/campora.sqlite3` and `data/uploads/` on first start. It includes 54 original AI-written starter guides across 15 departments and 27 subjects, tagged by unit, while campus posts and readings start empty. Click **Explore the shared preview** to enter the shared demo account, or use **Create account** to register.

To run the services separately, start each in its own terminal:

```sh
python3 server.py
python3 frontend_server.py
```

Or use `docker compose up --build`; the frontend and API run in separate containers and the named volume keeps SQLite and uploads between restarts.

## Included features

- Responsive web frontend with separate Home, Campus Updates, Study & Reuse, Food Rescue, SkillBridge, CoolBlock, and CampusPulse dashboards.
- SQLite-backed accounts, signed-in sessions, campus-wide posts and study resources, pickup claims, saved opportunities, applications, resource requests, climate check-ins, and resource readings. Member posts appear to every signed-in account using the same server/database.
- Passwords stored as salted scrypt hashes. Session IDs are random, stored hashed in SQLite, and sent in `HttpOnly`, `SameSite=Lax` cookies.
- Study and resource posts support a public HTTP(S) link or an uploaded PDF, Office, text, JPG, or PNG file up to 10 MB. Uploaded files are served only to signed-in users.
- Hands-free browser voice input starts after sign-in and listens for the customizable wake name while Campora is open. On hearing the wake name alone, the assistant speaks an acknowledgement and listens for the request; it speaks voice-command results and routes add commands to the matching space. The browser may require microphone access once. Use the mic button to pause or resume, and change the wake name or recognition language in assistant settings. Voice recognition and speech playback depend on browser support and permission; the page must stay open.
- Study & reuse includes department, subject, and unit filters and has note metadata fields for member uploads. The starter guides are broad references; course names and unit order vary by institution.
- Clicking a study guide opens a generated PDF for that subject, organized by its available units and topic summaries.
- CoolBlock is a weather-only dashboard: enter a city, region, and/or country to view current conditions and a five-day forecast. The selected location is remembered in this browser.
- In local mode, weather comes through the Python backend. In Firebase mode, the browser requests Open-Meteo directly. No browser location permission is used. The dashboard links to Open-Meteo for attribution; its free API is for non-commercial use.
- Resource reading entry for energy, water, waste diversion, reusables, and rescued food. Local mode stores readings in SQLite; Firebase mode stores them in Firestore. Neither mode invents totals.
- No package installation is required.

## Firebase deployment

Campora is deployed at **[campora-campus-hub-26b6a2.web.app](https://campora-campus-hub-26b6a2.web.app)**. The Firebase project ID is `campora-campus-hub-26b6a2`.

The hosted app uses Firebase Hosting, Firebase Authentication, and Cloud Firestore. Email/Password and Anonymous sign-in are enabled. The default Standard Firestore database is in `asia-south1`; `firestore.rules` is deployed. `.firebaserc` selects this project for Firebase CLI commands. Local Python/SQLite mode remains available for development. The hosted app makes direct browser SDK calls and does not use Cloud Functions, Cloud Run, or Cloud Storage.

The Firebase project has no billing account linked. Keep it on the **Spark** plan and do not add billing or upgrade to Blaze. Spark includes no-cost quotas; Firestore has 1 GiB storage, 50,000 document reads/day, 20,000 writes/day, 20,000 deletes/day, and 10 GiB/month outbound transfer. Hosting includes 10 GB stored content and 360 MB/day transfer. See the current [Firebase pricing](https://firebase.google.com/pricing), [Firestore quotas](https://firebase.google.com/docs/firestore/quotas), and [Hosting limits](https://firebase.google.com/docs/hosting/usage-quotas-pricing) before expanding use. If a Spark quota is exceeded, a feature may pause until its quota resets. No billing account means the project cannot accrue paid usage charges.

To deploy future changes from a machine authorized on the Firebase project:

```sh
npx firebase-tools login
npx firebase-tools deploy --only hosting,firestore:rules,auth
```

The Firebase web config in `firebase-config.js` contains public client identifiers required by the browser app; it is not a server secret. Access is protected by `firestore.rules`: signed-in members can read shared campus records, and each member can edit or delete only records they created. The rules deploy replaces the Firestore rules in the console. Attachments in Firebase mode are stored as Firestore document data and capped at 450 KB; use a public link for larger files. Existing SQLite accounts are not transferred; users sign up again through Firebase Authentication. The 54 built-in starter guides are available to signed-in users without creating sample member uploads.

## API overview

- `GET /api/health`, `GET /api/session`, `GET /api/bootstrap`
- `GET /api/weather?location=...` for current conditions and a five-day forecast (signed-in session required)
- `GET /api/notes/{id}.pdf` for a subject's available unit and topic notes
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/demo`, `POST /api/auth/logout`
- `GET /api/search?q=...`, `POST /api/assistant`
- `GET/POST /api/updates`, `GET/POST /api/sharing`, `GET/POST /api/food`, `GET/POST /api/skills`
- `POST/DELETE /api/food/{id}/claim`, `PUT/DELETE /api/skills/{id}/save`
- `POST /api/sharing/{id}/request`, `POST /api/skills/{id}/apply`, `POST /api/climate/checkins`
- `POST /api/pulse/readings`, `GET /api/files/{id}`

Content listing and search endpoints require a signed-in session. The API accepts requests from its own origin and the configured frontend origins, with credentialed CORS for the local frontend.

## Configuration and production work

- `CAMPORA_HOST` defaults to `127.0.0.1`; `CAMPORA_PORT` defaults to `8000`.
- `CAMPORA_FRONTEND_HOST` defaults to `127.0.0.1`; `CAMPORA_FRONTEND_PORT` defaults to `5173`.
- `CAMPORA_PUBLIC_API_BASE` controls the API URL injected into the frontend’s `/config.js`; `CAMPORA_FRONTEND_ORIGINS` controls which frontend origins the API accepts.
- Set `CAMPORA_SECURE_COOKIES=1` when serving the app over HTTPS.
- The voice assistant uses the browser's speech recognition and local retrieval/routing logic. No hosted LLM, campus SSO, email verification, or campus meter connector is configured. Connect those services before using Campora as a production campus system.
- The AI-written starter guides are generic study aids and do not replace a college's official syllabus. Campus notices, climate locations, opportunities, and sustainability readings should be supplied from verified campus sources.
- For production, place the app behind HTTPS, add account recovery and email verification, configure backups and upload scanning, and review campus privacy, retention, and moderation rules.

The generated SQLite database and uploaded files are ignored by Git; back up `data/` if you need to preserve local user content.
