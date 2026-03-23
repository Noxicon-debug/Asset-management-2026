import { sql } from 'drizzle-orm';
import { pgTable, serial, text, integer, boolean, timestamp, unique } from 'drizzle-orm/pg-core';

// Auth tables for better-auth
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: false }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
});

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', {
    withTimezone: false,
  }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
    withTimezone: false,
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: false }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Customers table
export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone'),
  address: text('address'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Inventory items table
export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull(),
  description: text('description'),
  barcode: text('barcode').unique(),
  category: text('category'),
  serialNumber: text('serial_number'),
  model: text('model'),
  yearPurchased: integer('year_purchased'),
  depreciationRate: integer('depreciation_rate').notNull().default(0),
  specsJson: text('specs_json'),
  itemType: text('item_type').notNull().default('fixed_asset'), // fixed_asset | consumable
  quantity: integer('quantity').notNull().default(0),
  available: integer('available').notNull().default(0),
  price: integer('price').notNull(), // stored in cents
  status: text('status').notNull().default('available'),
  imageUrl: text('image_url'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Inventory activity audit table
export const inventoryActivity = pgTable('inventory_activity', {
  id: serial('id').primaryKey(),
  inventoryItemId: integer('inventory_item_id')
    .notNull()
    .references(() => inventoryItems.id, { onDelete: 'cascade' }),
  actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  quantity: integer('quantity').notNull().default(1),
  source: text('source').notNull().default('manual'),
  message: text('message'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Inventory batch import runs
export const inventoryImportRuns = pgTable('inventory_import_runs', {
  id: serial('id').primaryKey(),
  fileName: text('file_name').notNull(),
  fileFormat: text('file_format').notNull(), // csv | xlsx
  itemType: text('item_type').notNull(), // fixed_asset | consumable
  totalRows: integer('total_rows').notNull().default(0),
  createdCount: integer('created_count').notNull().default(0),
  updatedCount: integer('updated_count').notNull().default(0),
  failedCount: integer('failed_count').notNull().default(0),
  status: text('status').notNull().default('completed'),
  uploadedBy: text('uploaded_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Inventory batch import row-level errors
export const inventoryImportErrors = pgTable('inventory_import_errors', {
  id: serial('id').primaryKey(),
  runId: integer('run_id')
    .notNull()
    .references(() => inventoryImportRuns.id, { onDelete: 'cascade' }),
  rowNumber: integer('row_number').notNull(),
  barcode: text('barcode'),
  message: text('message').notNull(),
  rawRow: text('raw_row'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Packages table
export const packages = pgTable('packages', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull(),
  description: text('description'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Package component table
export const packageItems = pgTable(
  'package_items',
  {
    id: serial('id').primaryKey(),
    syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
    packageId: integer('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'cascade' }),
    inventoryItemId: integer('inventory_item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  },
  (table) => ({
    packageItemUnique: unique('package_items_package_item_unique').on(
      table.packageId,
      table.inventoryItemId
    ),
  })
);

// Bookings table
export const bookings = pgTable('bookings', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  customerId: integer('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'cascade' }),
  itemId: integer('item_id').references(() => inventoryItems.id, { onDelete: 'cascade' }),
  packageId: integer('package_id').references(() => packages.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull().default('asset'), // asset | package
  startDate: timestamp('start_date', { withTimezone: false }).notNull(),
  endDate: timestamp('end_date', { withTimezone: false }).notNull(),
  status: text('status').notNull().default('draft'), // draft | confirmed | in_progress | completed | cancelled
  notes: text('notes'),
  checkedInAt: timestamp('checked_in_at', { withTimezone: false }),
  checkedOutAt: timestamp('checked_out_at', { withTimezone: false }),
  completedAt: timestamp('completed_at', { withTimezone: false }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Booking participants table
export const bookingParticipants = pgTable('booking_participants', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  bookingId: integer('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('attendee'),
  responseStatus: text('response_status').notNull().default('needsAction'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Booking checklist table
export const bookingChecklistItems = pgTable('booking_checklist_items', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  bookingId: integer('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  isCompleted: boolean('is_completed').notNull().default(false),
  completedBy: text('completed_by').references(() => user.id, { onDelete: 'set null' }),
  completedAt: timestamp('completed_at', { withTimezone: false }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Booking activity timeline table
export const bookingActivity = pgTable('booking_activity', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  bookingId: integer('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  message: text('message').notNull(),
  payload: text('payload'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// External booking provider links
export const bookingExternalLinks = pgTable(
  'booking_external_links',
  {
    id: serial('id').primaryKey(),
    syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
    bookingId: integer('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // google | microsoft
    externalEventId: text('external_event_id'),
    joinUrl: text('join_url'),
    webUrl: text('web_url'),
    syncStatus: text('sync_status').notNull().default('pending'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: false }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
  },
  (table) => ({
    bookingProviderUnique: unique('booking_external_links_booking_provider_unique').on(
      table.bookingId,
      table.provider
    ),
  })
);

// Provider sync cursor/state
export const integrationSyncState = pgTable('integration_sync_state', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull().unique(), // google | microsoft
  cursor: text('cursor'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: false }),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Projects table
export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  projectCode: text('project_code').notNull().unique(),
  bookingId: integer('booking_id')
    .notNull()
    .unique()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  customerId: integer('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'cascade' }),
  serviceType: text('service_type').notNull().default('video_production'),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('yet_to_start'),
  currentStage: text('current_stage').notNull().default('booking_confirmed'),
  priority: text('priority').notNull().default('normal'),
  startDate: timestamp('start_date', { withTimezone: false }),
  dueDate: timestamp('due_date', { withTimezone: false }),
  completedAt: timestamp('completed_at', { withTimezone: false }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: false }),
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Project stage progression
export const projectStageProgress = pgTable(
  'project_stage_progress',
  {
    id: serial('id').primaryKey(),
    syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    stageKey: text('stage_key').notNull(),
    stageLabel: text('stage_label').notNull(),
    stageOrder: integer('stage_order').notNull(),
    state: text('state').notNull().default('pending'), // pending | in_progress | done | skipped
    startedAt: timestamp('started_at', { withTimezone: false }),
    completedAt: timestamp('completed_at', { withTimezone: false }),
    ownerUserId: text('owner_user_id').references(() => user.id, { onDelete: 'set null' }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
  },
  (table) => ({
    projectStageUnique: unique('project_stage_progress_project_stage_unique').on(
      table.projectId,
      table.stageKey
    ),
  })
);

// Project checklist/task rows
export const projectTasks = pgTable('project_tasks', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  projectId: integer('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  stageKey: text('stage_key').notNull(),
  title: text('title').notNull(),
  isRequired: boolean('is_required').notNull().default(true),
  isDone: boolean('is_done').notNull().default(false),
  doneBy: text('done_by').references(() => user.id, { onDelete: 'set null' }),
  doneAt: timestamp('done_at', { withTimezone: false }),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// NAS/uploaded media metadata
export const projectAssets = pgTable('project_assets', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  projectId: integer('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  stageKey: text('stage_key').notNull(),
  assetType: text('asset_type').notNull().default('raw'), // raw | select | edit | final | doc | preview
  storageMode: text('storage_mode').notNull().default('nas_path'), // nas_path | uploaded
  nasRelativePath: text('nas_relative_path'),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type'),
  sizeBytes: integer('size_bytes'),
  checksum: text('checksum'),
  versionTag: text('version_tag'),
  isDeliveryAsset: boolean('is_delivery_asset').notNull().default(false),
  uploadedBy: text('uploaded_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Delivery package and client approval loop
export const projectDeliveries = pgTable(
  'project_deliveries',
  {
    id: serial('id').primaryKey(),
    syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    deliveryVersion: integer('delivery_version').notNull().default(1),
    title: text('title').notNull(),
    deliveryPathOrLink: text('delivery_path_or_link').notNull(),
    notes: text('notes'),
    sentAt: timestamp('sent_at', { withTimezone: false }),
    sentBy: text('sent_by').references(() => user.id, { onDelete: 'set null' }),
    clientStatus: text('client_status').notNull().default('sent'), // sent | under_review | revision_requested | approved
    approvedAt: timestamp('approved_at', { withTimezone: false }),
    createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
  },
  (table) => ({
    projectDeliveryVersionUnique: unique('project_deliveries_project_version_unique').on(
      table.projectId,
      table.deliveryVersion
    ),
  })
);

// Project timeline activity
export const projectActivity = pgTable('project_activity', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  projectId: integer('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  actorUserId: text('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  message: text('message').notNull(),
  payload: text('payload'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
});

// Provider OAuth connection state (singleton per provider)
export const integrationConnections = pgTable('integration_connections', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull().unique(), // google | microsoft
  isConnected: boolean('is_connected').notNull().default(false),
  accountEmail: text('account_email'),
  externalAccountId: text('external_account_id'),
  accessTokenEncrypted: text('access_token_encrypted'),
  refreshTokenEncrypted: text('refresh_token_encrypted'),
  expiresAt: timestamp('expires_at', { withTimezone: false }),
  scopes: text('scopes'),
  metadataJson: text('metadata_json'),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Payments table
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  bookingId: integer('booking_id')
    .notNull()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  customerId: integer('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(), // stored in cents
  status: text('status').notNull().default('pending'),
  method: text('method'),
  transactionId: text('transaction_id'),
  invoiceNumber: text('invoice_number').unique(),
  paidAt: timestamp('paid_at', { withTimezone: false }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Finance expenses table
export const financeExpenses = pgTable('finance_expenses', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  entryDate: timestamp('entry_date', { withTimezone: false }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  category: text('category').notNull().default('general'),
  vendor: text('vendor'),
  description: text('description'),
  bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('posted'), // draft | posted | cancelled
  createdBy: text('created_by').references(() => user.id, { onDelete: 'set null' }),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Teams table
export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  name: text('name').notNull(),
  description: text('description'),
  createdBy: text('created_by')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Team members table
export const teamMembers = pgTable('team_members', {
  id: serial('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  teamId: integer('team_id')
    .notNull()
    .references(() => teams.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  role: text('role').notNull().default('member'),
  joinedAt: timestamp('joined_at', { withTimezone: false }).defaultNow().notNull(),
});

// Global self-hosted customization settings (singleton row: id=1)
export const appSettings = pgTable('app_settings', {
  id: integer('id').primaryKey(),
  syncUuid: text('sync_uuid').notNull().unique().default(sql`gen_random_uuid()::text`),
  appName: text('app_name').notNull().default('Inventory System'),
  appTagline: text('app_tagline').notNull().default('Manage inventory, bookings, and payments'),
  logoUrl: text('logo_url'),
  faviconUrl: text('favicon_url'),
  themeMode: text('theme_mode').notNull().default('system'), // system | light | dark
  accentColor: text('accent_color').notNull().default('#22a06b'),
  backgroundMode: text('background_mode').notNull().default('image'), // gradient | image | solid
  backgroundImageUrl: text('background_image_url'),
  backgroundGradientFrom: text('background_gradient_from').notNull().default('#22a06b'),
  backgroundGradientTo: text('background_gradient_to').notNull().default('#000000'),
  backgroundOverlayOpacity: integer('background_overlay_opacity').notNull().default(10), // 0-100
  density: text('density').notNull().default('comfortable'), // compact | comfortable | spacious
  radius: text('radius').notNull().default('md'), // sm | md | lg
  locale: text('locale').notNull().default('en-US'),
  timezone: text('timezone').notNull().default('UTC'),
  dateFormat: text('date_format').notNull().default('yyyy-MM-dd'),
  financeCurrencyCode: text('finance_currency_code').notNull().default('PGK'),
  enableGoogleCalendar: boolean('enable_google_calendar').notNull().default(false),
  enableMicrosoftTeams: boolean('enable_microsoft_teams').notNull().default(false),
  bookingSyncIntervalSeconds: integer('booking_sync_interval_seconds')
    .notNull()
    .default(60),
  nasRootPath: text('nas_root_path').notNull().default('/mnt/hybrid-nas/projects'),
  enableProjectStorage: boolean('enable_project_storage').notNull().default(true),
  allowSmallFileUploads: boolean('allow_small_file_uploads').notNull().default(true),
  smallUploadMaxMb: integer('small_upload_max_mb').notNull().default(50),
  deploymentMode: text('deployment_mode').notNull().default('standalone'), // standalone | cloud_hub | onprem_edge
  instanceId: text('instance_id').notNull().default('local-instance'),
  instanceName: text('instance_name').notNull().default('Local Instance'),
  hybridSyncEnabled: boolean('hybrid_sync_enabled').notNull().default(false),
  hybridSyncHubUrl: text('hybrid_sync_hub_url'),
  hybridSyncIntervalSeconds: integer('hybrid_sync_interval_seconds').notNull().default(60),
  hybridSyncBatchSize: integer('hybrid_sync_batch_size').notNull().default(200),
  hybridSyncTimeoutSeconds: integer('hybrid_sync_timeout_seconds').notNull().default(15),
  hybridSyncMaxRetries: integer('hybrid_sync_max_retries').notNull().default(5),
  hybridSyncBackoffSeconds: integer('hybrid_sync_backoff_seconds').notNull().default(10),
  hybridSyncPushEnabled: boolean('hybrid_sync_push_enabled').notNull().default(true),
  hybridSyncPullEnabled: boolean('hybrid_sync_pull_enabled').notNull().default(true),
  hybridSyncIncludeSettings: boolean('hybrid_sync_include_settings').notNull().default(true),
  hybridSyncIncludeSmallUploads: boolean('hybrid_sync_include_small_uploads')
    .notNull()
    .default(true),
  hybridSyncSmallUploadMaxMb: integer('hybrid_sync_small_upload_max_mb')
    .notNull()
    .default(25),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  readOnlyMode: boolean('read_only_mode').notNull().default(false),
  maintenanceBanner: text('maintenance_banner').notNull().default(''),
  activityRetentionDays: integer('activity_retention_days').notNull().default(180),
  conflictRetentionDays: integer('conflict_retention_days').notNull().default(180),
  tombstoneRetentionDays: integer('tombstone_retention_days').notNull().default(90),
  cmsEnabled: boolean('cms_enabled').notNull().default(false),
  cmsProvider: text('cms_provider').notNull().default('generic'),
  cmsBaseUrl: text('cms_base_url'),
  cmsContentEndpoint: text('cms_content_endpoint'),
  cmsCacheTtlSeconds: integer('cms_cache_ttl_seconds').notNull().default(300),
  cmsWebhookEnabled: boolean('cms_webhook_enabled').notNull().default(true),
  cmsLastSyncedAt: timestamp('cms_last_synced_at', { withTimezone: false }),
  cmsSyncStatus: text('cms_sync_status').notNull().default('idle'),
  cmsSyncError: text('cms_sync_error'),
  cmsApiTokenEncrypted: text('cms_api_token_encrypted'),
  cmsWebhookSecretEncrypted: text('cms_webhook_secret_encrypted'),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// CMS content cache scoped by page (home/login)
export const cmsContentCache = pgTable('cms_content_cache', {
  id: serial('id').primaryKey(),
  scope: text('scope').notNull().unique(), // home | login
  payload: text('payload').notNull(),
  etag: text('etag'),
  lastModified: text('last_modified'),
  fetchedAt: timestamp('fetched_at', { withTimezone: false }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: false }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).notNull().defaultNow(),
});

// Hybrid sync trusted peers (cloud side)
export const hybridSyncPeers = pgTable('hybrid_sync_peers', {
  id: serial('id').primaryKey(),
  nodeId: text('node_id').notNull().unique(),
  displayName: text('display_name').notNull(),
  keyHash: text('key_hash').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: false }),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Hybrid sync connection (edge side singleton)
export const hybridSyncConnection = pgTable('hybrid_sync_connection', {
  id: integer('id').primaryKey(),
  hubUrl: text('hub_url'),
  peerNodeId: text('peer_node_id'),
  apiKeyEncrypted: text('api_key_encrypted'),
  enabled: boolean('enabled').notNull().default(false),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Canonical change log used for push/pull cursors
export const hybridSyncChanges = pgTable(
  'hybrid_sync_changes',
  {
    id: serial('id').primaryKey(),
    sourceNodeId: text('source_node_id').notNull(),
    sourceChangeId: text('source_change_id').notNull(),
    entity: text('entity').notNull(),
    op: text('op').notNull(), // upsert | delete
    syncUuid: text('sync_uuid').notNull(),
    payload: text('payload'),
    occurredAt: timestamp('occurred_at', { withTimezone: false }).notNull().defaultNow(),
    direction: text('direction').notNull().default('local'), // local | relay
    publishedAt: timestamp('published_at', { withTimezone: false }),
    createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow(),
  },
  (table) => ({
    sourceChangeUnique: unique('hybrid_sync_changes_source_change_unique').on(
      table.sourceNodeId,
      table.sourceChangeId
    ),
  })
);

// Per peer push/pull cursors and health
export const hybridSyncState = pgTable('hybrid_sync_state', {
  id: serial('id').primaryKey(),
  peerNodeId: text('peer_node_id').notNull().unique(),
  lastPushedLocalChangeId: integer('last_pushed_local_change_id').notNull().default(0),
  lastPulledRemoteChangeId: integer('last_pulled_remote_change_id').notNull().default(0),
  initialSeedCompleted: boolean('initial_seed_completed').notNull().default(false),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: false }),
  lastFailureAt: timestamp('last_failure_at', { withTimezone: false }),
  lastError: text('last_error'),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: false }).notNull().defaultNow(),
});

// Idempotency ledger for applied remote events
export const hybridSyncApplied = pgTable(
  'hybrid_sync_applied',
  {
    id: serial('id').primaryKey(),
    sourceNodeId: text('source_node_id').notNull(),
    sourceChangeId: text('source_change_id').notNull(),
    entity: text('entity').notNull(),
    syncUuid: text('sync_uuid').notNull(),
    appliedAt: timestamp('applied_at', { withTimezone: false }).notNull().defaultNow(),
  },
  (table) => ({
    appliedUnique: unique('hybrid_sync_applied_source_change_unique').on(
      table.sourceNodeId,
      table.sourceChangeId
    ),
  })
);

// Conflict log (LWW + cloud tiebreak)
export const hybridSyncConflicts = pgTable('hybrid_sync_conflicts', {
  id: serial('id').primaryKey(),
  peerNodeId: text('peer_node_id').notNull(),
  entity: text('entity').notNull(),
  syncUuid: text('sync_uuid').notNull(),
  localUpdatedAt: timestamp('local_updated_at', { withTimezone: false }),
  remoteUpdatedAt: timestamp('remote_updated_at', { withTimezone: false }),
  winner: text('winner').notNull(), // local | remote
  reason: text('reason').notNull(),
  localPayload: text('local_payload'),
  remotePayload: text('remote_payload'),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow(),
});

// Delete tombstones for stale update protection
export const hybridSyncTombstones = pgTable(
  'hybrid_sync_tombstones',
  {
    id: serial('id').primaryKey(),
    entity: text('entity').notNull(),
    syncUuid: text('sync_uuid').notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: false }).notNull(),
    sourceNodeId: text('source_node_id').notNull(),
    sourceChangeId: text('source_change_id').notNull(),
    payload: text('payload'),
    createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow(),
  },
  (table) => ({
    tombstoneUnique: unique('hybrid_sync_tombstones_entity_uuid_unique').on(
      table.entity,
      table.syncUuid
    ),
  })
);

// Small file relay queue metadata
export const hybridSyncFileQueue = pgTable('hybrid_sync_file_queue', {
  id: serial('id').primaryKey(),
  sourceNodeId: text('source_node_id').notNull(),
  entity: text('entity').notNull().default('project_assets'),
  assetSyncUuid: text('asset_sync_uuid').notNull(),
  status: text('status').notNull().default('pending'), // pending | synced | error
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  fileData: text('file_data'),
  fileMimeType: text('file_mime_type'),
  fileSizeBytes: integer('file_size_bytes'),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).notNull().defaultNow(),
});

// Replay protection nonce store
export const hybridSyncNonces = pgTable(
  'hybrid_sync_nonces',
  {
    id: serial('id').primaryKey(),
    nodeId: text('node_id').notNull(),
    nonce: text('nonce').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: false }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow(),
  },
  (table) => ({
    nonceUnique: unique('hybrid_sync_nonces_node_nonce_unique').on(table.nodeId, table.nonce),
  })
);
