import { InventoryManagementPage } from '@/components/inventory/inventory-management-page';

export default function FixedAssetsPage() {
  return (
    <InventoryManagementPage
      itemType="fixed_asset"
      pageTitle="Fixed Assets"
      pageDescription="Manage durable assets that are booked and returned."
    />
  );
}
