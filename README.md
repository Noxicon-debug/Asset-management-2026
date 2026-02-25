# Integrated Business Management Suite

Self-hosted Next.js + Postgres app for fixed assets, consumables, packages, bookings, payments, customers, teams, and project workflow/storage.

## Local Run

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
- `APP_ENCRYPTION_KEY`
- `SYNC_WORKER_KEY`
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
