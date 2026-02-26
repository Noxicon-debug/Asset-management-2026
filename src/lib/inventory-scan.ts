import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { inventoryActivity, inventoryItems } from '@/db/schema';

export type InventoryScanAction = 'checkin' | 'checkout';

class InventoryScanError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const clampQuantity = (value: unknown) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1;
  const rounded = Math.round(parsed);
  if (rounded < 1) return 1;
  if (rounded > 1000) return 1000;
  return rounded;
};

export const applyInventoryBarcodeAction = async (payload: {
  barcode: string;
  quantity?: number;
  action: InventoryScanAction;
  actorUserId: string | null;
  source?: string;
  message?: string | null;
}) => {
  const barcode = payload.barcode.trim();
  if (!barcode) {
    throw new InventoryScanError('barcode is required', 400);
  }

  const quantity = clampQuantity(payload.quantity);

  return db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(inventoryItems)
      .where(eq(inventoryItems.barcode, barcode))
      .limit(1);

    if (!item) {
      throw new InventoryScanError('Inventory item not found for barcode', 404);
    }

    if (payload.action === 'checkin' && item.itemType === 'consumable') {
      throw new InventoryScanError(
        'Consumable check-in is not allowed by default policy',
        400
      );
    }

    if (payload.action === 'checkout' && item.status !== 'available') {
      throw new InventoryScanError(
        `Item status is ${item.status}. Only available items can be checked out.`,
        400
      );
    }

    if (payload.action === 'checkin' && item.status === 'retired') {
      throw new InventoryScanError(
        'Retired items cannot be checked in via barcode operation',
        400
      );
    }

    if (payload.action === 'checkout') {
      if (item.available < quantity) {
        throw new InventoryScanError('Insufficient available quantity', 400);
      }
      if (item.itemType === 'consumable' && item.quantity < quantity) {
        throw new InventoryScanError('Insufficient consumable stock on hand', 400);
      }
    }

    if (payload.action === 'checkin' && item.itemType === 'fixed_asset') {
      if (item.available + quantity > item.quantity) {
        throw new InventoryScanError(
          'Check-in would exceed total fixed asset quantity',
          400
        );
      }
    }

    const updatePayload =
      payload.action === 'checkin'
        ? {
            available: sql`${inventoryItems.available} + ${quantity}`,
            updatedAt: new Date(),
          }
        : item.itemType === 'consumable'
          ? {
              available: sql`${inventoryItems.available} - ${quantity}`,
              quantity: sql`${inventoryItems.quantity} - ${quantity}`,
              updatedAt: new Date(),
            }
          : {
              available: sql`${inventoryItems.available} - ${quantity}`,
              updatedAt: new Date(),
            };

    const [updatedItem] = await tx
      .update(inventoryItems)
      .set(updatePayload)
      .where(eq(inventoryItems.id, item.id))
      .returning();

    const directionText = payload.action === 'checkin' ? 'checked in' : 'checked out';
    await tx.insert(inventoryActivity).values({
      inventoryItemId: item.id,
      actorUserId: payload.actorUserId,
      action: `inventory.scan.${payload.action}`,
      quantity,
      source: payload.source || 'barcode_scan',
      message:
        payload.message?.trim() ||
        `${item.name} ${directionText} via barcode scan (${barcode})`,
    });

    return {
      item: updatedItem,
      action: payload.action,
      quantity,
      message: `${item.name} ${directionText}`,
    };
  });
};

export const isInventoryScanError = (error: unknown): error is InventoryScanError =>
  error instanceof InventoryScanError;
