export const INVENTORY_ITEM_TYPES = ['fixed_asset', 'consumable'] as const;
export const BOOKING_TARGET_TYPES = ['asset', 'package'] as const;
export const BOOKING_LIFECYCLE_STATUSES = [
  'draft',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
] as const;
export const BOOKING_EXTERNAL_PROVIDERS = ['google', 'microsoft'] as const;

export type InventoryItemType = (typeof INVENTORY_ITEM_TYPES)[number];
export type BookingTargetType = (typeof BOOKING_TARGET_TYPES)[number];
export type BookingLifecycleStatus = (typeof BOOKING_LIFECYCLE_STATUSES)[number];
export type BookingExternalProvider = (typeof BOOKING_EXTERNAL_PROVIDERS)[number];

export type BookingParticipantPayload = {
  name: string;
  email: string;
  role?: string;
  responseStatus?: string;
};

export type BookingChecklistPayload = {
  title: string;
};

export type PackageComponentInput = {
  itemId: number;
  quantity: number;
};

export type ProvidersInput = BookingExternalProvider[];

const VALID_STATUS_SET = new Set<string>(BOOKING_LIFECYCLE_STATUSES);
const VALID_TARGET_SET = new Set<string>(BOOKING_TARGET_TYPES);
const VALID_ITEM_TYPE_SET = new Set<string>(INVENTORY_ITEM_TYPES);
const VALID_PROVIDER_SET = new Set<string>(BOOKING_EXTERNAL_PROVIDERS);

export const STATUS_TRANSITIONS: Record<BookingLifecycleStatus, BookingLifecycleStatus[]> = {
  draft: ['confirmed', 'cancelled'],
  confirmed: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export const isTerminalStatus = (status: BookingLifecycleStatus) =>
  status === 'completed' || status === 'cancelled';

export const isValidBookingStatus = (value: unknown): value is BookingLifecycleStatus =>
  typeof value === 'string' && VALID_STATUS_SET.has(value);

export const isValidBookingTargetType = (value: unknown): value is BookingTargetType =>
  typeof value === 'string' && VALID_TARGET_SET.has(value);

export const isValidInventoryItemType = (value: unknown): value is InventoryItemType =>
  typeof value === 'string' && VALID_ITEM_TYPE_SET.has(value);

export const isValidProvider = (value: unknown): value is BookingExternalProvider =>
  typeof value === 'string' && VALID_PROVIDER_SET.has(value);

export const parseProviders = (value: unknown): BookingExternalProvider[] => {
  if (!Array.isArray(value)) return [];
  const providers = value.filter(isValidProvider);
  return Array.from(new Set(providers));
};

export const canTransitionBookingStatus = (
  fromStatus: BookingLifecycleStatus,
  toStatus: BookingLifecycleStatus
) => STATUS_TRANSITIONS[fromStatus].includes(toStatus);
