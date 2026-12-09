import * as XLSX from 'xlsx';
import {
  INVENTORY_ITEM_TYPES,
  type InventoryItemType,
} from '@/lib/booking-types';

export const INVENTORY_FILE_MAX_SIZE_BYTES = 8 * 1024 * 1024; // 8MB
export const INVENTORY_IMPORT_MAX_ROWS = 2000;

export const INVENTORY_FILE_COLUMNS = [
  'barcode',
  'name',
  'description',
  'category',
  'serialNumber',
  'model',
  'yearPurchased',
  'depreciationRate',
  'specsJson',
  'itemType',
  'quantity',
  'available',
  'price',
  'status',
  'imageUrl',
] as const;

export type InventoryExportFormat = 'csv' | 'xlsx';

export type InventoryRoundTripRow = {
  barcode: string;
  name: string;
  description: string;
  category: string;
  serialNumber: string;
  model: string;
  yearPurchased: number | '';
  depreciationRate: number;
  specsJson: string;
  itemType: InventoryItemType;
  quantity: number;
  available: number;
  price: number;
  status: string;
  imageUrl: string;
};

export type ParsedInventoryUpload = {
  format: InventoryExportFormat;
  rows: Array<Record<string, unknown>>;
};

const KNOWN_ITEM_TYPES = new Set<string>(INVENTORY_ITEM_TYPES);
const KNOWN_ITEM_STATUSES = new Set(['available', 'maintenance', 'retired']);

const toTrimmedText = (value: unknown) => {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
};

const parseInteger = (value: unknown) => {
  const normalized = toTrimmedText(value);
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed);
};

const parseNumber = (value: unknown) => {
  const normalized = toTrimmedText(value);
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
};

const normalizeHeaderKey = (header: string) =>
  header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const valueFrom = (row: Record<string, unknown>, ...keys: string[]) => {
  const keySet = new Set(keys.map(normalizeHeaderKey));
  for (const [rawKey, value] of Object.entries(row)) {
    if (keySet.has(normalizeHeaderKey(rawKey))) {
      return value;
    }
  }
  return undefined;
};

export const parseInventoryExportFormat = (
  raw: string | null | undefined
): InventoryExportFormat => {
  if (!raw) return 'csv';
  const normalized = raw.trim().toLowerCase();
  return normalized === 'xlsx' ? 'xlsx' : 'csv';
};

export const fileExtensionForFormat = (format: InventoryExportFormat) =>
  format === 'xlsx' ? 'xlsx' : 'csv';

export const contentTypeForFormat = (format: InventoryExportFormat) =>
  format === 'xlsx'
    ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : 'text/csv; charset=utf-8';

export const escapeSpreadsheetFormula = (value: string) =>
  /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value) ? `'${value}` : value;

export const readInventoryUpload = async (
  fileName: string,
  fileBuffer: Buffer
): Promise<ParsedInventoryUpload> => {
  const lowerName = fileName.toLowerCase();
  const format: InventoryExportFormat = lowerName.endsWith('.xlsx') ? 'xlsx' : 'csv';

  const workbook = XLSX.read(fileBuffer, {
    type: 'buffer',
    raw: false,
    dense: true,
    sheets: 0,
    sheetRows: INVENTORY_IMPORT_MAX_ROWS + 2,
  });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { format, rows: [] };
  }
  const firstSheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
    defval: '',
    raw: false,
  });
  return { format, rows };
};

export const rowsToWorkbookBuffer = (
  rows: InventoryRoundTripRow[],
  format: InventoryExportFormat,
  sheetName = 'Inventory'
) => {
  const exportRows = format === 'csv'
    ? rows.map((row) => Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key, typeof value === 'string' ? escapeSpreadsheetFormula(value) : value,
        ])
      ))
    : rows;
  const worksheet = XLSX.utils.json_to_sheet(exportRows, {
    header: [...INVENTORY_FILE_COLUMNS],
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  return XLSX.write(workbook, {
    type: 'buffer',
    bookType: format === 'xlsx' ? 'xlsx' : 'csv',
  }) as Buffer;
};

export const buildInventoryTemplateRows = (
  itemType: InventoryItemType
): InventoryRoundTripRow[] => [
  {
    barcode: itemType === 'fixed_asset' ? 'FA-0001' : 'CON-0001',
    name:
      itemType === 'fixed_asset'
        ? 'Camera Body'
        : 'Gaffer Tape Roll',
    description:
      itemType === 'fixed_asset'
        ? 'Primary camera asset'
        : 'Single-use consumable',
    category: itemType === 'fixed_asset' ? 'Production' : 'Supplies',
    serialNumber: itemType === 'fixed_asset' ? 'SN-0001' : '',
    model: itemType === 'fixed_asset' ? 'Sony FX3' : '',
    yearPurchased: itemType === 'fixed_asset' ? new Date().getFullYear() : '',
    depreciationRate: itemType === 'fixed_asset' ? 20 : 0,
    specsJson:
      itemType === 'fixed_asset'
        ? '{"profile":"camera","sensor":"Full Frame","video":"4K"}'
        : '',
    itemType,
    quantity: itemType === 'fixed_asset' ? 4 : 120,
    available: itemType === 'fixed_asset' ? 4 : 120,
    price: itemType === 'fixed_asset' ? 1850 : 7.5,
    status: 'available',
    imageUrl: '',
  },
];

export type NormalizedInventoryImportRow = {
  barcode: string;
  name: string;
  description: string | null;
  category: string | null;
  serialNumber: string | null;
  model: string | null;
  yearPurchased: number | null;
  depreciationRate: number;
  specsJson: string | null;
  itemType: InventoryItemType;
  quantity: number;
  available: number;
  priceCents: number;
  status: string;
  imageUrl: string | null;
};

export const normalizeInventoryImportRow = (
  row: Record<string, unknown>,
  fallbackItemType: InventoryItemType
):
  | { ok: true; value: NormalizedInventoryImportRow }
  | { ok: false; message: string } => {
  const barcode = toTrimmedText(valueFrom(row, 'barcode', 'bar_code'));
  const name = toTrimmedText(valueFrom(row, 'name', 'item_name'));
  const price = parseNumber(valueFrom(row, 'price', 'price_usd'));
  const quantity = parseInteger(valueFrom(row, 'quantity', 'qty', 'stockonhand'));
  const availableRaw = parseInteger(
    valueFrom(row, 'available', 'availableqty', 'available_quantity')
  );
  const rawStatus = toTrimmedText(valueFrom(row, 'status')).toLowerCase();
  const status = rawStatus || 'available';
  const description = toTrimmedText(valueFrom(row, 'description')) || null;
  const category = toTrimmedText(valueFrom(row, 'category')) || null;
  const imageUrl = toTrimmedText(valueFrom(row, 'imageurl', 'image_url')) || null;
  const serialNumber = toTrimmedText(
    valueFrom(row, 'serialnumber', 'serial_number', 'serial')
  ) || null;
  const model = toTrimmedText(valueFrom(row, 'model', 'modelname', 'model_name')) || null;
  const yearPurchasedRaw = parseInteger(
    valueFrom(row, 'yearpurchased', 'year_purchased', 'purchaseyear')
  );
  const depreciationRaw = parseNumber(
    valueFrom(row, 'depreciationrate', 'depreciation_rate', 'depreciation')
  );
  const specsRaw = toTrimmedText(valueFrom(row, 'specsjson', 'specs_json', 'specs'));

  const rowItemTypeText = toTrimmedText(valueFrom(row, 'itemtype', 'item_type'));
  const itemType = KNOWN_ITEM_TYPES.has(rowItemTypeText)
    ? (rowItemTypeText as InventoryItemType)
    : fallbackItemType;

  const yearPurchased =
    itemType === 'fixed_asset' && yearPurchasedRaw !== null ? yearPurchasedRaw : null;
  if (yearPurchased !== null && (yearPurchased < 1900 || yearPurchased > 2100)) {
    return { ok: false, message: 'yearPurchased must be between 1900 and 2100' };
  }

  const depreciationRate =
    itemType === 'fixed_asset' && depreciationRaw !== null
      ? Math.round(depreciationRaw)
      : 0;
  if (depreciationRate < 0 || depreciationRate > 100) {
    return { ok: false, message: 'depreciationRate must be between 0 and 100' };
  }

  let specsJson: string | null = null;
  if (itemType === 'fixed_asset' && specsRaw) {
    try {
      const parsed = JSON.parse(specsRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        specsJson = JSON.stringify(parsed);
      } else {
        specsJson = JSON.stringify({ notes: specsRaw });
      }
    } catch {
      specsJson = JSON.stringify({ notes: specsRaw });
    }
  }

  if (!barcode) {
    return { ok: false, message: 'barcode is required' };
  }
  if (!name) {
    return { ok: false, message: 'name is required' };
  }
  if (price === null || price < 0) {
    return { ok: false, message: 'price must be a non-negative number' };
  }
  if (quantity === null || quantity < 0) {
    return { ok: false, message: 'quantity must be a non-negative integer' };
  }

  const available = availableRaw === null ? quantity : availableRaw;
  if (available < 0) {
    return { ok: false, message: 'available must be a non-negative integer' };
  }
  if (available > quantity) {
    return { ok: false, message: 'available cannot exceed quantity' };
  }
  if (!KNOWN_ITEM_STATUSES.has(status)) {
    return { ok: false, message: 'status must be available, maintenance, or retired' };
  }

  return {
    ok: true,
    value: {
      barcode,
      name,
      description,
      category,
      serialNumber: itemType === 'fixed_asset' ? serialNumber : null,
      model: itemType === 'fixed_asset' ? model : null,
      yearPurchased,
      depreciationRate,
      specsJson,
      itemType,
      quantity,
      available,
      priceCents: Math.round(price * 100),
      status,
      imageUrl,
    },
  };
};

export const inventoryDbRowsToRoundTripRows = (
  rows: Array<{
    barcode: string | null;
    name: string;
    description: string | null;
    category: string | null;
    serialNumber: string | null;
    model: string | null;
    yearPurchased: number | null;
    depreciationRate: number | null;
    specsJson: string | null;
    itemType: string;
    quantity: number;
    available: number;
    price: number;
    status: string;
    imageUrl: string | null;
  }>
): InventoryRoundTripRow[] =>
  rows.map((row) => ({
    barcode: row.barcode || '',
    name: row.name,
    description: row.description || '',
    category: row.category || '',
    serialNumber: row.serialNumber || '',
    model: row.model || '',
    yearPurchased:
      row.yearPurchased && Number.isFinite(row.yearPurchased) ? row.yearPurchased : '',
    depreciationRate: Number.isFinite(Number(row.depreciationRate))
      ? Math.max(0, Math.min(100, Math.round(Number(row.depreciationRate || 0))))
      : 0,
    specsJson: row.specsJson || '',
    itemType: KNOWN_ITEM_TYPES.has(row.itemType)
      ? (row.itemType as InventoryItemType)
      : 'fixed_asset',
    quantity: row.quantity,
    available: row.available,
    price: row.price / 100,
    status: row.status,
    imageUrl: row.imageUrl || '',
  }));
