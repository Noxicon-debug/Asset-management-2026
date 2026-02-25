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
  name: text('name').notNull(),
  description: text('description'),
  barcode: text('barcode').unique(),
  category: text('category'),
  itemType: text('item_type').notNull().default('fixed_asset'), // fixed_asset | consumable
  quantity: integer('quantity').notNull().default(0),
  available: integer('available').notNull().default(0),
  price: integer('price').notNull(), // stored in cents
  status: text('status').notNull().default('available'),
  imageUrl: text('image_url'),
  createdAt: timestamp('created_at', { withTimezone: false }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});

// Packages table
export const packages = pgTable('packages', {
  id: serial('id').primaryKey(),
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

// Payments table
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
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

// Teams table
export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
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
  enableGoogleCalendar: boolean('enable_google_calendar').notNull().default(false),
  enableMicrosoftTeams: boolean('enable_microsoft_teams').notNull().default(false),
  bookingSyncIntervalSeconds: integer('booking_sync_interval_seconds')
    .notNull()
    .default(60),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: false }).defaultNow().notNull(),
});
