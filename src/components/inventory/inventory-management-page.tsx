"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Plus, Edit, Trash2, Camera, Package, Search, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import BarcodeScanner from '@/components/BarcodeScanner';
import Link from 'next/link';

interface InventoryItem {
  id: number;
  name: string;
  description: string | null;
  barcode: string | null;
  category: string | null;
  itemType: 'fixed_asset' | 'consumable';
  quantity: number;
  available: number;
  price: number;
  status: string;
  imageUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

type InventoryManagementPageProps = {
  itemType: 'fixed_asset' | 'consumable';
  pageTitle: string;
  pageDescription: string;
};

export function InventoryManagementPage({
  itemType,
  pageTitle,
  pageDescription,
}: InventoryManagementPageProps) {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showScanner, setShowScanner] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    barcode: '',
    category: '',
    quantity: 0,
    price: 0,
    status: 'available',
    imageUrl: '',
  });

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login');
    }
  }, [session, isPending, router]);

  useEffect(() => {
    if (session?.user) {
      fetchItems();
    }
  }, [session, itemType]);

  const fetchItems = async () => {
    try {
      setLoading(true);
      const query = new URLSearchParams({ type: itemType });
      if (searchQuery.trim()) query.set('search', searchQuery.trim());
      const response = await fetch(`/api/inventory?${query.toString()}`);
      if (!response.ok) throw new Error('Failed to fetch inventory');
      const data = await response.json();
      setItems(data);
    } catch (error) {
      toast.error(`Failed to load ${itemType === 'fixed_asset' ? 'fixed assets' : 'consumables'}`);
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      const url = editingItem ? `/api/inventory/${editingItem.id}` : '/api/inventory';
      const method = editingItem ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          itemType,
        }),
      });

      if (!response.ok) throw new Error('Failed to save item');

      toast.success(editingItem ? 'Item updated successfully' : 'Item added successfully');
      setShowAddDialog(false);
      setEditingItem(null);
      resetForm();
      fetchItems();
    } catch (error) {
      toast.error('Failed to save item');
      console.error(error);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this item?')) return;

    try {
      const response = await fetch(`/api/inventory/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete item');

      toast.success('Item deleted successfully');
      fetchItems();
    } catch (error) {
      toast.error('Failed to delete item');
      console.error(error);
    }
  };

  const handleEdit = (item: InventoryItem) => {
    setEditingItem(item);
    setFormData({
      name: item.name,
      description: item.description || '',
      barcode: item.barcode || '',
      category: item.category || '',
      quantity: item.quantity,
      price: item.price / 100,
      status: item.status,
      imageUrl: item.imageUrl || '',
    });
    setShowAddDialog(true);
  };

  const handleBarcodeScanned = async (barcode: string) => {
    setShowScanner(false);

    try {
      const response = await fetch(`/api/inventory/barcode/${barcode}`);
      if (response.ok) {
        const item = await response.json();
        if (item.itemType !== itemType) {
          toast.info('Barcode found in another inventory section');
          return;
        }
        handleEdit(item);
        toast.success('Item found by barcode');
      } else {
        setFormData({ ...formData, barcode });
        setShowAddDialog(true);
        toast.info('New item - barcode added to form');
      }
    } catch (error) {
      toast.error('Error looking up barcode');
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      barcode: '',
      category: '',
      quantity: 0,
      price: 0,
      status: 'available',
      imageUrl: '',
    });
  };

  const filteredItems = items.filter((item) => {
    const q = searchQuery.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.category?.toLowerCase().includes(q) ||
      item.barcode?.toLowerCase().includes(q)
    );
  });

  if (isPending) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{
          background:
            'linear-gradient(to bottom, var(--app-bg-gradient-from), var(--app-bg-gradient-to))',
        }}
      >
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto"></div>
          <p className="mt-4 text-white">Loading...</p>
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
          'linear-gradient(to bottom, var(--app-bg-gradient-from), var(--app-bg-gradient-to))',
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
              <Button variant="ghost" size="icon" className="border-white/20 text-white hover:bg-white/10">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-2 text-white">
                <Package className="h-8 w-8 text-[var(--ms5-green)]" />
                {pageTitle}
              </h1>
              <p className="text-white/70 mt-1">{pageDescription}</p>
            </div>
          </div>

          <Card className="mb-6 bg-black/40 backdrop-blur-md border-white/10">
            <CardContent className="pt-6">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/50" />
                  <Input
                    placeholder="Search by name, category, or barcode..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 bg-white/10 border-white/20 text-white placeholder:text-white/50"
                  />
                </div>
                <div className="flex gap-2">
                  <Button onClick={() => setShowScanner(true)} variant="outline" className="border-white/20 text-white hover:bg-white/10">
                    <Camera className="h-4 w-4 mr-2" />
                    Scan Barcode
                  </Button>
                  <Dialog
                    open={showAddDialog}
                    onOpenChange={(open) => {
                      setShowAddDialog(open);
                      if (!open) {
                        setEditingItem(null);
                        resetForm();
                      }
                    }}
                  >
                    <DialogTrigger asChild>
                      <Button className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white">
                        <Plus className="h-4 w-4 mr-2" />
                        Add Item
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-black/95 border-white/20 text-white">
                      <DialogHeader>
                        <DialogTitle className="text-white">{editingItem ? 'Edit Item' : 'Add New Item'}</DialogTitle>
                      </DialogHeader>
                      <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="col-span-2">
                            <Label htmlFor="name" className="text-white">Item Name *</Label>
                            <Input
                              id="name"
                              value={formData.name}
                              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                              required
                              className="bg-white/10 border-white/20 text-white"
                            />
                          </div>
                          <div className="col-span-2">
                            <Label htmlFor="description" className="text-white">Description</Label>
                            <Input
                              id="description"
                              value={formData.description}
                              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                              className="bg-white/10 border-white/20 text-white"
                            />
                          </div>
                          <div>
                            <Label htmlFor="barcode" className="text-white">Barcode</Label>
                            <Input
                              id="barcode"
                              value={formData.barcode}
                              onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                              className="bg-white/10 border-white/20 text-white"
                            />
                          </div>
                          <div>
                            <Label htmlFor="category" className="text-white">Category</Label>
                            <Input
                              id="category"
                              value={formData.category}
                              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                              placeholder="e.g., Electronics, Tools"
                              className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                            />
                          </div>
                          <div>
                            <Label htmlFor="quantity" className="text-white">Quantity *</Label>
                            <Input
                              id="quantity"
                              type="number"
                              min="0"
                              value={formData.quantity}
                              onChange={(e) => setFormData({ ...formData, quantity: parseInt(e.target.value, 10) || 0 })}
                              required
                              className="bg-white/10 border-white/20 text-white"
                            />
                          </div>
                          <div>
                            <Label htmlFor="price" className="text-white">Price ($) *</Label>
                            <Input
                              id="price"
                              type="number"
                              min="0"
                              step="0.01"
                              value={formData.price}
                              onChange={(e) => setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })}
                              required
                              className="bg-white/10 border-white/20 text-white"
                            />
                          </div>
                          <div>
                            <Label htmlFor="status" className="text-white">Status</Label>
                            <select
                              id="status"
                              value={formData.status}
                              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                              className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                            >
                              <option value="available">Available</option>
                              <option value="maintenance">Maintenance</option>
                              <option value="retired">Retired</option>
                            </select>
                          </div>
                          <div>
                            <Label htmlFor="imageUrl" className="text-white">Image URL</Label>
                            <Input
                              id="imageUrl"
                              value={formData.imageUrl}
                              onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                              placeholder="https://..."
                              className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-4">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setShowAddDialog(false);
                              setEditingItem(null);
                              resetForm();
                            }}
                            className="border-white/20 text-white hover:bg-white/10"
                          >
                            Cancel
                          </Button>
                          <Button type="submit" className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white">
                            {editingItem ? 'Update' : 'Add'} Item
                          </Button>
                        </div>
                      </form>
                    </DialogContent>
                  </Dialog>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-black/40 backdrop-blur-md border-white/10">
            <CardHeader>
              <CardTitle className="text-white">{pageTitle} ({filteredItems.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-16 w-full bg-white/10" />
                  ))}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="text-center py-12">
                  <Package className="h-12 w-12 text-[var(--ms5-green)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2 text-white">No items found</h3>
                  <p className="text-white/70">
                    {searchQuery ? 'Try a different search term' : 'Add your first item to get started'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10">
                        <TableHead className="text-white/80">Name</TableHead>
                        <TableHead className="text-white/80">Category</TableHead>
                        <TableHead className="text-white/80">Barcode</TableHead>
                        <TableHead className="text-white/80">Quantity</TableHead>
                        <TableHead className="text-white/80">Available</TableHead>
                        <TableHead className="text-white/80">Price</TableHead>
                        <TableHead className="text-white/80">Status</TableHead>
                        <TableHead className="text-right text-white/80">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredItems.map((item) => (
                        <TableRow key={item.id} className="border-white/10">
                          <TableCell className="font-medium text-white">{item.name}</TableCell>
                          <TableCell className="text-white/80">{item.category || '-'}</TableCell>
                          <TableCell className="font-mono text-sm text-white/80">{item.barcode || '-'}</TableCell>
                          <TableCell className="text-white/80">{item.quantity}</TableCell>
                          <TableCell className="text-white/80">{item.available}</TableCell>
                          <TableCell className="text-white/80">${(item.price / 100).toFixed(2)}</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                item.status === 'available'
                                  ? 'default'
                                  : item.status === 'maintenance'
                                    ? 'secondary'
                                    : 'destructive'
                              }
                            >
                              {item.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleEdit(item)}
                                className="text-white hover:bg-white/10"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(item.id)}
                                className="text-white hover:bg-white/10"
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

      {showScanner && (
        <BarcodeScanner
          onScan={handleBarcodeScanned}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
}
