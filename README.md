# Integrated Business Management Suite

Self-hosted Next.js + Postgres app for fixed assets, consumables, packages, bookings, payments, customers, teams, and project workflow/storage.

## Local Run

Keep local configuration in an ignored `.env` file. Set `DATABASE_URL` and a random `BETTER_AUTH_SECRET` of at least 32 characters. Set `BETTER_AUTH_URL` to the local app origin when it differs from the request origin.

1. Install dependencies:
```bash
npm install
```
2. Start development:
```bash
npm run dev
```
3. Open [http://localhost:3000](http://localhost:3000).

## Docker Run

1. Copy env template:
```bash
cp .env.docker.example .env.docker
```
2. Set required keys in `.env.docker`:
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL` (the public HTTPS origin of this deployment)
- `POSTGRES_PASSWORD` and the matching `DATABASE_URL` for `postgres@db:5432/app_db`
- `APP_ENCRYPTION_KEY`
- `SYNC_WORKER_KEY`

Public account registration is disabled by default. For initial setup, temporarily set `APP_ALLOW_SELF_REGISTRATION=true`, register the initial user, then turn registration off and follow the first admin setup in the deployment manual. Existing admins can create additional accounts from Users.

If an existing deployment used the previously tracked `.env`, rotate the authentication secret and any deployed credentials from that file. Revoke existing sessions during the rotation. Older Git revisions still contain the file.

For an existing Docker database, change the password in PostgreSQL itself before updating `DATABASE_URL`. Changing `POSTGRES_PASSWORD` alone only affects initial database setup.
3. Start stack:
```bash
docker compose up -d --build
```

Services:
- `web`: app API + UI
- `db`: Postgres
- `sync`: background worker (booking provider sync + hybrid sync loop)

Persistent volumes:
- `db-data`: database
- `uploads-data`: `/app/public/uploads`
- `nas-data`: `/mnt/hybrid-nas/projects`

## Hybrid Cloud/On-Prem Modes

Set mode with env + Settings UI:
- `APP_DEPLOYMENT_MODE=cloud_hub` for cloud hub
- `APP_DEPLOYMENT_MODE=onprem_edge` for edge
- `APP_DEPLOYMENT_MODE=standalone` for standalone

Optional bootstrap envs (applied during DB bootstrap):
- `APP_INSTANCE_ID`, `APP_INSTANCE_NAME`
- `HYBRID_SYNC_*` runtime knobs
- `HYBRID_SYNC_HUB_URL`
- `HYBRID_SYNC_PEER_NODE_ID`, `HYBRID_SYNC_EDGE_API_KEY`, `HYBRID_SYNC_CONNECTION_ENABLED`

### Pairing Flow

1. Bring up cloud hub instance (`cloud_hub`).
2. In hub Settings, create a peer in **Cloud Hub Peer Registry** and copy the issued API key.
3. On edge (`onprem_edge`), set hub URL, cloud peer node id, and API key in **Edge Credential Setup**.
4. Enable hybrid sync and run **Run Hybrid Sync** or wait for worker interval.

Conflict policy:
- Last-write-wins by `updated_at`
- If timestamps tie, cloud version wins
- Conflicts are logged in `hybrid_sync_conflicts`

## Settings API Split

- `GET /api/settings`: public-safe settings only (no secrets/infra credentials)
- `GET /api/settings/admin`: authenticated full settings view
- `PUT /api/settings/admin`: admin update
- `POST /api/settings/admin/credentials`: admin write-only edge credential update

## Sync APIs

Admin:
- `GET /api/hybrid-sync/status`
- `POST /api/hybrid-sync/run`
- `GET/POST /api/hybrid-sync/peers`
- `PUT /api/hybrid-sync/peers/:peerId`
- `POST /api/hybrid-sync/peers/:peerId/rotate-key`

Machine endpoints (cloud side):
- `POST /api/hybrid-sync/cloud/push`
- `GET /api/hybrid-sync/cloud/pull`
- `GET /api/hybrid-sync/cloud/files/:fileId`

## Notes

- Auth/session secrets and integration token secrets are not replicated.
- Large media remains NAS-managed; hybrid app sync handles metadata + small uploads.
- Worker interval floor is 10 seconds.
