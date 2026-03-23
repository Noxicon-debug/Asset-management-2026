import { Pool } from "pg";
import { createCipheriv, createHash, randomBytes } from "crypto";

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.log("DATABASE_URL is not set. Skipping database bootstrap.");
  process.exit(0);
}

const CIPHER_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const NODE_ID_REGEX = /^[a-zA-Z0-9_.:-]{2,80}$/;
const ALLOWED_DEPLOYMENT_MODES = new Set(["standalone", "cloud_hub", "onprem_edge"]);

const parseBooleanEnv = (value) => {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return null;
};

const sanitizeNodeId = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!NODE_ID_REGEX.test(trimmed)) return null;
  return trimmed;
};

const sanitizeUrl = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
};

const sanitizeAbsolutePath = (value) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\/{2,}/g, "/");
  if (!trimmed.startsWith("/")) return null;
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, "") : trimmed;
};

const normalizeInt = (value, min, max) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.min(max, Math.max(min, Math.round(numeric)));
};

const getBootstrapEncryptionKey = () => {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw || raw.trim().length < 16) return null;
  return createHash("sha256").update(raw).digest();
};

const encryptSecretForBootstrap = (plaintext) => {
  const key = getBootstrapEncryptionKey();
  if (!key) return null;
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(CIPHER_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
};

const statements = [
  `
  CREATE EXTENSION IF NOT EXISTS "pgcrypto";
  `,
  `
  CREATE TABLE IF NOT EXISTS "user" (
    "id" text PRIMARY KEY,
    "name" text NOT NULL,
    "email" text NOT NULL UNIQUE,
    "email_verified" boolean NOT NULL DEFAULT false,
    "image" text,
    "role" text NOT NULL DEFAULT 'user',
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "session" (
    "id" text PRIMARY KEY,
    "expires_at" timestamp NOT NULL,
    "token" text NOT NULL UNIQUE,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now(),
    "ip_address" text,
    "user_agent" text,
    "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "account" (
    "id" text PRIMARY KEY,
    "account_id" text NOT NULL,
    "provider_id" text NOT NULL,
    "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "access_token" text,
    "refresh_token" text,
    "id_token" text,
    "access_token_expires_at" timestamp,
    "refresh_token_expires_at" timestamp,
    "scope" text,
    "password" text,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "verification" (
    "id" text PRIMARY KEY,
    "identifier" text NOT NULL,
    "value" text NOT NULL,
    "expires_at" timestamp NOT NULL,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "app_settings" (
    "id" integer PRIMARY KEY,
    "sync_uuid" text NOT NULL DEFAULT gen_random_uuid()::text UNIQUE,
    "app_name" text NOT NULL DEFAULT 'Inventory System',
    "app_tagline" text NOT NULL DEFAULT 'Manage inventory, bookings, and payments',
    "logo_url" text,
    "favicon_url" text,
    "theme_mode" text NOT NULL DEFAULT 'system',
    "accent_color" text NOT NULL DEFAULT '#22a06b',
    "background_mode" text NOT NULL DEFAULT 'image',
    "background_image_url" text,
    "background_gradient_from" text NOT NULL DEFAULT '#22a06b',
    "background_gradient_to" text NOT NULL DEFAULT '#000000',
    "background_overlay_opacity" integer NOT NULL DEFAULT 10,
    "density" text NOT NULL DEFAULT 'comfortable',
    "radius" text NOT NULL DEFAULT 'md',
    "locale" text NOT NULL DEFAULT 'en-US',
    "timezone" text NOT NULL DEFAULT 'UTC',
    "date_format" text NOT NULL DEFAULT 'yyyy-MM-dd',
    "finance_currency_code" text NOT NULL DEFAULT 'PGK',
    "enable_google_calendar" boolean NOT NULL DEFAULT false,
    "enable_microsoft_teams" boolean NOT NULL DEFAULT false,
    "booking_sync_interval_seconds" integer NOT NULL DEFAULT 60,
    "nas_root_path" text NOT NULL DEFAULT '/mnt/hybrid-nas/projects',
    "enable_project_storage" boolean NOT NULL DEFAULT true,
    "allow_small_file_uploads" boolean NOT NULL DEFAULT true,
    "small_upload_max_mb" integer NOT NULL DEFAULT 50,
    "deployment_mode" text NOT NULL DEFAULT 'standalone',
    "instance_id" text NOT NULL DEFAULT 'local-instance',
    "instance_name" text NOT NULL DEFAULT 'Local Instance',
    "hybrid_sync_enabled" boolean NOT NULL DEFAULT false,
    "hybrid_sync_hub_url" text,
    "hybrid_sync_interval_seconds" integer NOT NULL DEFAULT 60,
    "hybrid_sync_batch_size" integer NOT NULL DEFAULT 200,
    "hybrid_sync_timeout_seconds" integer NOT NULL DEFAULT 15,
    "hybrid_sync_max_retries" integer NOT NULL DEFAULT 5,
    "hybrid_sync_backoff_seconds" integer NOT NULL DEFAULT 10,
    "hybrid_sync_push_enabled" boolean NOT NULL DEFAULT true,
    "hybrid_sync_pull_enabled" boolean NOT NULL DEFAULT true,
    "hybrid_sync_include_settings" boolean NOT NULL DEFAULT true,
    "hybrid_sync_include_small_uploads" boolean NOT NULL DEFAULT true,
    "hybrid_sync_small_upload_max_mb" integer NOT NULL DEFAULT 25,
    "maintenance_mode" boolean NOT NULL DEFAULT false,
    "read_only_mode" boolean NOT NULL DEFAULT false,
    "maintenance_banner" text NOT NULL DEFAULT '',
    "activity_retention_days" integer NOT NULL DEFAULT 180,
    "conflict_retention_days" integer NOT NULL DEFAULT 180,
    "tombstone_retention_days" integer NOT NULL DEFAULT 90,
    "cms_enabled" boolean NOT NULL DEFAULT false,
    "cms_provider" text NOT NULL DEFAULT 'generic',
    "cms_base_url" text,
    "cms_content_endpoint" text,
    "cms_cache_ttl_seconds" integer NOT NULL DEFAULT 300,
    "cms_webhook_enabled" boolean NOT NULL DEFAULT true,
    "cms_last_synced_at" timestamp,
    "cms_sync_status" text NOT NULL DEFAULT 'idle',
    "cms_sync_error" text,
    "cms_api_token_encrypted" text,
    "cms_webhook_secret_encrypted" text,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "cms_content_cache" (
    "id" serial PRIMARY KEY,
    "scope" text NOT NULL UNIQUE,
    "payload" text NOT NULL,
    "etag" text,
    "last_modified" text,
    "fetched_at" timestamp NOT NULL DEFAULT now(),
    "expires_at" timestamp NOT NULL,
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  INSERT INTO "app_settings" ("id")
  VALUES (1)
  ON CONFLICT ("id") DO NOTHING;
  `,
  `
  CREATE TABLE IF NOT EXISTS "customers" (
    "id" serial PRIMARY KEY,
    "name" text NOT NULL,
    "email" text NOT NULL,
    "phone" text,
    "address" text,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "inventory_items" (
    "id" serial PRIMARY KEY,
    "name" text NOT NULL,
    "description" text,
    "barcode" text UNIQUE,
    "category" text,
    "serial_number" text,
    "model" text,
    "year_purchased" integer,
    "depreciation_rate" integer NOT NULL DEFAULT 0,
    "specs_json" text,
    "item_type" text NOT NULL DEFAULT 'fixed_asset',
    "quantity" integer NOT NULL DEFAULT 0,
    "available" integer NOT NULL DEFAULT 0,
    "price" integer NOT NULL,
    "status" text NOT NULL DEFAULT 'available',
    "image_url" text,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "inventory_activity" (
    "id" serial PRIMARY KEY,
    "inventory_item_id" integer NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
    "actor_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
    "action" text NOT NULL,
    "quantity" integer NOT NULL DEFAULT 1,
    "source" text NOT NULL DEFAULT 'manual',
    "message" text,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "inventory_import_runs" (
    "id" serial PRIMARY KEY,
    "file_name" text NOT NULL,
    "file_format" text NOT NULL,
    "item_type" text NOT NULL,
    "total_rows" integer NOT NULL DEFAULT 0,
    "created_count" integer NOT NULL DEFAULT 0,
    "updated_count" integer NOT NULL DEFAULT 0,
    "failed_count" integer NOT NULL DEFAULT 0,
    "status" text NOT NULL DEFAULT 'completed',
    "uploaded_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "inventory_import_errors" (
    "id" serial PRIMARY KEY,
    "run_id" integer NOT NULL REFERENCES "inventory_import_runs"("id") ON DELETE CASCADE,
    "row_number" integer NOT NULL,
    "barcode" text,
    "message" text NOT NULL,
    "raw_row" text,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "bookings" (
    "id" serial PRIMARY KEY,
    "customer_id" integer NOT NULL REFERENCES "customers"("id") ON DELETE CASCADE,
    "item_id" integer REFERENCES "inventory_items"("id") ON DELETE CASCADE,
    "target_type" text NOT NULL DEFAULT 'asset',
    "start_date" timestamp NOT NULL,
    "end_date" timestamp NOT NULL,
    "status" text NOT NULL DEFAULT 'draft',
    "notes" text,
    "checked_in_at" timestamp,
    "checked_out_at" timestamp,
    "completed_at" timestamp,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "packages" (
    "id" serial PRIMARY KEY,
    "name" text NOT NULL,
    "description" text,
    "status" text NOT NULL DEFAULT 'active',
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "package_items" (
    "id" serial PRIMARY KEY,
    "package_id" integer NOT NULL REFERENCES "packages"("id") ON DELETE CASCADE,
    "inventory_item_id" integer NOT NULL REFERENCES "inventory_items"("id") ON DELETE CASCADE,
    "quantity" integer NOT NULL DEFAULT 1,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "package_items_package_item_unique"
  ON "package_items" ("package_id", "inventory_item_id");
  `,
  `
  CREATE TABLE IF NOT EXISTS "booking_participants" (
    "id" serial PRIMARY KEY,
    "booking_id" integer NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
    "name" text NOT NULL,
    "email" text NOT NULL,
    "role" text NOT NULL DEFAULT 'attendee',
    "response_status" text NOT NULL DEFAULT 'needsAction',
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "booking_checklist_items" (
    "id" serial PRIMARY KEY,
    "booking_id" integer NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
    "title" text NOT NULL,
    "is_completed" boolean NOT NULL DEFAULT false,
    "completed_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "completed_at" timestamp,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "booking_activity" (
    "id" serial PRIMARY KEY,
    "booking_id" integer NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
    "actor_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
    "event_type" text NOT NULL,
    "message" text NOT NULL,
    "payload" text,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "booking_external_links" (
    "id" serial PRIMARY KEY,
    "booking_id" integer NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
    "provider" text NOT NULL,
    "external_event_id" text,
    "join_url" text,
    "web_url" text,
    "sync_status" text NOT NULL DEFAULT 'pending',
    "last_synced_at" timestamp,
    "last_error" text,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "booking_external_links_booking_provider_unique"
  ON "booking_external_links" ("booking_id", "provider");
  `,
  `
  CREATE TABLE IF NOT EXISTS "integration_sync_state" (
    "id" serial PRIMARY KEY,
    "provider" text NOT NULL UNIQUE,
    "cursor" text,
    "last_synced_at" timestamp,
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "projects" (
    "id" serial PRIMARY KEY,
    "project_code" text NOT NULL UNIQUE,
    "booking_id" integer NOT NULL UNIQUE REFERENCES "bookings"("id") ON DELETE CASCADE,
    "customer_id" integer NOT NULL REFERENCES "customers"("id") ON DELETE CASCADE,
    "service_type" text NOT NULL DEFAULT 'video_production',
    "title" text NOT NULL,
    "description" text,
    "status" text NOT NULL DEFAULT 'yet_to_start',
    "current_stage" text NOT NULL DEFAULT 'booking_confirmed',
    "priority" text NOT NULL DEFAULT 'normal',
    "start_date" timestamp,
    "due_date" timestamp,
    "completed_at" timestamp,
    "cancelled_at" timestamp,
    "created_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "project_stage_progress" (
    "id" serial PRIMARY KEY,
    "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
    "stage_key" text NOT NULL,
    "stage_label" text NOT NULL,
    "stage_order" integer NOT NULL,
    "state" text NOT NULL DEFAULT 'pending',
    "started_at" timestamp,
    "completed_at" timestamp,
    "owner_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
    "notes" text,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_stage_progress_project_stage_unique"
  ON "project_stage_progress" ("project_id", "stage_key");
  `,
  `
  CREATE TABLE IF NOT EXISTS "project_tasks" (
    "id" serial PRIMARY KEY,
    "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
    "stage_key" text NOT NULL,
    "title" text NOT NULL,
    "is_required" boolean NOT NULL DEFAULT true,
    "is_done" boolean NOT NULL DEFAULT false,
    "done_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "done_at" timestamp,
    "sort_order" integer NOT NULL DEFAULT 0,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "project_assets" (
    "id" serial PRIMARY KEY,
    "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
    "stage_key" text NOT NULL,
    "asset_type" text NOT NULL DEFAULT 'raw',
    "storage_mode" text NOT NULL DEFAULT 'nas_path',
    "nas_relative_path" text,
    "file_name" text NOT NULL,
    "mime_type" text,
    "size_bytes" integer,
    "checksum" text,
    "version_tag" text,
    "is_delivery_asset" boolean NOT NULL DEFAULT false,
    "uploaded_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "project_deliveries" (
    "id" serial PRIMARY KEY,
    "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
    "delivery_version" integer NOT NULL DEFAULT 1,
    "title" text NOT NULL,
    "delivery_path_or_link" text NOT NULL,
    "notes" text,
    "sent_at" timestamp,
    "sent_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "client_status" text NOT NULL DEFAULT 'sent',
    "approved_at" timestamp,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_deliveries_project_version_unique"
  ON "project_deliveries" ("project_id", "delivery_version");
  `,
  `
  CREATE TABLE IF NOT EXISTS "project_activity" (
    "id" serial PRIMARY KEY,
    "project_id" integer NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
    "actor_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
    "event_type" text NOT NULL,
    "message" text NOT NULL,
    "payload" text,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "integration_connections" (
    "id" serial PRIMARY KEY,
    "provider" text NOT NULL UNIQUE,
    "is_connected" boolean NOT NULL DEFAULT false,
    "account_email" text,
    "external_account_id" text,
    "access_token_encrypted" text,
    "refresh_token_encrypted" text,
    "expires_at" timestamp,
    "scopes" text,
    "metadata_json" text,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_peers" (
    "id" serial PRIMARY KEY,
    "node_id" text NOT NULL UNIQUE,
    "display_name" text NOT NULL,
    "key_hash" text NOT NULL,
    "enabled" boolean NOT NULL DEFAULT true,
    "last_seen_at" timestamp,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_connection" (
    "id" integer PRIMARY KEY,
    "hub_url" text,
    "peer_node_id" text,
    "api_key_encrypted" text,
    "enabled" boolean NOT NULL DEFAULT false,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  INSERT INTO "hybrid_sync_connection" ("id")
  VALUES (1)
  ON CONFLICT ("id") DO NOTHING;
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_changes" (
    "id" serial PRIMARY KEY,
    "source_node_id" text NOT NULL,
    "source_change_id" text NOT NULL,
    "entity" text NOT NULL,
    "op" text NOT NULL,
    "sync_uuid" text NOT NULL,
    "payload" text,
    "occurred_at" timestamp NOT NULL DEFAULT now(),
    "direction" text NOT NULL DEFAULT 'local',
    "published_at" timestamp,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "hybrid_sync_changes_source_change_unique"
  ON "hybrid_sync_changes" ("source_node_id", "source_change_id");
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_state" (
    "id" serial PRIMARY KEY,
    "peer_node_id" text NOT NULL UNIQUE,
    "last_pushed_local_change_id" integer NOT NULL DEFAULT 0,
    "last_pulled_remote_change_id" integer NOT NULL DEFAULT 0,
    "initial_seed_completed" boolean NOT NULL DEFAULT false,
    "last_success_at" timestamp,
    "last_failure_at" timestamp,
    "last_error" text,
    "consecutive_failures" integer NOT NULL DEFAULT 0,
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_applied" (
    "id" serial PRIMARY KEY,
    "source_node_id" text NOT NULL,
    "source_change_id" text NOT NULL,
    "entity" text NOT NULL,
    "sync_uuid" text NOT NULL,
    "applied_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "hybrid_sync_applied_source_change_unique"
  ON "hybrid_sync_applied" ("source_node_id", "source_change_id");
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_conflicts" (
    "id" serial PRIMARY KEY,
    "peer_node_id" text NOT NULL,
    "entity" text NOT NULL,
    "sync_uuid" text NOT NULL,
    "local_updated_at" timestamp,
    "remote_updated_at" timestamp,
    "winner" text NOT NULL,
    "reason" text NOT NULL,
    "local_payload" text,
    "remote_payload" text,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_tombstones" (
    "id" serial PRIMARY KEY,
    "entity" text NOT NULL,
    "sync_uuid" text NOT NULL,
    "deleted_at" timestamp NOT NULL,
    "source_node_id" text NOT NULL,
    "source_change_id" text NOT NULL,
    "payload" text,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "hybrid_sync_tombstones_entity_uuid_unique"
  ON "hybrid_sync_tombstones" ("entity", "sync_uuid");
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_file_queue" (
    "id" serial PRIMARY KEY,
    "source_node_id" text NOT NULL,
    "entity" text NOT NULL DEFAULT 'project_assets',
    "asset_sync_uuid" text NOT NULL,
    "status" text NOT NULL DEFAULT 'pending',
    "attempts" integer NOT NULL DEFAULT 0,
    "last_error" text,
    "file_data" text,
    "file_mime_type" text,
    "file_size_bytes" integer,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "hybrid_sync_nonces" (
    "id" serial PRIMARY KEY,
    "node_id" text NOT NULL,
    "nonce" text NOT NULL,
    "expires_at" timestamp NOT NULL,
    "created_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "hybrid_sync_nonces_node_nonce_unique"
  ON "hybrid_sync_nonces" ("node_id", "nonce");
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "enable_google_calendar" boolean NOT NULL DEFAULT false;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "enable_microsoft_teams" boolean NOT NULL DEFAULT false;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "booking_sync_interval_seconds" integer NOT NULL DEFAULT 60;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "finance_currency_code" text NOT NULL DEFAULT 'PGK';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "nas_root_path" text NOT NULL DEFAULT '/mnt/hybrid-nas/projects';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "enable_project_storage" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "allow_small_file_uploads" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "small_upload_max_mb" integer NOT NULL DEFAULT 50;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "app_settings"
  SET "sync_uuid" = gen_random_uuid()::text
  WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "app_settings"
  ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "app_settings"
  ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "app_settings_sync_uuid_unique"
  ON "app_settings" ("sync_uuid");
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "deployment_mode" text NOT NULL DEFAULT 'standalone';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "instance_id" text NOT NULL DEFAULT 'local-instance';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "instance_name" text NOT NULL DEFAULT 'Local Instance';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_enabled" boolean NOT NULL DEFAULT false;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_hub_url" text;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_interval_seconds" integer NOT NULL DEFAULT 60;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_batch_size" integer NOT NULL DEFAULT 200;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_timeout_seconds" integer NOT NULL DEFAULT 15;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_max_retries" integer NOT NULL DEFAULT 5;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_backoff_seconds" integer NOT NULL DEFAULT 10;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_push_enabled" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_pull_enabled" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_include_settings" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_include_small_uploads" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "hybrid_sync_small_upload_max_mb" integer NOT NULL DEFAULT 25;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "maintenance_mode" boolean NOT NULL DEFAULT false;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "read_only_mode" boolean NOT NULL DEFAULT false;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "maintenance_banner" text NOT NULL DEFAULT '';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "activity_retention_days" integer NOT NULL DEFAULT 180;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "conflict_retention_days" integer NOT NULL DEFAULT 180;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "tombstone_retention_days" integer NOT NULL DEFAULT 90;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_enabled" boolean NOT NULL DEFAULT false;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_provider" text NOT NULL DEFAULT 'generic';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_base_url" text;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_content_endpoint" text;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_cache_ttl_seconds" integer NOT NULL DEFAULT 300;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_webhook_enabled" boolean NOT NULL DEFAULT true;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_last_synced_at" timestamp;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_sync_status" text NOT NULL DEFAULT 'idle';
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_sync_error" text;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_api_token_encrypted" text;
  `,
  `
  ALTER TABLE "app_settings"
  ADD COLUMN IF NOT EXISTS "cms_webhook_secret_encrypted" text;
  `,
  `
  ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "customers" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "customers" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "customers" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "customers_sync_uuid_unique"
  ON "customers" ("sync_uuid");
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "inventory_items" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "inventory_items" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "inventory_items" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "inventory_items_sync_uuid_unique"
  ON "inventory_items" ("sync_uuid");
  `,
  `
  ALTER TABLE "packages"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "packages" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "packages" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "packages" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "packages_sync_uuid_unique"
  ON "packages" ("sync_uuid");
  `,
  `
  ALTER TABLE "package_items"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "package_items" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "package_items" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "package_items" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "package_items_sync_uuid_unique"
  ON "package_items" ("sync_uuid");
  `,
  `
  ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "bookings" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "bookings" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "bookings" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "bookings_sync_uuid_unique"
  ON "bookings" ("sync_uuid");
  `,
  `
  ALTER TABLE "booking_participants"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "booking_participants" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "booking_participants" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "booking_participants" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "booking_participants_sync_uuid_unique"
  ON "booking_participants" ("sync_uuid");
  `,
  `
  ALTER TABLE "booking_checklist_items"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "booking_checklist_items" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "booking_checklist_items" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "booking_checklist_items" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "booking_checklist_items_sync_uuid_unique"
  ON "booking_checklist_items" ("sync_uuid");
  `,
  `
  ALTER TABLE "booking_activity"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "booking_activity" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "booking_activity" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "booking_activity" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "booking_activity_sync_uuid_unique"
  ON "booking_activity" ("sync_uuid");
  `,
  `
  ALTER TABLE "booking_external_links"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "booking_external_links" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "booking_external_links" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "booking_external_links" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "booking_external_links_sync_uuid_unique"
  ON "booking_external_links" ("sync_uuid");
  `,
  `
  ALTER TABLE "projects"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "projects" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "projects" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "projects" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "projects_sync_uuid_unique"
  ON "projects" ("sync_uuid");
  `,
  `
  ALTER TABLE "project_stage_progress"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "project_stage_progress" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "project_stage_progress" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "project_stage_progress" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_stage_progress_sync_uuid_unique"
  ON "project_stage_progress" ("sync_uuid");
  `,
  `
  ALTER TABLE "project_tasks"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "project_tasks" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "project_tasks" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "project_tasks" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_tasks_sync_uuid_unique"
  ON "project_tasks" ("sync_uuid");
  `,
  `
  ALTER TABLE "project_assets"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "project_assets" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "project_assets" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "project_assets" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_assets_sync_uuid_unique"
  ON "project_assets" ("sync_uuid");
  `,
  `
  ALTER TABLE "project_deliveries"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "project_deliveries" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "project_deliveries" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "project_deliveries" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_deliveries_sync_uuid_unique"
  ON "project_deliveries" ("sync_uuid");
  `,
  `
  ALTER TABLE "project_activity"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "project_activity" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "project_activity" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "project_activity" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "project_activity_sync_uuid_unique"
  ON "project_activity" ("sync_uuid");
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "item_type" text NOT NULL DEFAULT 'fixed_asset';
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "serial_number" text;
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "model" text;
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "year_purchased" integer;
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "depreciation_rate" integer NOT NULL DEFAULT 0;
  `,
  `
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "specs_json" text;
  `,
  `
  ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "package_id" integer REFERENCES "packages"("id") ON DELETE SET NULL;
  `,
  `
  ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "target_type" text NOT NULL DEFAULT 'asset';
  `,
  `
  ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "completed_at" timestamp;
  `,
  `
  ALTER TABLE "bookings"
  ALTER COLUMN "item_id" DROP NOT NULL;
  `,
  `
  UPDATE "bookings"
  SET "status" = CASE
    WHEN "status" = 'checked-in' THEN 'in_progress'
    WHEN "status" = 'checked-out' THEN 'completed'
    WHEN "status" = 'pending' THEN 'draft'
    ELSE "status"
  END
  WHERE "status" IN ('checked-in', 'checked-out', 'pending');
  `,
  `
  UPDATE "bookings"
  SET "completed_at" = COALESCE("completed_at", "checked_out_at", "updated_at")
  WHERE "status" = 'completed' AND "completed_at" IS NULL;
  `,
  `
  INSERT INTO "projects" (
    "project_code",
    "booking_id",
    "customer_id",
    "service_type",
    "title",
    "description",
    "status",
    "current_stage",
    "start_date",
    "due_date",
    "completed_at",
    "cancelled_at",
    "created_at",
    "updated_at"
  )
  SELECT
    CONCAT('PRJ-', LPAD(b."id"::text, 6, '0')) AS "project_code",
    b."id" AS "booking_id",
    b."customer_id",
    CASE
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%photo%' THEN 'photography'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%drone%' THEN 'droning'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%aerial%' THEN 'droning'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%stream%' THEN 'streaming'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%webcast%' THEN 'streaming'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%brand%' THEN 'branding'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%event%' THEN 'event_coverage'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%social%' THEN 'branding'
      ELSE 'video_production'
    END AS "service_type",
    CONCAT(COALESCE(c."name", 'Customer'), ' Project #', b."id") AS "title",
    b."notes" AS "description",
    CASE
      WHEN b."status" = 'completed' THEN 'completed'
      WHEN b."status" = 'cancelled' THEN 'cancelled'
      WHEN b."status" IN ('confirmed', 'in_progress') THEN 'pending'
      ELSE 'yet_to_start'
    END AS "status",
    CASE
      WHEN b."status" IN ('completed', 'cancelled') THEN 'closure'
      WHEN b."status" IN ('confirmed', 'in_progress') THEN 'booking_confirmed'
      ELSE 'booking_confirmed'
    END AS "current_stage",
    b."start_date",
    b."end_date",
    CASE WHEN b."status" = 'completed' THEN COALESCE(b."completed_at", b."updated_at") ELSE NULL END,
    CASE WHEN b."status" = 'cancelled' THEN b."updated_at" ELSE NULL END,
    b."created_at",
    b."updated_at"
  FROM "bookings" b
  LEFT JOIN "customers" c ON c."id" = b."customer_id"
  LEFT JOIN "projects" p ON p."booking_id" = b."id"
  WHERE p."id" IS NULL;
  `,
  `
  INSERT INTO "project_stage_progress" (
    "project_id",
    "stage_key",
    "stage_label",
    "stage_order",
    "state",
    "started_at",
    "completed_at",
    "created_at",
    "updated_at"
  )
  SELECT
    p."id",
    stage."stage_key",
    stage."stage_label",
    stage."stage_order",
    CASE
      WHEN p."status" = 'completed' THEN 'done'
      WHEN p."status" = 'cancelled' THEN CASE WHEN stage."stage_order" <= 1 THEN 'done' ELSE 'skipped' END
      WHEN p."status" = 'pending' THEN CASE WHEN stage."stage_order" = 1 THEN 'in_progress' ELSE 'pending' END
      ELSE 'pending'
    END AS "state",
    CASE
      WHEN p."status" IN ('pending', 'completed') AND stage."stage_order" = 1
        THEN COALESCE(p."start_date", p."created_at")
      ELSE NULL
    END AS "started_at",
    CASE
      WHEN p."status" = 'completed' THEN COALESCE(p."completed_at", p."updated_at")
      WHEN p."status" = 'cancelled' AND stage."stage_order" <= 1 THEN COALESCE(p."cancelled_at", p."updated_at")
      ELSE NULL
    END AS "completed_at",
    now(),
    now()
  FROM "projects" p
  CROSS JOIN (
    VALUES
      (1, 'booking_confirmed', 'Booking Confirmed'),
      (2, 'pre_production', 'Pre-Production'),
      (3, 'shoot_production', 'Shoot / Production'),
      (4, 'ingest_backup', 'Ingest & Backup'),
      (5, 'editing_post', 'Editing / Post'),
      (6, 'internal_review', 'Internal Review'),
      (7, 'client_review', 'Client Review'),
      (8, 'final_delivery', 'Final Delivery'),
      (9, 'closure', 'Closure')
  ) AS stage("stage_order", "stage_key", "stage_label")
  LEFT JOIN "project_stage_progress" psp
    ON psp."project_id" = p."id"
   AND psp."stage_key" = stage."stage_key"
  WHERE psp."id" IS NULL;
  `,
  `
  INSERT INTO "project_tasks" (
    "project_id",
    "stage_key",
    "title",
    "is_required",
    "sort_order",
    "created_at",
    "updated_at"
  )
  SELECT
    p."id",
    task."stage_key",
    task."title",
    true,
    task."sort_order",
    now(),
    now()
  FROM "projects" p
  CROSS JOIN (
    VALUES
      ('booking_confirmed', 'Confirm booking scope, crew, and schedule', 1),
      ('pre_production', 'Finalize concept, script, and shot list', 2),
      ('shoot_production', 'Capture media according to production plan', 3),
      ('ingest_backup', 'Ingest and backup all captured media', 4),
      ('editing_post', 'Prepare first editable cut / selection', 5),
      ('internal_review', 'Complete internal QA and revision pass', 6),
      ('client_review', 'Share review copy and collect feedback', 7),
      ('final_delivery', 'Publish approved delivery package', 8),
      ('closure', 'Close project and archive records', 9)
  ) AS task("stage_key", "title", "sort_order")
  LEFT JOIN "project_tasks" pt
    ON pt."project_id" = p."id"
   AND pt."stage_key" = task."stage_key"
   AND pt."title" = task."title"
  WHERE pt."id" IS NULL;
  `,
  `
  CREATE TABLE IF NOT EXISTS "payments" (
    "id" serial PRIMARY KEY,
    "booking_id" integer NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
    "customer_id" integer NOT NULL REFERENCES "customers"("id") ON DELETE CASCADE,
    "amount" integer NOT NULL,
    "status" text NOT NULL DEFAULT 'pending',
    "method" text,
    "transaction_id" text,
    "invoice_number" text UNIQUE,
    "paid_at" timestamp,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "finance_expenses" (
    "id" serial PRIMARY KEY,
    "sync_uuid" text NOT NULL DEFAULT gen_random_uuid()::text UNIQUE,
    "entry_date" timestamp NOT NULL,
    "amount_cents" integer NOT NULL,
    "category" text NOT NULL DEFAULT 'general',
    "vendor" text,
    "description" text,
    "booking_id" integer REFERENCES "bookings"("id") ON DELETE SET NULL,
    "project_id" integer REFERENCES "projects"("id") ON DELETE SET NULL,
    "status" text NOT NULL DEFAULT 'posted',
    "created_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE INDEX IF NOT EXISTS "finance_expenses_entry_date_idx"
  ON "finance_expenses" ("entry_date");
  `,
  `
  CREATE INDEX IF NOT EXISTS "finance_expenses_booking_idx"
  ON "finance_expenses" ("booking_id");
  `,
  `
  CREATE INDEX IF NOT EXISTS "finance_expenses_project_idx"
  ON "finance_expenses" ("project_id");
  `,
  `
  UPDATE "payments"
  SET "invoice_number" = CONCAT(
    'INV-',
    TO_CHAR(COALESCE("created_at", now()), 'YYYYMMDD'),
    '-',
    LPAD("id"::text, 6, '0')
  )
  WHERE "invoice_number" IS NULL OR BTRIM("invoice_number") = '';
  `,
  `
  CREATE TABLE IF NOT EXISTS "teams" (
    "id" serial PRIMARY KEY,
    "name" text NOT NULL,
    "description" text,
    "created_by" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "created_at" timestamp NOT NULL DEFAULT now(),
    "updated_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  CREATE TABLE IF NOT EXISTS "team_members" (
    "id" serial PRIMARY KEY,
    "team_id" integer NOT NULL REFERENCES "teams"("id") ON DELETE CASCADE,
    "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "role" text NOT NULL DEFAULT 'member',
    "joined_at" timestamp NOT NULL DEFAULT now()
  );
  `,
  `
  ALTER TABLE "payments"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "payments" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "payments" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "payments" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "payments_sync_uuid_unique"
  ON "payments" ("sync_uuid");
  `,
  `
  ALTER TABLE "finance_expenses"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "finance_expenses" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "finance_expenses" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "finance_expenses" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "finance_expenses_sync_uuid_unique"
  ON "finance_expenses" ("sync_uuid");
  `,
  `
  ALTER TABLE "teams"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "teams" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "teams" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "teams" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "teams_sync_uuid_unique"
  ON "teams" ("sync_uuid");
  `,
  `
  ALTER TABLE "team_members"
  ADD COLUMN IF NOT EXISTS "sync_uuid" text;
  `,
  `
  UPDATE "team_members" SET "sync_uuid" = gen_random_uuid()::text WHERE "sync_uuid" IS NULL;
  `,
  `
  ALTER TABLE "team_members" ALTER COLUMN "sync_uuid" SET DEFAULT gen_random_uuid()::text;
  `,
  `
  ALTER TABLE "team_members" ALTER COLUMN "sync_uuid" SET NOT NULL;
  `,
  `
  CREATE UNIQUE INDEX IF NOT EXISTS "team_members_sync_uuid_unique"
  ON "team_members" ("sync_uuid");
  `,
  `
  CREATE OR REPLACE FUNCTION hybrid_sync_capture_change()
  RETURNS trigger
  LANGUAGE plpgsql
  AS $$
  DECLARE
    suppress_value text;
    node_id text;
  BEGIN
    suppress_value := current_setting('app.sync_suppress', true);
    IF suppress_value = '1' THEN
      RETURN NEW;
    END IF;

    SELECT COALESCE("instance_id", 'local-instance')
      INTO node_id
      FROM "app_settings"
     WHERE "id" = 1
     LIMIT 1;

    INSERT INTO "hybrid_sync_changes" (
      "source_node_id",
      "source_change_id",
      "entity",
      "op",
      "sync_uuid",
      "payload",
      "occurred_at",
      "direction"
    )
    VALUES (
      COALESCE(node_id, 'local-instance'),
      gen_random_uuid()::text,
      TG_TABLE_NAME,
      'upsert',
      NEW."sync_uuid",
      row_to_json(NEW)::text,
      COALESCE(
        NULLIF(to_jsonb(NEW) ->> 'updated_at', '')::timestamp,
        NULLIF(to_jsonb(NEW) ->> 'created_at', '')::timestamp,
        now()
      ),
      'local'
    );

    RETURN NEW;
  END;
  $$;
  `,
  `
  CREATE OR REPLACE FUNCTION hybrid_sync_capture_delete()
  RETURNS trigger
  LANGUAGE plpgsql
  AS $$
  DECLARE
    suppress_value text;
    node_id text;
    deleted_at timestamp;
  BEGIN
    suppress_value := current_setting('app.sync_suppress', true);
    IF suppress_value = '1' THEN
      RETURN OLD;
    END IF;

    SELECT COALESCE("instance_id", 'local-instance')
      INTO node_id
      FROM "app_settings"
     WHERE "id" = 1
     LIMIT 1;

    deleted_at := COALESCE(
      NULLIF(to_jsonb(OLD) ->> 'updated_at', '')::timestamp,
      NULLIF(to_jsonb(OLD) ->> 'created_at', '')::timestamp,
      now()
    );

    INSERT INTO "hybrid_sync_tombstones" (
      "entity",
      "sync_uuid",
      "deleted_at",
      "source_node_id",
      "source_change_id",
      "payload"
    )
    VALUES (
      TG_TABLE_NAME,
      OLD."sync_uuid",
      deleted_at,
      COALESCE(node_id, 'local-instance'),
      gen_random_uuid()::text,
      row_to_json(OLD)::text
    )
    ON CONFLICT ("entity", "sync_uuid") DO UPDATE
      SET "deleted_at" = EXCLUDED."deleted_at",
          "source_node_id" = EXCLUDED."source_node_id",
          "source_change_id" = EXCLUDED."source_change_id",
          "payload" = EXCLUDED."payload";

    INSERT INTO "hybrid_sync_changes" (
      "source_node_id",
      "source_change_id",
      "entity",
      "op",
      "sync_uuid",
      "payload",
      "occurred_at",
      "direction"
    )
    VALUES (
      COALESCE(node_id, 'local-instance'),
      gen_random_uuid()::text,
      TG_TABLE_NAME,
      'delete',
      OLD."sync_uuid",
      row_to_json(OLD)::text,
      deleted_at,
      'local'
    );

    RETURN OLD;
  END;
  $$;
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_customers_change ON "customers";
  CREATE TRIGGER hybrid_sync_customers_change
  AFTER INSERT OR UPDATE ON "customers"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_customers_delete ON "customers";
  CREATE TRIGGER hybrid_sync_customers_delete
  AFTER DELETE ON "customers"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_inventory_items_change ON "inventory_items";
  CREATE TRIGGER hybrid_sync_inventory_items_change
  AFTER INSERT OR UPDATE ON "inventory_items"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_inventory_items_delete ON "inventory_items";
  CREATE TRIGGER hybrid_sync_inventory_items_delete
  AFTER DELETE ON "inventory_items"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_packages_change ON "packages";
  CREATE TRIGGER hybrid_sync_packages_change
  AFTER INSERT OR UPDATE ON "packages"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_packages_delete ON "packages";
  CREATE TRIGGER hybrid_sync_packages_delete
  AFTER DELETE ON "packages"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_package_items_change ON "package_items";
  CREATE TRIGGER hybrid_sync_package_items_change
  AFTER INSERT OR UPDATE ON "package_items"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_package_items_delete ON "package_items";
  CREATE TRIGGER hybrid_sync_package_items_delete
  AFTER DELETE ON "package_items"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_bookings_change ON "bookings";
  CREATE TRIGGER hybrid_sync_bookings_change
  AFTER INSERT OR UPDATE ON "bookings"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_bookings_delete ON "bookings";
  CREATE TRIGGER hybrid_sync_bookings_delete
  AFTER DELETE ON "bookings"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_participants_change ON "booking_participants";
  CREATE TRIGGER hybrid_sync_booking_participants_change
  AFTER INSERT OR UPDATE ON "booking_participants"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_participants_delete ON "booking_participants";
  CREATE TRIGGER hybrid_sync_booking_participants_delete
  AFTER DELETE ON "booking_participants"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_checklist_items_change ON "booking_checklist_items";
  CREATE TRIGGER hybrid_sync_booking_checklist_items_change
  AFTER INSERT OR UPDATE ON "booking_checklist_items"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_checklist_items_delete ON "booking_checklist_items";
  CREATE TRIGGER hybrid_sync_booking_checklist_items_delete
  AFTER DELETE ON "booking_checklist_items"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_external_links_change ON "booking_external_links";
  CREATE TRIGGER hybrid_sync_booking_external_links_change
  AFTER INSERT OR UPDATE ON "booking_external_links"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_external_links_delete ON "booking_external_links";
  CREATE TRIGGER hybrid_sync_booking_external_links_delete
  AFTER DELETE ON "booking_external_links"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_activity_change ON "booking_activity";
  CREATE TRIGGER hybrid_sync_booking_activity_change
  AFTER INSERT OR UPDATE ON "booking_activity"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_booking_activity_delete ON "booking_activity";
  CREATE TRIGGER hybrid_sync_booking_activity_delete
  AFTER DELETE ON "booking_activity"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_payments_change ON "payments";
  CREATE TRIGGER hybrid_sync_payments_change
  AFTER INSERT OR UPDATE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_payments_delete ON "payments";
  CREATE TRIGGER hybrid_sync_payments_delete
  AFTER DELETE ON "payments"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_finance_expenses_change ON "finance_expenses";
  CREATE TRIGGER hybrid_sync_finance_expenses_change
  AFTER INSERT OR UPDATE ON "finance_expenses"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_finance_expenses_delete ON "finance_expenses";
  CREATE TRIGGER hybrid_sync_finance_expenses_delete
  AFTER DELETE ON "finance_expenses"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_teams_change ON "teams";
  CREATE TRIGGER hybrid_sync_teams_change
  AFTER INSERT OR UPDATE ON "teams"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_teams_delete ON "teams";
  CREATE TRIGGER hybrid_sync_teams_delete
  AFTER DELETE ON "teams"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_team_members_change ON "team_members";
  CREATE TRIGGER hybrid_sync_team_members_change
  AFTER INSERT OR UPDATE ON "team_members"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_team_members_delete ON "team_members";
  CREATE TRIGGER hybrid_sync_team_members_delete
  AFTER DELETE ON "team_members"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_projects_change ON "projects";
  CREATE TRIGGER hybrid_sync_projects_change
  AFTER INSERT OR UPDATE ON "projects"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_projects_delete ON "projects";
  CREATE TRIGGER hybrid_sync_projects_delete
  AFTER DELETE ON "projects"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_stage_progress_change ON "project_stage_progress";
  CREATE TRIGGER hybrid_sync_project_stage_progress_change
  AFTER INSERT OR UPDATE ON "project_stage_progress"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_stage_progress_delete ON "project_stage_progress";
  CREATE TRIGGER hybrid_sync_project_stage_progress_delete
  AFTER DELETE ON "project_stage_progress"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_tasks_change ON "project_tasks";
  CREATE TRIGGER hybrid_sync_project_tasks_change
  AFTER INSERT OR UPDATE ON "project_tasks"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_tasks_delete ON "project_tasks";
  CREATE TRIGGER hybrid_sync_project_tasks_delete
  AFTER DELETE ON "project_tasks"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_assets_change ON "project_assets";
  CREATE TRIGGER hybrid_sync_project_assets_change
  AFTER INSERT OR UPDATE ON "project_assets"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_assets_delete ON "project_assets";
  CREATE TRIGGER hybrid_sync_project_assets_delete
  AFTER DELETE ON "project_assets"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_deliveries_change ON "project_deliveries";
  CREATE TRIGGER hybrid_sync_project_deliveries_change
  AFTER INSERT OR UPDATE ON "project_deliveries"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_deliveries_delete ON "project_deliveries";
  CREATE TRIGGER hybrid_sync_project_deliveries_delete
  AFTER DELETE ON "project_deliveries"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_activity_change ON "project_activity";
  CREATE TRIGGER hybrid_sync_project_activity_change
  AFTER INSERT OR UPDATE ON "project_activity"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_project_activity_delete ON "project_activity";
  CREATE TRIGGER hybrid_sync_project_activity_delete
  AFTER DELETE ON "project_activity"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_delete();
  `,
  `
  DROP TRIGGER IF EXISTS hybrid_sync_app_settings_change ON "app_settings";
  CREATE TRIGGER hybrid_sync_app_settings_change
  AFTER INSERT OR UPDATE ON "app_settings"
  FOR EACH ROW EXECUTE FUNCTION hybrid_sync_capture_change();
  `,
];

const applyRuntimeEnvOverrides = async (client) => {
  const settingsPatch = {};

  const deploymentMode =
    typeof process.env.APP_DEPLOYMENT_MODE === "string"
      ? process.env.APP_DEPLOYMENT_MODE.trim()
      : "";
  if (ALLOWED_DEPLOYMENT_MODES.has(deploymentMode)) {
    settingsPatch.deployment_mode = deploymentMode;
  }

  const instanceId = sanitizeNodeId(process.env.APP_INSTANCE_ID);
  if (instanceId) settingsPatch.instance_id = instanceId;

  const instanceName =
    typeof process.env.APP_INSTANCE_NAME === "string" && process.env.APP_INSTANCE_NAME.trim()
      ? process.env.APP_INSTANCE_NAME.trim().slice(0, 80)
      : null;
  if (instanceName) settingsPatch.instance_name = instanceName;

  const hybridHubUrl = sanitizeUrl(process.env.HYBRID_SYNC_HUB_URL);
  if (hybridHubUrl) settingsPatch.hybrid_sync_hub_url = hybridHubUrl;

  const nasRootPath = sanitizeAbsolutePath(process.env.NAS_ROOT_PATH);
  if (nasRootPath) settingsPatch.nas_root_path = nasRootPath;

  const boolMappings = [
    ["HYBRID_SYNC_ENABLED", "hybrid_sync_enabled"],
    ["HYBRID_SYNC_PUSH_ENABLED", "hybrid_sync_push_enabled"],
    ["HYBRID_SYNC_PULL_ENABLED", "hybrid_sync_pull_enabled"],
    ["HYBRID_SYNC_INCLUDE_SETTINGS", "hybrid_sync_include_settings"],
    ["HYBRID_SYNC_INCLUDE_SMALL_UPLOADS", "hybrid_sync_include_small_uploads"],
    ["ENABLE_PROJECT_STORAGE", "enable_project_storage"],
    ["ALLOW_SMALL_FILE_UPLOADS", "allow_small_file_uploads"],
    ["READ_ONLY_MODE", "read_only_mode"],
    ["MAINTENANCE_MODE", "maintenance_mode"],
  ];

  for (const [envKey, columnKey] of boolMappings) {
    const parsed = parseBooleanEnv(process.env[envKey]);
    if (typeof parsed === "boolean") settingsPatch[columnKey] = parsed;
  }

  const intMappings = [
    ["BOOKING_SYNC_INTERVAL_SECONDS", "booking_sync_interval_seconds", 10, 3600],
    ["HYBRID_SYNC_INTERVAL_SECONDS", "hybrid_sync_interval_seconds", 10, 3600],
    ["HYBRID_SYNC_BATCH_SIZE", "hybrid_sync_batch_size", 10, 2000],
    ["HYBRID_SYNC_TIMEOUT_SECONDS", "hybrid_sync_timeout_seconds", 5, 300],
    ["HYBRID_SYNC_MAX_RETRIES", "hybrid_sync_max_retries", 0, 20],
    ["HYBRID_SYNC_BACKOFF_SECONDS", "hybrid_sync_backoff_seconds", 1, 600],
    ["HYBRID_SYNC_SMALL_UPLOAD_MAX_MB", "hybrid_sync_small_upload_max_mb", 1, 500],
    ["SMALL_UPLOAD_MAX_MB", "small_upload_max_mb", 1, 1024],
    ["ACTIVITY_RETENTION_DAYS", "activity_retention_days", 7, 3650],
    ["CONFLICT_RETENTION_DAYS", "conflict_retention_days", 7, 3650],
    ["TOMBSTONE_RETENTION_DAYS", "tombstone_retention_days", 1, 3650],
  ];

  for (const [envKey, columnKey, min, max] of intMappings) {
    const value = normalizeInt(process.env[envKey], min, max);
    if (value !== null) settingsPatch[columnKey] = value;
  }

  if (Object.keys(settingsPatch).length > 0) {
    const keys = Object.keys(settingsPatch);
    const values = keys.map((key) => settingsPatch[key]);
    const setClause = keys.map((key, idx) => `"${key}" = $${idx + 1}`).join(", ");
    await client.query(
      `UPDATE "app_settings" SET ${setClause}, "updated_at" = now() WHERE "id" = 1`,
      values
    );
  }

  const edgeHubUrl = sanitizeUrl(process.env.HYBRID_SYNC_HUB_URL);
  const edgePeerNodeId = sanitizeNodeId(process.env.HYBRID_SYNC_PEER_NODE_ID);
  const edgeEnabled = parseBooleanEnv(process.env.HYBRID_SYNC_CONNECTION_ENABLED);
  const edgeApiKey =
    typeof process.env.HYBRID_SYNC_EDGE_API_KEY === "string"
      ? process.env.HYBRID_SYNC_EDGE_API_KEY.trim()
      : "";

  if (edgeHubUrl || edgePeerNodeId || typeof edgeEnabled === "boolean" || edgeApiKey) {
    const connectionPatch = {};
    if (edgeHubUrl) connectionPatch.hub_url = edgeHubUrl;
    if (edgePeerNodeId) connectionPatch.peer_node_id = edgePeerNodeId;
    if (typeof edgeEnabled === "boolean") connectionPatch.enabled = edgeEnabled;

    if (edgeApiKey) {
      const encrypted = encryptSecretForBootstrap(edgeApiKey);
      if (encrypted) {
        connectionPatch.api_key_encrypted = encrypted;
      } else {
        console.warn(
          "HYBRID_SYNC_EDGE_API_KEY provided, but APP_ENCRYPTION_KEY is missing/invalid; skipping key bootstrap."
        );
      }
    }

    const keys = Object.keys(connectionPatch);
    if (keys.length > 0) {
      const columns = ["id", ...keys];
      const values = [1, ...keys.map((key) => connectionPatch[key])];
      const placeholders = values.map((_, idx) => `$${idx + 1}`).join(", ");
      const updateClause = keys.map((key) => `"${key}" = EXCLUDED."${key}"`).join(", ");
      await client.query(
        `
        INSERT INTO "hybrid_sync_connection" (${columns.map((key) => `"${key}"`).join(", ")})
        VALUES (${placeholders})
        ON CONFLICT ("id") DO UPDATE
          SET ${updateClause},
              "updated_at" = now()
        `,
        values
      );
    }
  }
};

const pool = new Pool({ connectionString: DATABASE_URL });

async function bootstrap() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    for (const statement of statements) {
      await client.query(statement);
    }
    await applyRuntimeEnvOverrides(client);
    await client.query("COMMIT");
    console.log("Database schema bootstrap complete.");
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Database bootstrap failed:", error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

bootstrap();
