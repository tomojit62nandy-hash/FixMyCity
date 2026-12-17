# Fix My City

Fix My City is a MERN project for reporting and tracking civic issues. Residents submit reports, administrators assign them, and municipal staff update progress. Residents can follow status changes and read notifications as they arrive.

## Start locally

Requires Node.js 22.12 or newer. These commands were designed for Windows PowerShell and also run in a standard shell.

```powershell
npm ci
npm run setup:db
npm run dev
```

Open [Fix My City on localhost](http://127.0.0.1:5173) and choose **Citizen**, **Administrator**, or **Municipal staff** on the sign-in screen. The municipal demo account represents the Roads & Infrastructure department. For a full demo, open each role in a separate browser profile or use the regular window and sign out between roles.

`npm ci` and `npm run setup:db` are one-time downloads. If MongoDB is already running, configure `MONGODB_URI` instead of downloading a binary. Add `DEMO_MODE=true` to seed demo accounts with that database. The Express server binds to loopback in demo mode.

For a production-style local run, use `npm run build` and then `npm start`. The API and built frontend share one port. Reports, sessions, and local photos persist in the ignored `.data` directory. For a different host or operating system, prepare npm dependencies and the MongoDB runtime for that platform before transferring the app into a private environment.

If the bundled MongoDB process stops unexpectedly, the app attempts to restart it using the same database files. Check `/api/health` to confirm both the API and database are available.

## What each role can do

| Role | Features |
| --- | --- |
| Citizen | Register, create reports with optional photos and map pins, search report history, follow a status timeline, and read notifications. Browse community summaries and support open reports from other residents. |
| Municipal staff | View reports assigned to their department, start work, resolve or reopen a complaint, and add a note for the citizen. |
| Administrator | View citywide counts and category charts, filter all complaints, assign departments, set priority, and manage user roles and activation. |

Duplicate checks compare open complaints of the same category within 200 metres when a pin is provided. Without a pin, the check matches the normalized location label. The user may review the suggested report or confirm a separate submission. The community listing shows report titles and the entered location label. It omits the exact pin, attached photo, description, and reporter identity from other residents’ views.

Select **Enable live location** in the dashboard or **Use my location** on the report form and allow browser access. The dashboard shows the device’s current coordinates and a new report follows that location until you move, edit, or clear the pin manually. A pin is sufficient to submit a report, with a landmark optional. Browser location requires HTTPS or localhost.

## Integration settings

Copy [the example environment file](.env.example) to `.env` only when you need to change defaults. Server-side credentials belong in `.env` or private environment settings. The application works with no external API credentials and no public internet traffic after setup.

| Integration | Local behavior | Opt-in configuration |
| --- | --- | --- |
| MongoDB | Real MongoDB, using a locally cached binary and persistent WiredTiger storage | Set `MONGODB_URI` for a MongoDB service, or `MONGOMS_SYSTEM_BINARY` for an installed binary. |
| Cloudinary | Express stores and serves photo bytes from MongoDB with the same report permissions | Set `ENABLE_EXTERNAL_SERVICES=true` and the three Cloudinary variables. New uploads use authenticated delivery. The server checks report access before retrieving an image. |
| Google Maps | Leaflet draws a schematic of Kolkata from bundled coordinates. Users can enter a landmark or provide coordinates manually. | Supply a browser-scoped key restricted to approved origins and the Maps JavaScript API. Provide a Google Maps map ID for advanced markers. |
| Sentry | The app runs without sending telemetry. | Enable external services and set the relevant DSNs. The app omits request and user payloads from Sentry events. Browser DSNs are public project identifiers. |
| Playwright | Browser tests use seeded records on loopback and assert that the workflow makes zero external requests. | Install Chromium with `npx playwright install chromium`, or set `PLAYWRIGHT_CHANNEL=chrome` to use an existing Chrome install. |

For owner-managed environments, use a separate database and set `DEMO_MODE=false`, a strong `JWT_SECRET`, and the initial `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Set `COOKIE_SECURE=true` when serving through HTTPS.

## Verification

```powershell
npm test
npm run build
npm run test:e2e
```

To use Chrome already installed on Windows:

```powershell
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm run test:e2e
```

Tests create separate databases and leave the regular demo data intact. Set `TEST_MONGODB_URI` to run them against a dedicated MongoDB instance. The browser report is written to the ignored `playwright-report` directory.

The browser suite covers login, registration, role dashboards, report and photo submission, location capture and manual fallback, complaint assignment and resolution, inbox updates, community voting and duplicates, account management, mobile navigation, and the page-not-found flow. The browser location checks use simulated coordinates and verify the exact point saved by the API.

## Source guide

| Path | Responsibility |
| --- | --- |
| [src/main.jsx](src/main.jsx) | React Router, sign-in UI, dashboard navigation, and protected routes |
| [src/session.jsx](src/session.jsx) | Session state and Socket.IO subscriptions |
| [src/pages.jsx](src/pages.jsx) | Dashboards, search, community reports, user administration, and notifications |
| [src/report.jsx](src/report.jsx) | Controlled reporting form, file upload, progress history, and assignment controls |
| [server/auth.js](server/auth.js) | Registration, password hashing, JWT sessions, role checks, and user management |
| [server/complaints.js](server/complaints.js) | Complaint REST API, upload validation, duplicate suggestions, and status transitions |
| [server/integrations.js](server/integrations.js) | Optional provider configuration and photo adapters |
| [tests](tests) | API and browser coverage |

Read the [development roadmap](ROADMAP.md), [interview guide](INTERVIEW.md), and [pull request draft](PR.md).
