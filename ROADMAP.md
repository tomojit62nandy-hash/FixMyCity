# Fix My City development roadmap

Fix My City lets residents report civic problems, lets municipal teams manage their assigned work, and gives administrators a citywide view of service delivery. The college interview demo follows one report through every role using seeded accounts and local MongoDB.

## Phase 1 · Runnable civic reporting workflow

| Workstream | Deliverable | Acceptance check |
| --- | --- | --- |
| Environment | React with Vite and Tailwind CSS, Express, MongoDB, and deterministic demo data | A developer can install locked dependencies, launch the server, and sign in as each demo role. |
| Citizen | Register, create a complaint with a category and location, upload a photo, and view history and notifications | A new report survives refresh. The photo and exact location are available to the reporter and authorized staff. |
| Municipal authority | Department-specific queue and progress updates | A worker can start and resolve work assigned to their department. The API rejects another department’s update. |
| Administrator | Citywide overview, complaint search and filters, assignment, priority, and account management | An administrator can assign an open complaint, set priority, and manage citizen and department accounts. |
| Community | Browse summaries, support open reports from other residents, and view possible duplicates | A second citizen can vote once and see that vote on reload. A nearby duplicate prompts the reporter to review it before proceeding. |
| Integrations | Cloudinary photo adapter, Google Maps adapter, local map and storage, Sentry, and Playwright | The main workflow runs with no third-party keys. Local mode sends no requests to external services. |
| Verification | Production bundle, API and browser checks, and a pull request draft | Build and key role workflows pass. Setup instructions and the interview walkthrough are ready for review. |

## Phase 2 · Data and operations

1. Paginate busy queues and move search and dashboard aggregation into indexed server queries.
2. Add department response targets, escalation reminders, and downloadable operational reports.
3. Improve duplicate suggestions using text similarity and manual linking. Give administrators a way to review merges.
4. Add invitation and recovery flows for staff and expand the audit history.

## Phase 3 · Controlled pilot

1. Set up isolated test accounts for provider verification, including restricted Google Maps keys and authenticated Cloudinary delivery.
2. Establish data retention, accessibility review, incident response, database backups, and disaster recovery.
3. Validate a private-network deployment with a bundled MongoDB runtime or private MongoDB service. Connect external providers only if the environment permits them.
4. Request approval before any deployment or external release.
