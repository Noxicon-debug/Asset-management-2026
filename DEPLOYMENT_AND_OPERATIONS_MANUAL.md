# Deployment and Operations Manual

Version: 1.0.0  
Last Updated: 2026-02-25  
Applies To: Integrated Business Management Suite (self-hosted, Docker Compose)

## 1. Purpose

This manual explains how to deploy, configure, operate, and troubleshoot the app in:
- standalone mode
- cloud hub mode
- on-prem edge mode (hybrid sync)

It also covers daily usage for multimedia operations from booking through project delivery.

## 2. System Overview

The application provides:
- Fixed Assets management
- Consumables management
- Packages management
- Booking Operations (lifecycle + participants + checklist + activity + external links)
- Projects workspace (pipeline, assets, deliveries, gallery)
- Customers and Payments
- Global settings (branding, appearance, localization, integrations, hybrid sync, security, retention)

Main runtime services:
- `web` (UI + API)
- `db` (Postgres)
- `sync` (background worker for booking provider sync + hybrid sync)

## 3. Prerequisites

Before deployment, ensure:
1. Docker and Docker Compose are installed.
2. Host can use required ports (`3000` for web).
3. Persistent storage is available for database, uploads, and NAS mount.
4. If using provider integrations, OAuth app credentials are prepared for Google and/or Microsoft.

## 4. Quick Deploy (Docker Compose)

From repo root:

```bash
cp .env.docker.example .env.docker
```

Edit `.env.docker` and set required values:
- `BETTER_AUTH_SECRET`
- `APP_ENCRYPTION_KEY`
- `SYNC_WORKER_KEY`
- `DATABASE_URL` (default compose value works for local compose DB)
- `NAS_ROOT_PATH` (default `/mnt/hybrid-nas/projects`)

Bring up stack:

```bash
docker compose up -d --build
```

Verify:

```bash
docker compose ps
docker compose logs --tail=200 web
docker compose logs --tail=200 sync
```

Open app:
- `http://localhost:3000`

## 5. Environment Variables

### 5.1 Required

- `DATABASE_URL`
- `BETTER_AUTH_SECRET`
- `APP_ENCRYPTION_KEY` (minimum 16 chars; 32+ recommended)
- `SYNC_WORKER_KEY`
- `NAS_ROOT_PATH`

### 5.2 Deployment and Hybrid

- `APP_DEPLOYMENT_MODE` = `standalone | cloud_hub | onprem_edge`
- `APP_INSTANCE_ID`
- `APP_INSTANCE_NAME`
- `HYBRID_SYNC_ENABLED`
- `HYBRID_SYNC_HUB_URL`
- `HYBRID_SYNC_INTERVAL_SECONDS`
- `HYBRID_SYNC_BATCH_SIZE`
- `HYBRID_SYNC_TIMEOUT_SECONDS`
- `HYBRID_SYNC_MAX_RETRIES`
- `HYBRID_SYNC_BACKOFF_SECONDS`
- `HYBRID_SYNC_PUSH_ENABLED`
- `HYBRID_SYNC_PULL_ENABLED`
- `HYBRID_SYNC_INCLUDE_SETTINGS`
- `HYBRID_SYNC_INCLUDE_SMALL_UPLOADS`
- `HYBRID_SYNC_SMALL_UPLOAD_MAX_MB`
- Optional bootstrap credentials:
  - `HYBRID_SYNC_PEER_NODE_ID`
  - `HYBRID_SYNC_EDGE_API_KEY`
  - `HYBRID_SYNC_CONNECTION_ENABLED`

### 5.3 Google OAuth

- `GOOGLE_OAUTH_CLIENT_ID`
- `GOOGLE_OAUTH_CLIENT_SECRET`
- Optional: `GOOGLE_OAUTH_REDIRECT_URI`
- `GOOGLE_CALENDAR_ID` (usually `primary`)

### 5.4 Microsoft OAuth

- `MS_TENANT_ID`
- `MS_CLIENT_ID`
- `MS_CLIENT_SECRET`
- Optional: `MS_OAUTH_REDIRECT_URI`
- `MS_ORGANIZER_USER_ID` (service-credential fallback paths)

### 5.5 Optional Service Credential Fallback

Google:
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- `GOOGLE_CALENDAR_ID`

Microsoft:
- `MS_TENANT_ID`
- `MS_CLIENT_ID`
- `MS_CLIENT_SECRET`
- `MS_ORGANIZER_USER_ID`

## 6. First Login and First Admin Setup

Important: there is no built-in default admin account.

1. For initial setup, set `APP_ALLOW_SELF_REGISTRATION=true`, restart the web app, and open `/login` from a restricted network.
2. Register your first user. Restore `APP_ALLOW_SELF_REGISTRATION=false` and restart the web app to close public registration.
3. Promote that user to admin role:

```bash
docker compose exec -T db psql -U postgres -d app_db -c "UPDATE \"user\" SET role='admin', updated_at=now() WHERE email='YOUR_EMAIL';"
```

4. Verify:

```bash
docker compose exec -T db psql -U postgres -d app_db -c "SELECT email, role FROM \"user\" ORDER BY created_at;"
```

5. Sign out and sign in again.

## 7. Persistence and Storage

Compose volumes:
- `db-data` -> Postgres data
- `uploads-data` -> `/app/public/uploads`
- `nas-data` -> `/mnt/hybrid-nas/projects`

For production NAS, replace named `nas-data` with a host path bind mount:

```yaml
volumes:
  - /path/on/host/nas/projects:/mnt/hybrid-nas/projects
```

## 8. NAS Model (Hybrid)

Deterministic folders are created per project:
- `{year}/{project_code}/raw`
- `{year}/{project_code}/selects`
- `{year}/{project_code}/edits`
- `{year}/{project_code}/delivery`
- `{year}/{project_code}/docs`

Rules:
- relative paths only are stored in API payloads
- path traversal is blocked
- registration endpoint validates file exists within configured NAS root
- direct upload endpoint allows small files for `doc` and `preview` asset types only

## 9. Settings Configuration (Admin)

Go to `/settings` and configure:

1. Branding
- app name, tagline, logo, favicon

2. Appearance
- theme mode, accent color, background mode/image/gradient, density, radius

3. Localization
- locale, timezone, date format

4. Integrations
- enable Google/Microsoft toggles
- booking sync interval
- connect/disconnect OAuth providers
- provider test actions

5. Project Storage
- NAS root path
- enable/disable project storage
- enable/disable small uploads
- upload size limits

6. Deployment and Hybrid Sync
- deployment mode
- instance identity
- sync interval/batch/timeout/retry settings
- push/pull toggles
- include settings/files toggles
- manual sync run
- edge credentials storage
- cloud peer registry and key rotation

7. Security and Access
- maintenance mode
- read-only mode
- maintenance banner

8. Data Retention and Health
- activity/conflict/tombstone retention days
- hybrid sync health indicators

## 10. Usage Manual (Operations)

Recommended business flow for multimedia teams:

1. Customers
- create customer records before booking

2. Fixed Assets
- add reusable equipment and quantities

3. Consumables
- add one-use or depleting stock

4. Packages
- create bundled service kits from inventory items

5. Bookings
- create booking for asset/package
- assign provider selection (`google`, `microsoft`, or both)
- manage lifecycle:
  - `draft -> confirmed -> in_progress -> completed`
  - cancellation allowed from non-terminal states
- maintain participants, checklist, and activity timeline

6. Projects
- one booking maps to one project
- statuses:
  - `yet_to_start`
  - `pending`
  - `completed`
  - `cancelled`
- workflow stages:
  1. `booking_confirmed`
  2. `pre_production`
  3. `shoot_production`
  4. `ingest_backup`
  5. `editing_post`
  6. `internal_review`
  7. `client_review`
  8. `final_delivery`
  9. `closure`
- stage and completion rules:
  - required tasks gate stage completion
  - final delivery requires at least one delivery record
  - closure marks project completed

7. Project Gallery
- shows all projects with statuses and preview card
- preview image loads for previewable image assets
- NAS link is shown when NAS path is available

8. Deliveries
- create delivery versions
- track client states:
  - `sent`
  - `under_review`
  - `revision_requested`
  - `approved`

9. Payments
- create and manage payment records linked to bookings/customers

## 11. OAuth Integration Setup

### 11.1 Google

Set callback URI in Google Cloud OAuth app:
- `https://YOUR_DOMAIN/api/integrations/google/callback`
- local dev: `http://localhost:3000/api/integrations/google/callback`

Then in app settings:
1. Enable Google Calendar toggle.
2. Click Connect.
3. Complete consent.
4. Confirm connected account appears.

### 11.2 Microsoft

Set callback URI in Azure app registration:
- `https://YOUR_DOMAIN/api/integrations/microsoft/callback`
- local dev: `http://localhost:3000/api/integrations/microsoft/callback`

Then in app settings:
1. Enable Microsoft Teams toggle.
2. Click Connect.
3. Complete consent.
4. Confirm connected account appears.

## 12. Hybrid Cloud/On-Prem Sync Runbook

### 12.1 Cloud Hub Setup

1. Deploy hub with:
- `APP_DEPLOYMENT_MODE=cloud_hub`
- `HYBRID_SYNC_ENABLED=true`
- stable `APP_INSTANCE_ID`

2. In `/settings`, create trusted peers in Cloud Hub Peer Registry.
3. Copy issued API key for each edge.

### 12.2 Edge Setup

1. Deploy edge with:
- `APP_DEPLOYMENT_MODE=onprem_edge`
- `HYBRID_SYNC_ENABLED=true`
- `HYBRID_SYNC_HUB_URL=https://cloud-host`
- unique `APP_INSTANCE_ID`

2. In edge `/settings`:
- set hub URL
- set cloud peer node id
- set cloud-issued API key
- save credentials

3. Enable push/pull and run manual sync once.

### 12.3 Conflict Policy

- last-write-wins by `updated_at`
- if timestamps tie, cloud version wins
- conflict rows are logged for audit

### 12.4 Security Model

- HMAC request signing for cloud machine endpoints
- nonce + timestamp replay protection
- edge API key encrypted at rest
- raw keys are not returned in normal settings responses

### 12.5 Scope and Exclusions

Replicated:
- core business tables
- project and booking operational data
- non-sensitive global settings
- small uploaded files + metadata

Not replicated:
- auth sessions
- provider token secrets
- raw sync credentials

## 13. Worker Operations

Background worker command:

```bash
npm run sync:worker
```

In compose, this runs in the `sync` container.

Worker behavior:
- booking provider sync loop
- hybrid sync loop
- interval is read from settings with a floor of 10 seconds

## 14. Maintenance Tasks

### 14.1 Start/Stop/Restart

```bash
docker compose up -d
docker compose down
docker compose restart web sync
```

### 14.2 Update Deployment

```bash
docker compose down
docker compose up -d --build
```

### 14.3 Logs

```bash
docker compose logs -f web
docker compose logs -f sync
docker compose logs -f db
```

### 14.4 Database Backup

```bash
docker compose exec -T db pg_dump -U postgres app_db > backup.sql
```

### 14.5 Database Restore

```bash
cat backup.sql | docker compose exec -T db psql -U postgres -d app_db
```

## 15. Troubleshooting Guide

### 15.1 Cannot Login After Register

Checklist:
1. Confirm user exists in `user` table.
2. Confirm credentials are correct.
3. For admin operations, confirm role is `admin`.

### 15.2 Cannot Save Data

Possible causes:
- read-only mode enabled
- maintenance mode enabled
- insufficient role

### 15.3 OAuth Connect Fails

Checklist:
1. Verify client id/secret env vars.
2. Verify callback URL exactly matches provider config.
3. Restart services after env changes.
4. Confirm integration toggles are enabled in settings.

### 15.4 Project Gallery Not Showing Preview

Checklist:
1. Confirm project has assets.
2. Confirm asset is image type or previewable extension.
3. Confirm NAS path exists and is readable in container.
4. Confirm file size is within preview limit.

### 15.5 Hybrid Sync Fails

Checklist:
1. `sync` service is running.
2. `SYNC_WORKER_KEY` matches service config.
3. Hub URL is reachable from edge.
4. Peer node id and API key are correct.
5. Peer is enabled on hub.
6. Instance mode is correct (`cloud_hub` on hub, `onprem_edge` on edge).

## 16. Security Recommendations

1. Use strong random secrets for all key env vars.
2. Restrict admin account access and rotate credentials periodically.
3. Use TLS termination in production.
4. Protect backup files and sync credentials.
5. Keep Docker host and base images patched.

## 17. Version History

### 1.0.0 (2026-02-25)
- Initial formal deployment and operations manual
- Includes standalone and hybrid deployment guidance
- Includes OAuth, NAS, workflow, sync, and troubleshooting runbooks
