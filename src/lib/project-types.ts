import { BookingExternalProvider } from '@/lib/booking-types';

export const PROJECT_STATUSES = [
  'yet_to_start',
  'pending',
  'completed',
  'cancelled',
] as const;

export const PROJECT_SERVICE_TYPES = [
  'video_production',
  'photography',
  'event_coverage',
  'social_content',
] as const;

export const PROJECT_STAGE_KEYS = [
  'booking_confirmed',
  'pre_production',
  'shoot_production',
  'ingest_backup',
  'editing_post',
  'internal_review',
  'client_review',
  'final_delivery',
  'closure',
] as const;

export const PROJECT_STAGE_STATES = ['pending', 'in_progress', 'done', 'skipped'] as const;
export const PROJECT_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const PROJECT_ASSET_TYPES = ['raw', 'select', 'edit', 'final', 'doc', 'preview'] as const;
export const PROJECT_STORAGE_MODES = ['nas_path', 'uploaded'] as const;
export const PROJECT_DELIVERY_STATUSES = [
  'sent',
  'under_review',
  'revision_requested',
  'approved',
] as const;
export const PROJECT_TARGET_PROVIDERS = ['google', 'microsoft'] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type ProjectServiceType = (typeof PROJECT_SERVICE_TYPES)[number];
export type ProjectStageKey = (typeof PROJECT_STAGE_KEYS)[number];
export type ProjectStageState = (typeof PROJECT_STAGE_STATES)[number];
export type ProjectPriority = (typeof PROJECT_PRIORITIES)[number];
export type ProjectAssetType = (typeof PROJECT_ASSET_TYPES)[number];
export type ProjectStorageMode = (typeof PROJECT_STORAGE_MODES)[number];
export type ProjectDeliveryStatus = (typeof PROJECT_DELIVERY_STATUSES)[number];
export type BookingExternalTargetProvider = (typeof PROJECT_TARGET_PROVIDERS)[number];

export type ProjectRecord = {
  id: number;
  projectCode: string;
  bookingId: number;
  customerId: number;
  serviceType: ProjectServiceType;
  title: string;
  description: string | null;
  status: ProjectStatus;
  currentStage: ProjectStageKey;
  priority: ProjectPriority;
  startDate: Date | null;
  dueDate: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ProjectTask = {
  id: number;
  projectId: number;
  stageKey: ProjectStageKey;
  title: string;
  isRequired: boolean;
  isDone: boolean;
  doneBy: string | null;
  doneAt: Date | null;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
};

export type ProjectAsset = {
  id: number;
  projectId: number;
  stageKey: ProjectStageKey;
  assetType: ProjectAssetType;
  storageMode: ProjectStorageMode;
  nasRelativePath: string | null;
  fileName: string;
  mimeType: string | null;
  sizeBytes: number | null;
  checksum: string | null;
  versionTag: string | null;
  isDeliveryAsset: boolean;
  uploadedBy: string | null;
  createdAt: Date;
};

export type ProjectDelivery = {
  id: number;
  projectId: number;
  deliveryVersion: number;
  title: string;
  deliveryPathOrLink: string;
  notes: string | null;
  sentAt: Date | null;
  sentBy: string | null;
  clientStatus: ProjectDeliveryStatus;
  approvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ProjectActivityEntry = {
  id: number;
  projectId: number;
  actorUserId: string | null;
  eventType: string;
  message: string;
  payload: string | null;
  createdAt: Date;
};

export type BookingExternalLink = {
  provider: BookingExternalProvider;
  externalEventId: string | null;
  joinUrl: string | null;
  webUrl: string | null;
  syncStatus: string;
  lastSyncedAt: Date | null;
  lastError: string | null;
};

export type IntegrationConnectionStatus = {
  provider: BookingExternalTargetProvider;
  isConnected: boolean;
  accountEmail: string | null;
  expiresAt: string | null;
  scopes: string[];
  hasRefreshToken: boolean;
  lastUpdatedAt: string | null;
};

export type ProviderOAuthState = {
  provider: BookingExternalTargetProvider;
  state: string;
  issuedAt: number;
};

const PROJECT_STATUS_SET = new Set<string>(PROJECT_STATUSES);
const PROJECT_SERVICE_SET = new Set<string>(PROJECT_SERVICE_TYPES);
const PROJECT_STAGE_KEY_SET = new Set<string>(PROJECT_STAGE_KEYS);
const PROJECT_STAGE_STATE_SET = new Set<string>(PROJECT_STAGE_STATES);
const PROJECT_PRIORITY_SET = new Set<string>(PROJECT_PRIORITIES);
const PROJECT_ASSET_TYPE_SET = new Set<string>(PROJECT_ASSET_TYPES);
const PROJECT_STORAGE_MODE_SET = new Set<string>(PROJECT_STORAGE_MODES);
const PROJECT_DELIVERY_STATUS_SET = new Set<string>(PROJECT_DELIVERY_STATUSES);
const PROVIDER_SET = new Set<string>(PROJECT_TARGET_PROVIDERS);

export const isProjectStatus = (value: unknown): value is ProjectStatus =>
  typeof value === 'string' && PROJECT_STATUS_SET.has(value);

export const isProjectServiceType = (value: unknown): value is ProjectServiceType =>
  typeof value === 'string' && PROJECT_SERVICE_SET.has(value);

export const isProjectStageKey = (value: unknown): value is ProjectStageKey =>
  typeof value === 'string' && PROJECT_STAGE_KEY_SET.has(value);

export const isProjectStageState = (value: unknown): value is ProjectStageState =>
  typeof value === 'string' && PROJECT_STAGE_STATE_SET.has(value);

export const isProjectPriority = (value: unknown): value is ProjectPriority =>
  typeof value === 'string' && PROJECT_PRIORITY_SET.has(value);

export const isProjectAssetType = (value: unknown): value is ProjectAssetType =>
  typeof value === 'string' && PROJECT_ASSET_TYPE_SET.has(value);

export const isProjectStorageMode = (value: unknown): value is ProjectStorageMode =>
  typeof value === 'string' && PROJECT_STORAGE_MODE_SET.has(value);

export const isProjectDeliveryStatus = (value: unknown): value is ProjectDeliveryStatus =>
  typeof value === 'string' && PROJECT_DELIVERY_STATUS_SET.has(value);

export const isBookingExternalTargetProvider = (
  value: unknown
): value is BookingExternalTargetProvider => typeof value === 'string' && PROVIDER_SET.has(value);

export const STAGE_DEFINITIONS: Array<{
  key: ProjectStageKey;
  label: string;
  order: number;
}> = [
  { key: 'booking_confirmed', label: 'Booking Confirmed', order: 1 },
  { key: 'pre_production', label: 'Pre-Production', order: 2 },
  { key: 'shoot_production', label: 'Shoot / Production', order: 3 },
  { key: 'ingest_backup', label: 'Ingest & Backup', order: 4 },
  { key: 'editing_post', label: 'Editing / Post', order: 5 },
  { key: 'internal_review', label: 'Internal Review', order: 6 },
  { key: 'client_review', label: 'Client Review', order: 7 },
  { key: 'final_delivery', label: 'Final Delivery', order: 8 },
  { key: 'closure', label: 'Closure', order: 9 },
];

type TemplateTask = {
  stageKey: ProjectStageKey;
  title: string;
  isRequired?: boolean;
};

type ServiceTemplate = {
  key: ProjectServiceType;
  label: string;
  tasks: TemplateTask[];
};

const baseTemplateTasks: TemplateTask[] = [
  {
    stageKey: 'booking_confirmed',
    title: 'Confirm booking scope, crew, and schedule',
  },
  {
    stageKey: 'pre_production',
    title: 'Finalize concept, script, and shot list',
  },
  {
    stageKey: 'shoot_production',
    title: 'Capture media according to production plan',
  },
  {
    stageKey: 'ingest_backup',
    title: 'Ingest and backup all captured media',
  },
  {
    stageKey: 'editing_post',
    title: 'Prepare first editable cut / selection',
  },
  {
    stageKey: 'internal_review',
    title: 'Complete internal QA and revision pass',
  },
  {
    stageKey: 'client_review',
    title: 'Share review copy and collect feedback',
  },
  {
    stageKey: 'final_delivery',
    title: 'Publish approved delivery package',
  },
  {
    stageKey: 'closure',
    title: 'Close project and archive records',
  },
];

export const SERVICE_TEMPLATES: ServiceTemplate[] = [
  {
    key: 'video_production',
    label: 'Video Production',
    tasks: [
      ...baseTemplateTasks,
      {
        stageKey: 'pre_production',
        title: 'Prepare storyboard, lighting plan, and call sheet',
      },
      {
        stageKey: 'editing_post',
        title: 'Produce final graded master and social cutdowns',
      },
    ],
  },
  {
    key: 'photography',
    label: 'Photography',
    tasks: [
      ...baseTemplateTasks,
      {
        stageKey: 'pre_production',
        title: 'Confirm shot list and styling references',
      },
      {
        stageKey: 'editing_post',
        title: 'Retouch selects and export print/web sets',
      },
    ],
  },
  {
    key: 'event_coverage',
    label: 'Event Coverage',
    tasks: [
      ...baseTemplateTasks,
      {
        stageKey: 'pre_production',
        title: 'Map event run-sheet and capture priorities',
      },
      {
        stageKey: 'shoot_production',
        title: 'Track key moments against event timeline',
      },
    ],
  },
  {
    key: 'social_content',
    label: 'Social Content',
    tasks: [
      ...baseTemplateTasks,
      {
        stageKey: 'pre_production',
        title: 'Define platform aspect ratios and content batches',
      },
      {
        stageKey: 'editing_post',
        title: 'Export platform-ready variants and captions',
      },
    ],
  },
];

export const getServiceTemplate = (serviceType: ProjectServiceType): ServiceTemplate =>
  SERVICE_TEMPLATES.find((template) => template.key === serviceType) || SERVICE_TEMPLATES[0];

export const inferServiceTypeFromNotes = (value: string | null | undefined): ProjectServiceType => {
  const raw = (value || '').toLowerCase();
  if (raw.includes('photo')) return 'photography';
  if (raw.includes('event')) return 'event_coverage';
  if (raw.includes('social')) return 'social_content';
  return 'video_production';
};

export const parseProviderList = (input: unknown): BookingExternalTargetProvider[] => {
  if (!Array.isArray(input)) return [];
  return Array.from(new Set(input.filter(isBookingExternalTargetProvider)));
};
