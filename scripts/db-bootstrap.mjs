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
