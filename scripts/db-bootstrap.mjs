import { Pool } from "pg";

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.log("DATABASE_URL is not set. Skipping database bootstrap.");
  process.exit(0);
}

const statements = [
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
    "enable_google_calendar" boolean NOT NULL DEFAULT false,
    "enable_microsoft_teams" boolean NOT NULL DEFAULT false,
    "booking_sync_interval_seconds" integer NOT NULL DEFAULT 60,
    "nas_root_path" text NOT NULL DEFAULT '/mnt/hybrid-nas/projects',
    "enable_project_storage" boolean NOT NULL DEFAULT true,
    "allow_small_file_uploads" boolean NOT NULL DEFAULT true,
    "small_upload_max_mb" integer NOT NULL DEFAULT 50,
    "updated_by" text REFERENCES "user"("id") ON DELETE SET NULL,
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
  ALTER TABLE "inventory_items"
  ADD COLUMN IF NOT EXISTS "item_type" text NOT NULL DEFAULT 'fixed_asset';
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
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%event%' THEN 'event_coverage'
      WHEN LOWER(COALESCE(b."notes", '')) LIKE '%social%' THEN 'social_content'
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
];

const pool = new Pool({ connectionString: DATABASE_URL });

async function bootstrap() {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    for (const statement of statements) {
      await client.query(statement);
    }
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
