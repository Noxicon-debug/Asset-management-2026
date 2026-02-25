import { InventoryManagementPage } from '@/components/inventory/inventory-management-page';

export default function ConsumablesPage() {
  return (
    <InventoryManagementPage
      itemType="consumable"
      pageTitle="Consumables"
      pageDescription="Manage one-time-use stock items and availability."
    />
  );
}
