"use client";

import { useEffect, useMemo, useState } from 'react';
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
import {
  ArrowLeft,
  Camera,
  Download,
  Edit,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import BarcodeScanner from '@/components/BarcodeScanner';
import Link from 'next/link';

interface InventoryItem {
  id: number;
  name: string;
  description: string | null;
  barcode: string | null;
  category: string | null;
  serialNumber: string | null;
  model: string | null;
  yearPurchased: number | null;
  depreciationRate: number;
  specsJson: string | null;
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

type ScannerMode = 'lookup' | 'form_barcode' | 'scan_checkin' | 'scan_checkout' | null;

type ImportSummary = {
  runId: number;
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  failedCount: number;
  errorReportUrl: string | null;
} | null;

const parseFilenameFromDisposition = (value: string | null) => {
  if (!value) return null;
  const utfMatch = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utfMatch?.[1]) return decodeURIComponent(utfMatch[1]);
  const plainMatch = value.match(/filename="?([^"]+)"?/i);
  return plainMatch?.[1] || null;
};

const getAuthHeader = () => {
  if (typeof window === 'undefined') return {};
  const token = window.localStorage.getItem('bearer_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const detectAssetProfile = (input: { name: string; category: string; model: string }) => {
  const combined = `${input.name} ${input.category} ${input.model}`.toLowerCase();
  if (/\b(pc|computer|laptop|desktop|workstation|macbook)\b/.test(combined)) {
    return 'pc';
  }
  if (/\b(camera|dslr|mirrorless|camcorder|cinema|cine)\b/.test(combined)) {
    return 'camera';
  }
  return 'general';
};

const normalizeSpecsInput = (raw: string) => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    return { notes: trimmed };
  } catch {
    return { notes: trimmed };
  }
};

const formatSpecsForEdit = (raw: string | null) => {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return JSON.stringify(parsed, null, 2);
    }
  } catch {
    return raw;
  }
  return raw;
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
  const [scannerMode, setScannerMode] = useState<ScannerMode>(null);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'maintenance' | 'retired'>(
    'all'
  );
  const [role, setRole] = useState<'admin' | 'user' | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    barcode: '',
    category: '',
    serialNumber: '',
    model: '',
    yearPurchased: '',
    depreciationRate: 0,
    specsText: '',
    quantity: 0,
    price: 0,
    status: 'available',
    imageUrl: '',
  });

  const canImport = role === 'admin';
  const detectedAssetProfile = detectAssetProfile({
    name: formData.name,
    category: formData.category,
    model: formData.model,
  });
  const specsPlaceholder =
    detectedAssetProfile === 'pc'
      ? '{"profile":"pc","cpu":"Intel i9","ram":"32GB","storage":"2TB NVMe","gpu":"RTX 4080"}'
      : detectedAssetProfile === 'camera'
        ? '{"profile":"camera","sensor":"Full Frame","lens":"24-70mm","video":"4K 60p"}'
        : '{"notes":"Additional technical specs"}';

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login');
    }
  }, [session, isPending, router]);

  useEffect(() => {
    const loadRole = async () => {
      if (!session?.user) return;
      try {
        const response = await fetch('/api/auth/me', {
          headers: getAuthHeader(),
        });
        if (!response.ok) return;
        const payload = await response.json();
        setRole(payload?.role === 'admin' ? 'admin' : 'user');
      } catch (error) {
        console.error(error);
        setRole('user');
      }
    };
    void loadRole();
  }, [session]);

  useEffect(() => {
    if (session?.user) {
      void fetchItems();
    }
  }, [session, itemType, searchQuery, statusFilter]);

  const fetchItems = async () => {
    try {
      setLoading(true);
      const query = new URLSearchParams({ type: itemType });
      if (searchQuery.trim()) query.set('search', searchQuery.trim());
      if (statusFilter !== 'all') query.set('status', statusFilter);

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

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      barcode: '',
      category: '',
      serialNumber: '',
      model: '',
      yearPurchased: '',
      depreciationRate: 0,
      specsText: '',
      quantity: 0,
      price: 0,
      status: 'available',
      imageUrl: '',
    });
  };

  const handleImageUpload = async (file: File) => {
    try {
      setUploadingImage(true);
      const payload = new FormData();
      payload.append('file', file);

      const response = await fetch('/api/inventory/upload', {
        method: 'POST',
        body: payload,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || typeof body?.url !== 'string') {
        throw new Error(body?.error || 'Failed to upload image');
      }

      setFormData((previous) => ({
        ...previous,
        imageUrl: body.url,
      }));
      toast.success('Image uploaded');
    } catch (error) {
      toast.error((error as Error).message || 'Image upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (itemType === 'fixed_asset' && (detectedAssetProfile === 'pc' || detectedAssetProfile === 'camera')) {
      if (!formData.specsText.trim()) {
        toast.error('Specs are required for PC or camera assets');
        return;
      }
    }

    try {
      const url = editingItem ? `/api/inventory/${editingItem.id}` : '/api/inventory';
      const method = editingItem ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name,
          description: formData.description,
          barcode: formData.barcode,
          category: formData.category,
          serialNumber: itemType === 'fixed_asset' ? formData.serialNumber : null,
          model: itemType === 'fixed_asset' ? formData.model : null,
          yearPurchased:
            itemType === 'fixed_asset' && formData.yearPurchased.trim()
              ? Number(formData.yearPurchased)
              : null,
          depreciationRate:
            itemType === 'fixed_asset' ? Number(formData.depreciationRate || 0) : 0,
          specs: itemType === 'fixed_asset' ? normalizeSpecsInput(formData.specsText) : null,
          quantity: formData.quantity,
          price: formData.price,
          status: formData.status,
          imageUrl: formData.imageUrl,
          itemType,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to save item');
      }

      toast.success(editingItem ? 'Item updated successfully' : 'Item added successfully');
      setShowAddDialog(false);
      setEditingItem(null);
      resetForm();
      await fetchItems();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to save item');
      console.error(error);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Are you sure you want to delete this item?')) return;

    try {
      const response = await fetch(`/api/inventory/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete item');

      toast.success('Item deleted successfully');
      await fetchItems();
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
      serialNumber: item.serialNumber || '',
      model: item.model || '',
      yearPurchased:
        typeof item.yearPurchased === 'number' ? String(item.yearPurchased) : '',
      depreciationRate:
        typeof item.depreciationRate === 'number' ? item.depreciationRate : 0,
      specsText: formatSpecsForEdit(item.specsJson),
      quantity: item.quantity,
      price: item.price / 100,
      status: item.status,
      imageUrl: item.imageUrl || '',
    });
    setShowAddDialog(true);
  };

  const handleBarcodeLookup = async (rawBarcode: string, source: 'lookup' | 'form') => {
    const barcode = rawBarcode.trim();
    if (!barcode) {
      toast.error('Barcode is required');
      return;
    }

    try {
      const response = await fetch(`/api/inventory/barcode/${encodeURIComponent(barcode)}`);
      if (response.ok) {
        const item = await response.json();
        if (item.itemType !== itemType) {
          toast.info('Barcode exists in another inventory section');
          return;
        }
        handleEdit(item);
        toast.success('Item found by barcode');
        return;
      }

      if (response.status === 404) {
        if (source === 'lookup') {
          setFormData((previous) => ({ ...previous, barcode }));
          setShowAddDialog(true);
          toast.info('No item found. Opening add form with scanned barcode.');
        } else {
          toast.info('No existing item found for this barcode.');
        }
        return;
      }

      const payload = await response.json().catch(() => ({}));
      throw new Error(payload?.error || 'Failed to look up barcode');
    } catch (error) {
      toast.error((error as Error).message || 'Error looking up barcode');
    }
  };

  const handleInventoryScanAction = async (
    action: 'scan_checkin' | 'scan_checkout',
    barcode: string
  ) => {
    const endpoint =
      action === 'scan_checkin' ? '/api/inventory/scan/checkin' : '/api/inventory/scan/checkout';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode, quantity: 1 }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || 'Scan operation failed');
      toast.success(payload?.message || 'Inventory updated');
      await fetchItems();
    } catch (error) {
      toast.error((error as Error).message || 'Inventory scan operation failed');
    }
  };

  const handleBarcodeScanned = async (barcode: string) => {
    const mode = scannerMode;
    setScannerMode(null);

    if (!mode) return;

    if (mode === 'form_barcode') {
      setFormData((previous) => ({ ...previous, barcode }));
      setShowAddDialog(true);
      toast.success('Barcode captured in form');
      return;
    }

    if (mode === 'lookup') {
      await handleBarcodeLookup(barcode, 'lookup');
      return;
    }

    await handleInventoryScanAction(mode, barcode);
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      const query = new URLSearchParams({
        type: itemType,
        format,
      });
      if (searchQuery.trim()) query.set('search', searchQuery.trim());
      if (statusFilter !== 'all') query.set('status', statusFilter);

      const response = await fetch(`/api/inventory/export?${query.toString()}`);
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error || 'Failed to export inventory');
      }

      const blob = await response.blob();
      const filename =
        parseFilenameFromDisposition(response.headers.get('content-disposition')) ||
        `${itemType}-inventory.${format}`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${format.toUpperCase()} report`);
    } catch (error) {
      toast.error((error as Error).message || 'Export failed');
    }
  };

  const handleDownloadTemplate = async (format: 'csv' | 'xlsx') => {
    try {
      const query = new URLSearchParams({
        type: itemType,
        format,
      });
      const response = await fetch(`/api/inventory/import-template?${query.toString()}`);
      if (!response.ok) throw new Error('Failed to download import template');

      const blob = await response.blob();
      const filename =
        parseFilenameFromDisposition(response.headers.get('content-disposition')) ||
        `inventory-import-template-${itemType}.${format}`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success('Template downloaded');
    } catch (error) {
      toast.error((error as Error).message || 'Template download failed');
    }
  };

  const handleImport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canImport) return;
    if (!importFile) {
      toast.error('Select a CSV or XLSX file to import');
      return;
    }

    try {
      setImporting(true);
      setImportSummary(null);
      const body = new FormData();
      body.append('file', importFile);

      const response = await fetch(`/api/inventory/import?type=${itemType}`, {
        method: 'POST',
        body,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Import failed');
      }

      setImportSummary({
        runId: Number(payload.runId),
        totalRows: Number(payload.totalRows || 0),
        createdCount: Number(payload.createdCount || 0),
        updatedCount: Number(payload.updatedCount || 0),
        failedCount: Number(payload.failedCount || 0),
        errorReportUrl:
          typeof payload.errorReportUrl === 'string' ? payload.errorReportUrl : null,
      });
      toast.success('Import completed');
      await fetchItems();
    } catch (error) {
      toast.error((error as Error).message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const getItemStatusBadgeClass = (status: string) => {
    if (status === 'available') {
      return 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-200';
    }
    if (status === 'maintenance') {
      return 'border border-orange-400/40 bg-orange-500/20 text-orange-200';
    }
    return 'border border-red-400/40 bg-red-500/20 text-red-200';
  };

  const headingTitle = useMemo(() => `${pageTitle} (${items.length})`, [items.length, pageTitle]);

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
              <Button
                variant="ghost"
                size="icon"
                className="border-white/20 text-white hover:bg-white/10"
              >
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
            <CardContent className="pt-6 space-y-4">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/50" />
                  <Input
                    placeholder="Search by name, category, or barcode..."
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="pl-10 bg-white/10 border-white/20 text-white placeholder:text-white/50"
                  />
                </div>
                <div className="md:w-48">
                  <select
                    value={statusFilter}
                    onChange={(event) =>
                      setStatusFilter(
                        event.target.value as 'all' | 'available' | 'maintenance' | 'retired'
                      )
                    }
                    className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                  >
                    <option value="all">All Statuses</option>
                    <option value="available">Available</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="retired">Retired</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() => setScannerMode('lookup')}
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10"
                >
                  <Camera className="h-4 w-4 mr-2" />
                  Scan Lookup
                </Button>
                <Button
                  onClick={() => setScannerMode('scan_checkin')}
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10"
                >
                  <Camera className="h-4 w-4 mr-2" />
                  Scan Check-In
                </Button>
                <Button
                  onClick={() => setScannerMode('scan_checkout')}
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10"
                >
                  <Camera className="h-4 w-4 mr-2" />
                  Scan Check-Out
                </Button>
                <Button
                  onClick={() => void handleExport('csv')}
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </Button>
                <Button
                  onClick={() => void handleExport('xlsx')}
                  variant="outline"
                  className="border-white/20 text-white hover:bg-white/10"
                >
                  <FileSpreadsheet className="h-4 w-4 mr-2" />
                  Export XLSX
                </Button>

                {canImport && (
                  <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" className="border-white/20 text-white hover:bg-white/10">
                        <FileUp className="h-4 w-4 mr-2" />
                        Batch Import
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-xl bg-black/95 border-white/20 text-white">
                      <DialogHeader>
                        <DialogTitle className="text-white">Inventory Batch Upload</DialogTitle>
                      </DialogHeader>
                      <form onSubmit={handleImport} className="space-y-4">
                        <div className="space-y-2">
                          <Label className="text-white">Import File (CSV or XLSX)</Label>
                          <Input
                            type="file"
                            accept=".csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                            onChange={(event) => setImportFile(event.target.files?.[0] || null)}
                            className="bg-white/10 border-white/20 text-white"
                          />
                          <p className="text-xs text-white/60">
                            Upsert key: <span className="font-mono">barcode</span> (required)
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="border-white/20 text-white hover:bg-white/10"
                            onClick={() => void handleDownloadTemplate('csv')}
                          >
                            Download CSV Template
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="border-white/20 text-white hover:bg-white/10"
                            onClick={() => void handleDownloadTemplate('xlsx')}
                          >
                            Download XLSX Template
                          </Button>
                        </div>
                        {importSummary && (
                          <div className="rounded border border-white/20 p-3 text-sm space-y-1">
                            <p>Total rows: {importSummary.totalRows}</p>
                            <p>Created: {importSummary.createdCount}</p>
                            <p>Updated: {importSummary.updatedCount}</p>
                            <p>Failed: {importSummary.failedCount}</p>
                            {importSummary.errorReportUrl ? (
                              <a
                                className="underline text-[var(--ms5-green)]"
                                href={importSummary.errorReportUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Download error report CSV
                              </a>
                            ) : null}
                          </div>
                        )}
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="border-white/20 text-white hover:bg-white/10"
                            onClick={() => {
                              setImportDialogOpen(false);
                              setImportSummary(null);
                              setImportFile(null);
                            }}
                          >
                            Close
                          </Button>
                          <Button
                            type="submit"
                            disabled={importing}
                            className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
                          >
                            {importing ? 'Importing...' : 'Run Import'}
                          </Button>
                        </div>
                      </form>
                    </DialogContent>
                  </Dialog>
                )}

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
                      <DialogTitle className="text-white">
                        {editingItem ? 'Edit Item' : 'Add New Item'}
                      </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="col-span-2">
                          <Label htmlFor="name" className="text-white">
                            Item Name *
                          </Label>
                          <Input
                            id="name"
                            value={formData.name}
                            onChange={(event) =>
                              setFormData({ ...formData, name: event.target.value })
                            }
                            required
                            className="bg-white/10 border-white/20 text-white"
                          />
                        </div>
                        <div className="col-span-2">
                          <Label htmlFor="description" className="text-white">
                            Description
                          </Label>
                          <Input
                            id="description"
                            value={formData.description}
                            onChange={(event) =>
                              setFormData({ ...formData, description: event.target.value })
                            }
                            className="bg-white/10 border-white/20 text-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor="barcode" className="text-white">
                            Barcode
                          </Label>
                          <div className="flex gap-2">
                            <Input
                              id="barcode"
                              value={formData.barcode}
                              onChange={(event) =>
                                setFormData({ ...formData, barcode: event.target.value })
                              }
                              onKeyDown={(event) => {
                                if (event.key !== 'Enter') return;
                                event.preventDefault();
                                void handleBarcodeLookup(formData.barcode, 'form');
                              }}
                              className="bg-white/10 border-white/20 text-white"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              className="border-white/20 text-white hover:bg-white/10"
                              onClick={() => setScannerMode('form_barcode')}
                            >
                              <Camera className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        <div>
                          <Label htmlFor="category" className="text-white">
                            Category
                          </Label>
                          <Input
                            id="category"
                            value={formData.category}
                            onChange={(event) =>
                              setFormData({ ...formData, category: event.target.value })
                            }
                            placeholder="e.g., Electronics, Tools"
                            className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                          />
                        </div>
                        {itemType === 'fixed_asset' && (
                          <>
                            <div>
                              <Label htmlFor="serialNumber" className="text-white">
                                Serial Number
                              </Label>
                              <Input
                                id="serialNumber"
                                value={formData.serialNumber}
                                onChange={(event) =>
                                  setFormData({ ...formData, serialNumber: event.target.value })
                                }
                                placeholder="e.g., SN-ABC1234"
                                className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                              />
                            </div>
                            <div>
                              <Label htmlFor="model" className="text-white">
                                Model
                              </Label>
                              <Input
                                id="model"
                                value={formData.model}
                                onChange={(event) =>
                                  setFormData({ ...formData, model: event.target.value })
                                }
                                placeholder="e.g., Sony FX3"
                                className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                              />
                            </div>
                            <div>
                              <Label htmlFor="yearPurchased" className="text-white">
                                Year Purchased
                              </Label>
                              <Input
                                id="yearPurchased"
                                type="number"
                                min="1900"
                                max="2100"
                                value={formData.yearPurchased}
                                onChange={(event) =>
                                  setFormData({ ...formData, yearPurchased: event.target.value })
                                }
                                className="bg-white/10 border-white/20 text-white"
                              />
                            </div>
                            <div>
                              <Label htmlFor="depreciationRate" className="text-white">
                                Depreciation (% / year)
                              </Label>
                              <Input
                                id="depreciationRate"
                                type="number"
                                min="0"
                                max="100"
                                value={formData.depreciationRate}
                                onChange={(event) =>
                                  setFormData({
                                    ...formData,
                                    depreciationRate: Math.max(
                                      0,
                                      Math.min(100, parseInt(event.target.value, 10) || 0)
                                    ),
                                  })
                                }
                                className="bg-white/10 border-white/20 text-white"
                              />
                            </div>
                            <div className="col-span-2">
                              <Label htmlFor="specsText" className="text-white">
                                Technical Specs {detectedAssetProfile !== 'general' ? '*' : ''}
                              </Label>
                              <textarea
                                id="specsText"
                                rows={4}
                                value={formData.specsText}
                                onChange={(event) =>
                                  setFormData({ ...formData, specsText: event.target.value })
                                }
                                placeholder={specsPlaceholder}
                                className="w-full rounded-md border border-white/20 bg-white/10 px-3 py-2 text-white placeholder:text-white/50"
                              />
                              {detectedAssetProfile !== 'general' && (
                                <p className="mt-1 text-xs text-orange-200">
                                  Detected {detectedAssetProfile.toUpperCase()} profile. Provide specs for better asset tracking.
                                </p>
                              )}
                            </div>
                          </>
                        )}
                        <div>
                          <Label htmlFor="quantity" className="text-white">
                            Quantity *
                          </Label>
                          <Input
                            id="quantity"
                            type="number"
                            min="0"
                            value={formData.quantity}
                            onChange={(event) =>
                              setFormData({
                                ...formData,
                                quantity: parseInt(event.target.value, 10) || 0,
                              })
                            }
                            required
                            className="bg-white/10 border-white/20 text-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor="price" className="text-white">
                            Price ($) *
                          </Label>
                          <Input
                            id="price"
                            type="number"
                            min="0"
                            step="0.01"
                            value={formData.price}
                            onChange={(event) =>
                              setFormData({
                                ...formData,
                                price: parseFloat(event.target.value) || 0,
                              })
                            }
                            required
                            className="bg-white/10 border-white/20 text-white"
                          />
                        </div>
                        <div>
                          <Label htmlFor="status" className="text-white">
                            Status
                          </Label>
                          <select
                            id="status"
                            value={formData.status}
                            onChange={(event) =>
                              setFormData({ ...formData, status: event.target.value })
                            }
                            className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                          >
                            <option value="available">Available</option>
                            <option value="maintenance">Maintenance</option>
                            <option value="retired">Retired</option>
                          </select>
                        </div>
                        <div>
                          <Label htmlFor="imageUrl" className="text-white">
                            Image URL
                          </Label>
                          <Input
                            id="imageUrl"
                            value={formData.imageUrl}
                            onChange={(event) =>
                              setFormData({ ...formData, imageUrl: event.target.value })
                            }
                            placeholder="https://..."
                            className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                          />
                          <div className="mt-2 flex items-center gap-2">
                            <Input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file) {
                                  void handleImageUpload(file);
                                }
                                event.currentTarget.value = '';
                              }}
                              className="bg-white/10 border-white/20 text-white"
                            />
                            {uploadingImage ? (
                              <Loader2 className="h-4 w-4 animate-spin text-white/70" />
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-white/60">
                            Uploaded images are saved locally and replicated during hybrid sync.
                          </p>
                          {formData.imageUrl ? (
                            <div className="mt-2">
                              <img
                                src={formData.imageUrl}
                                alt="Item preview"
                                className="h-20 w-20 rounded border border-white/20 object-cover"
                              />
                            </div>
                          ) : null}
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
                        <Button
                          type="submit"
                          className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
                        >
                          {editingItem ? 'Update' : 'Add'} Item
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-black/40 backdrop-blur-md border-white/10">
            <CardHeader>
              <CardTitle className="text-white">{headingTitle}</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, index) => (
                    <Skeleton key={index} className="h-16 w-full bg-white/10" />
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="text-center py-12">
                  <Package className="h-12 w-12 text-[var(--ms5-green)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2 text-white">No items found</h3>
                  <p className="text-white/70">
                    {searchQuery || statusFilter !== 'all'
                      ? 'Try changing your filters'
                      : 'Add your first item to get started'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10">
                        <TableHead className="text-white/80">Asset</TableHead>
                        <TableHead className="text-white/80">Category</TableHead>
                        <TableHead className="text-white/80">Barcode</TableHead>
                        {itemType === 'fixed_asset' && (
                          <>
                            <TableHead className="text-white/80">Serial</TableHead>
                            <TableHead className="text-white/80">Model / Year</TableHead>
                            <TableHead className="text-white/80">Depreciation</TableHead>
                          </>
                        )}
                        <TableHead className="text-white/80">Quantity</TableHead>
                        <TableHead className="text-white/80">Available</TableHead>
                        <TableHead className="text-white/80">Price</TableHead>
                        <TableHead className="text-white/80">Status</TableHead>
                        <TableHead className="text-right text-white/80">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((item) => (
                        <TableRow key={item.id} className="border-white/10">
                          <TableCell className="font-medium text-white">
                            <div className="flex items-center gap-2">
                              {item.imageUrl ? (
                                <>
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    className="h-9 w-9 rounded border border-white/20 object-cover"
                                  />
                                </>
                              ) : (
                                <div className="h-9 w-9 rounded border border-white/20 bg-white/5 flex items-center justify-center text-white/50">
                                  <Package className="h-4 w-4" />
                                </div>
                              )}
                              <span>{item.name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-white/80">{item.category || '-'}</TableCell>
                          <TableCell className="font-mono text-sm text-white/80">
                            {item.barcode || '-'}
                          </TableCell>
                          {itemType === 'fixed_asset' && (
                            <>
                              <TableCell className="font-mono text-sm text-white/80">
                                {item.serialNumber || '-'}
                              </TableCell>
                              <TableCell className="text-white/80">
                                <div className="flex flex-col">
                                  <span>{item.model || '-'}</span>
                                  <span className="text-xs text-white/50">
                                    {item.yearPurchased ? `Purchased ${item.yearPurchased}` : 'Year n/a'}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-white/80">
                                {Math.max(0, Math.min(100, Number(item.depreciationRate || 0)))}%
                              </TableCell>
                            </>
                          )}
                          <TableCell className="text-white/80">{item.quantity}</TableCell>
                          <TableCell className="text-white/80">{item.available}</TableCell>
                          <TableCell className="text-white/80">
                            ${(item.price / 100).toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Badge className={getItemStatusBadgeClass(item.status)}>
                              <span className="mr-1">●</span>
                              {item.status === 'available'
                                ? 'Available'
                                : item.status === 'maintenance'
                                  ? 'Maintenance'
                                  : 'Retired'}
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
                                onClick={() => void handleDelete(item.id)}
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

      {scannerMode && (
        <BarcodeScanner onScan={handleBarcodeScanned} onClose={() => setScannerMode(null)} />
      )}
    </div>
  );
}
