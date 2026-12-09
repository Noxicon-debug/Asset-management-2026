"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Boxes, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

type PackageComponent = {
  itemId: number;
  itemName: string;
  itemType: string;
  quantity: number;
  available: number;
};

type PackageRecord = {
  id: number;
  name: string;
  description: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  components: PackageComponent[];
};

type InventoryOption = {
  id: number;
  name: string;
  itemType: string;
  available: number;
  status: string;
};

type ComponentEditorItem = {
  itemId: string;
  quantity: string;
};

export default function PackagesPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [packages, setPackages] = useState<PackageRecord[]>([]);
  const [inventoryOptions, setInventoryOptions] = useState<InventoryOption[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<PackageRecord | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    status: 'active',
  });
  const [components, setComponents] = useState<ComponentEditorItem[]>([{ itemId: '', quantity: '1' }]);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login');
    }
  }, [isPending, router, session]);

  useEffect(() => {
    if (session?.user) {
      void fetchData();
    }
  }, [session]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [packagesRes, inventoryRes] = await Promise.all([
        fetch('/api/packages'),
        fetch('/api/inventory'),
      ]);
      if (!packagesRes.ok || !inventoryRes.ok) {
        throw new Error('Failed to fetch packages data');
      }
      const [packagesData, inventoryData] = await Promise.all([
        packagesRes.json(),
        inventoryRes.json(),
      ]);
      setPackages(packagesData);
      setInventoryOptions(inventoryData);
    } catch (error) {
      toast.error('Failed to load packages data');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setEditingPackage(null);
    setFormData({
      name: '',
      description: '',
      status: 'active',
    });
    setComponents([{ itemId: '', quantity: '1' }]);
  };

  const openCreateDialog = () => {
    resetForm();
    setDialogOpen(true);
  };

  const openEditDialog = (pkg: PackageRecord) => {
    setEditingPackage(pkg);
    setFormData({
      name: pkg.name,
      description: pkg.description || '',
      status: pkg.status,
    });
    setComponents(
      pkg.components.length > 0
        ? pkg.components.map((component) => ({
            itemId: String(component.itemId),
            quantity: String(component.quantity),
          }))
        : [{ itemId: '', quantity: '1' }]
    );
    setDialogOpen(true);
  };

  const componentValidation = useMemo(() => {
    const seen = new Set<number>();
    const normalized: Array<{ itemId: number; quantity: number }> = [];

    for (let index = 0; index < components.length; index += 1) {
      const component = components[index];
      const itemIdRaw = component.itemId.trim();
      const quantityRaw = component.quantity.trim();

      if (!itemIdRaw && !quantityRaw) continue;

      const itemId = Number(itemIdRaw);
      const quantity = Number(quantityRaw);

      if (!Number.isInteger(itemId) || itemId <= 0) {
        return {
          components: [] as Array<{ itemId: number; quantity: number }>,
          error: `Component #${index + 1}: select a valid inventory item`,
        };
      }
      if (!Number.isInteger(quantity) || quantity <= 0) {
        return {
          components: [] as Array<{ itemId: number; quantity: number }>,
          error: `Component #${index + 1}: quantity must be a positive integer`,
        };
      }
      if (seen.has(itemId)) {
        return {
          components: [] as Array<{ itemId: number; quantity: number }>,
          error: `Component #${index + 1}: duplicate inventory item selected`,
        };
      }

      seen.add(itemId);
      normalized.push({ itemId, quantity });
    }

    if (normalized.length === 0) {
      return {
        components: [] as Array<{ itemId: number; quantity: number }>,
        error: 'Add at least one package component',
      };
    }

    return { components: normalized, error: null as string | null };
  }, [components]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      toast.error('Package name is required');
      return;
    }
    if (componentValidation.error) {
      toast.error(componentValidation.error);
      return;
    }

    try {
      const response = await fetch(
        editingPackage ? `/api/packages/${editingPackage.id}` : '/api/packages',
        {
          method: editingPackage ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formData.name,
            description: formData.description,
            status: formData.status,
            components: componentValidation.components,
          }),
        }
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to save package');
      }

      toast.success(editingPackage ? 'Package updated' : 'Package created');
      setDialogOpen(false);
      resetForm();
      await fetchData();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to save package');
      console.error(error);
    }
  };

  const handleDelete = async (pkg: PackageRecord) => {
    if (!confirm(`Delete package "${pkg.name}"?`)) return;
    try {
      const response = await fetch(`/api/packages/${pkg.id}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to delete package');
      }
      toast.success('Package deleted');
      await fetchData();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to delete package');
      console.error(error);
    }
  };

  const filteredPackages = packages.filter((pkg) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      pkg.name.toLowerCase().includes(q) ||
      (pkg.description || '').toLowerCase().includes(q) ||
      pkg.components.some((component) => component.itemName.toLowerCase().includes(q))
    );
  });

  if (isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto"></div>
          <p className="mt-4 text-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!session?.user) return null;

  return (
    <div
      className="min-h-screen relative"
      style={{
        background:
          'var(--workspace-background)',
      }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: 'var(--app-bg-image)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          opacity: 'var(--app-bg-overlay-opacity)',
        }}
      />

      <div className="relative z-10 p-4 md:p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" className="border-border text-foreground hover:bg-muted">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-2 text-foreground">
                <Boxes className="h-8 w-8 text-primary" />
                Packages
              </h1>
              <p className="text-muted-foreground mt-1">
                Build reusable inventory packages from fixed assets and consumables.
              </p>
            </div>
            <Button
              className="bg-primary hover:bg-primary/85 text-primary-foreground"
              onClick={openCreateDialog}
            >
              <Plus className="h-4 w-4 mr-2" />
              New Package
            </Button>
          </div>

          <Card className="mb-6 bg-card border-border">
            <CardContent className="pt-6">
              <Input
                placeholder="Search packages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
              />
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground">Package Library ({filteredPackages.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-16 w-full bg-muted" />
                  ))}
                </div>
              ) : filteredPackages.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground">No packages found</div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border">
                        <TableHead className="text-muted-foreground">Name</TableHead>
                        <TableHead className="text-muted-foreground">Status</TableHead>
                        <TableHead className="text-muted-foreground">Components</TableHead>
                        <TableHead className="text-muted-foreground">Updated</TableHead>
                        <TableHead className="text-right text-muted-foreground">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredPackages.map((pkg) => (
                        <TableRow key={pkg.id} className="border-border">
                          <TableCell className="text-foreground">
                            <div className="font-medium">{pkg.name}</div>
                            {pkg.description ? (
                              <div className="text-xs text-muted-foreground mt-1">{pkg.description}</div>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={pkg.status === 'active' ? 'default' : 'secondary'}
                            >
                              {pkg.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            <div className="space-y-1">
                              {pkg.components.slice(0, 3).map((component) => (
                                <div key={`${pkg.id}-${component.itemId}`} className="text-xs">
                                  {component.itemName} x {component.quantity}
                                </div>
                              ))}
                              {pkg.components.length > 3 ? (
                                <div className="text-xs text-muted-foreground">
                                  +{pkg.components.length - 3} more
                                </div>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            {new Date(pkg.updatedAt).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-foreground hover:bg-muted"
                                onClick={() => openEditDialog(pkg)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-foreground hover:bg-muted"
                                onClick={() => handleDelete(pkg)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-popover border-border text-foreground">
          <DialogHeader>
            <DialogTitle className="text-foreground">
              {editingPackage ? 'Edit Package' : 'Create Package'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="package-name" className="text-foreground">Package Name *</Label>
              <Input
                id="package-name"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                className="bg-muted border-border text-foreground"
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="package-desc" className="text-foreground">Description</Label>
              <Input
                id="package-desc"
                value={formData.description}
                onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                className="bg-muted border-border text-foreground"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="package-status" className="text-foreground">Status</Label>
              <select
                id="package-status"
                value={formData.status}
                onChange={(e) => setFormData((prev) => ({ ...prev, status: e.target.value }))}
                className="w-full h-10 px-3 rounded-md border border-border bg-muted text-foreground"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-foreground">Components *</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="border-border text-foreground hover:bg-muted"
                  onClick={() => setComponents((prev) => [...prev, { itemId: '', quantity: '1' }])}
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Add Component
                </Button>
              </div>

              {components.map((component, index) => (
                <div key={index} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-7">
                    <Label className="text-xs text-muted-foreground">Inventory Item</Label>
                    <select
                      value={component.itemId}
                      onChange={(e) =>
                        setComponents((prev) =>
                          prev.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, itemId: e.target.value } : entry
                          )
                        )
                      }
                      className="w-full h-10 px-3 rounded-md border border-border bg-muted text-foreground"
                    >
                      <option value="">Select item...</option>
                      {inventoryOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name} ({option.itemType}, avail: {option.available})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <Label className="text-xs text-muted-foreground">Qty</Label>
                    <Input
                      type="number"
                      min="1"
                      value={component.quantity}
                      onChange={(e) =>
                        setComponents((prev) =>
                          prev.map((entry, entryIndex) =>
                            entryIndex === index ? { ...entry, quantity: e.target.value } : entry
                          )
                        )
                      }
                      className="bg-muted border-border text-foreground"
                    />
                  </div>
                  <div className="col-span-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-foreground hover:bg-muted"
                      disabled={components.length === 1}
                      onClick={() =>
                        setComponents((prev) => prev.filter((_, entryIndex) => entryIndex !== index))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                className="border-border text-foreground hover:bg-muted"
                onClick={() => {
                  setDialogOpen(false);
                  resetForm();
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-primary hover:bg-primary/85 text-primary-foreground"
              >
                {editingPackage ? 'Update Package' : 'Create Package'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
