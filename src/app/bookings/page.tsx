"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpenCheck,
  Camera,
  CheckCircle2,
  Circle,
  Clock3,
  Loader2,
  Plus,
  RefreshCw,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';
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
import BarcodeScanner from '@/components/BarcodeScanner';
import { BOOKING_LIFECYCLE_STATUSES } from '@/lib/booking-types';

type BookingStatus = (typeof BOOKING_LIFECYCLE_STATUSES)[number];

type BookingRecord = {
  booking: {
    id: number;
    customerId: number;
    itemId: number | null;
    packageId: number | null;
    targetType: 'asset' | 'package';
    startDate: string;
    endDate: string;
    status: BookingStatus;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
  };
  project: {
    id: number;
    bookingId: number;
    projectCode: string;
    title: string;
    status: string;
    currentStage: string;
  } | null;
  finance: {
    expenseCount: number;
    totalExpenseCents: number;
  };
  customer: {
    id: number;
    name: string;
    email: string;
  } | null;
  target:
    | {
        type: 'asset';
        item: {
          id: number;
          name: string;
          category: string | null;
          itemType: string;
          available: number;
        } | null;
      }
    | {
        type: 'package';
        package: { id: number; name: string; description: string | null } | null;
        components: Array<{ itemId: number; itemName: string; itemType: string; quantity: number }>;
      };
  participants: Array<{
    id: number;
    name: string;
    email: string;
    role: string;
    responseStatus: string;
  }>;
  checklist: {
    items: Array<{ id: number; title: string; isCompleted: boolean }>;
    total: number;
    completed: number;
  };
  externalLinks: Array<{
    id: number;
    provider: 'google' | 'microsoft';
    joinUrl: string | null;
    webUrl: string | null;
    syncStatus: string;
    lastError: string | null;
  }>;
  activity: Array<{
    id: number;
    eventType: string;
    message: string;
    createdAt: string;
  }>;
};

type CustomerOption = { id: number; name: string; email: string };
type AssetOption = { id: number; name: string; itemType: string; available: number; status: string };
type PackageOption = {
  id: number;
  name: string;
  status: string;
  components: Array<{ itemName: string; quantity: number }>;
};

type BookingScanCandidate = {
  bookingId: number;
  status: BookingStatus;
  targetType: 'asset' | 'package';
  customerName: string;
  targetName: string;
  startDate: string;
  endDate: string;
  projectCode: string | null;
  matchType: 'asset' | 'package_component';
  componentName: string | null;
};

type BookingScanResolution = {
  barcode: string;
  action: 'checkin' | 'checkout';
  scannedItem: {
    id: number;
    name: string;
    barcode: string | null;
    itemType: string;
  };
  candidates: BookingScanCandidate[];
};

const statusLabels: Record<BookingStatus, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const statusOrder: BookingStatus[] = [
  'draft',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
];

const statusActions: Record<BookingStatus, BookingStatus[]> = {
  draft: ['confirmed', 'cancelled'],
  confirmed: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export default function BookingOperationsPage() {
  const { data: session, isPending } = useSession();
  const { settings } = useAppSettings();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [packages, setPackages] = useState<PackageOption[]>([]);
  const [filterStatus, setFilterStatus] = useState<'all' | BookingStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [scannerAction, setScannerAction] = useState<'checkin' | 'checkout'>('checkin');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedBarcodeInput, setScannedBarcodeInput] = useState('');
  const [scanLoading, setScanLoading] = useState(false);
  const [scanResolution, setScanResolution] = useState<BookingScanResolution | null>(null);
  const [candidateDialogOpen, setCandidateDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    targetType: 'asset' as 'asset' | 'package',
    customerId: '',
    itemId: '',
    packageId: '',
    startDate: '',
    endDate: '',
    notes: '',
    providers: [] as Array<'google' | 'microsoft'>,
  });

  const [participantForm, setParticipantForm] = useState({ name: '', email: '', role: 'attendee' });
  const [checklistTitle, setChecklistTitle] = useState('');
  const canUseGoogle = settings.enableGoogleCalendar;
  const canUseMicrosoft = settings.enableMicrosoftTeams;
  const anyProviderEnabled = canUseGoogle || canUseMicrosoft;

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login');
    }
  }, [isPending, router, session]);

  useEffect(() => {
    if (!selectedId && bookings.length > 0) {
      setSelectedId(bookings[0].booking.id);
    }
    if (selectedId && bookings.every((entry) => entry.booking.id !== selectedId)) {
      setSelectedId(bookings[0]?.booking.id || null);
    }
  }, [bookings, selectedId]);

  useEffect(() => {
    setCreateForm((previous) => ({
      ...previous,
      providers: previous.providers.filter((provider) =>
        provider === 'google' ? canUseGoogle : canUseMicrosoft
      ),
    }));
  }, [canUseGoogle, canUseMicrosoft]);

  useEffect(() => {
    if (!session?.user || !anyProviderEnabled) return;
    const intervalMs = Math.max(10, settings.bookingSyncIntervalSeconds || 60) * 1_000;
    const timer = setInterval(() => {
      void handleSync(false);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [session, anyProviderEnabled, settings.bookingSyncIntervalSeconds]);

  const fetchAll = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) {
        setLoading(true);
      }
      const [bookingsRes, customersRes, assetsRes, packagesRes] = await Promise.all([
        fetch('/api/bookings', { cache: 'no-store' }),
        fetch('/api/customers', { cache: 'no-store' }),
        fetch('/api/inventory?type=fixed_asset&status=available', { cache: 'no-store' }),
        fetch('/api/packages', { cache: 'no-store' }),
      ]);
      if (!bookingsRes.ok || !customersRes.ok || !assetsRes.ok || !packagesRes.ok) {
        throw new Error('Failed to fetch booking operations data');
      }

      const [bookingsData, customersData, assetsData, packagesData] = await Promise.all([
        bookingsRes.json(),
        customersRes.json(),
        assetsRes.json(),
        packagesRes.json(),
      ]);

      setBookings(bookingsData);
      setCustomers(customersData);
      setAssets(assetsData);
      setPackages(packagesData);
    } catch (error) {
      toast.error('Failed to load booking operations data');
      console.error(error);
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!session?.user) return;

    const refresh = () => {
      void fetchAll(false);
    };

    void fetchAll(true);

    const intervalId = window.setInterval(refresh, 15000);
    const onFocus = () => refresh();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refresh();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [session, fetchAll]);

  const handleSync = async (showFeedback = true) => {
    try {
      setSyncing(true);
      const response = await fetch('/api/bookings/sync', { method: 'POST' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to sync external providers');
      }
      if (showFeedback) {
        toast.success('Booking integrations synced');
      }
      await fetchAll();
    } catch (error) {
      if (showFeedback) {
        toast.error((error as Error).message || 'Sync failed');
      }
      console.error(error);
    } finally {
      setSyncing(false);
    }
  };

  const selectedBooking = useMemo(
    () => bookings.find((entry) => entry.booking.id === selectedId) || null,
    [bookings, selectedId]
  );

  const filteredBookings = bookings.filter((entry) => {
    if (filterStatus !== 'all' && entry.booking.status !== filterStatus) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const targetName =
      entry.target.type === 'asset'
        ? entry.target.item?.name || ''
        : entry.target.package?.name || '';
    return (
      entry.customer?.name?.toLowerCase().includes(q) ||
      targetName.toLowerCase().includes(q) ||
      String(entry.booking.id).includes(q)
    );
  });

  const countsByStatus = statusOrder.reduce<Record<BookingStatus, number>>(
    (acc, status) => {
      acc[status] = bookings.filter((entry) => entry.booking.status === status).length;
      return acc;
    },
    {
      draft: 0,
      confirmed: 0,
      in_progress: 0,
      completed: 0,
      cancelled: 0,
    }
  );

  const resetCreateForm = () => {
    setCreateForm({
      targetType: 'asset',
      customerId: '',
      itemId: '',
      packageId: '',
      startDate: '',
      endDate: '',
      notes: '',
      providers: [],
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const customerId = Number(createForm.customerId);
    const itemId = createForm.targetType === 'asset' ? Number(createForm.itemId) : null;
    const packageId = createForm.targetType === 'package' ? Number(createForm.packageId) : null;
    const selectedProviders = createForm.providers.filter((provider) =>
      provider === 'google' ? canUseGoogle : canUseMicrosoft
    );

    if (!Number.isInteger(customerId)) {
      toast.error('Customer is required');
      return;
    }
    if (createForm.targetType === 'asset' && !Number.isInteger(itemId)) {
      toast.error('Asset selection is required');
      return;
    }
    if (createForm.targetType === 'package' && !Number.isInteger(packageId)) {
      toast.error('Package selection is required');
      return;
    }
    if (!createForm.startDate || !createForm.endDate) {
      toast.error('Start and end dates are required');
      return;
    }

    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: createForm.targetType,
          customerId,
          itemId,
          packageId,
          startDate: createForm.startDate,
          endDate: createForm.endDate,
          notes: createForm.notes,
          providers: selectedProviders,
          status: 'confirmed',
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to create booking');
      }

      toast.success('Booking created');
      setCreateDialogOpen(false);
      resetCreateForm();
      await fetchAll();
      setSelectedId(payload?.booking?.id || payload?.id || null);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to create booking');
      console.error(error);
    }
  };

  const handleStatusChange = async (status: BookingStatus) => {
    if (!selectedBooking) return;
    try {
      const response = await fetch(`/api/bookings/${selectedBooking.booking.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to update status');
      toast.success(`Booking moved to ${statusLabels[status]}`);
      await fetchAll();
      setSelectedId(payload?.booking?.id || selectedBooking.booking.id);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update status');
      console.error(error);
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    try {
      const response = await fetch(`/api/bookings/${selectedBooking.booking.id}/participants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(participantForm),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to add participant');
      toast.success('Participant added');
      setParticipantForm({ name: '', email: '', role: 'attendee' });
      await fetchAll();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to add participant');
      console.error(error);
    }
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    if (!checklistTitle.trim()) {
      toast.error('Checklist title is required');
      return;
    }
    try {
      const response = await fetch(`/api/bookings/${selectedBooking.booking.id}/checklist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: checklistTitle }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to add checklist item');
      toast.success('Checklist item added');
      setChecklistTitle('');
      await fetchAll();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to add checklist item');
      console.error(error);
    }
  };

  const toggleChecklistItem = async (itemId: number, isCompleted: boolean) => {
    if (!selectedBooking) return;
    try {
      const response = await fetch(
        `/api/bookings/${selectedBooking.booking.id}/checklist/${itemId}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isCompleted: !isCompleted }),
        }
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to update checklist item');
      await fetchAll();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update checklist item');
      console.error(error);
    }
  };

  const executeScanTransition = async (payload: {
    bookingId: number;
    barcode: string;
    action: 'checkin' | 'checkout';
  }) => {
    const response = await fetch('/api/bookings/scan/transition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(body?.error || 'Failed to process scan transition');
    }
    return body as BookingRecord;
  };

  const resolveScanCandidates = async (
    barcode: string,
    action: 'checkin' | 'checkout'
  ) => {
    const cleaned = barcode.trim();
    if (!cleaned) {
      toast.error('Barcode is required');
      return;
    }

    try {
      setScanLoading(true);
      const response = await fetch(
        `/api/bookings/scan/${encodeURIComponent(cleaned)}?action=${action}`
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body?.error || 'Failed to resolve barcode candidates');
      }

      const resolution = body as BookingScanResolution;
      setScanResolution(resolution);

      if (!resolution.candidates || resolution.candidates.length === 0) {
        toast.info('No matching booking candidates found for this barcode/action');
        return;
      }

      if (resolution.candidates.length === 1) {
        const onlyCandidate = resolution.candidates[0];
        const updated = await executeScanTransition({
          bookingId: onlyCandidate.bookingId,
          barcode: cleaned,
          action,
        });
        toast.success(`Booking #${onlyCandidate.bookingId} ${action} completed`);
        await fetchAll();
        setSelectedId(updated?.booking?.id || onlyCandidate.bookingId);
        return;
      }

      setCandidateDialogOpen(true);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to resolve scan');
      console.error(error);
    } finally {
      setScanLoading(false);
    }
  };

  const handleScannerDecoded = async (barcode: string) => {
    setScannerOpen(false);
    setScannedBarcodeInput(barcode);
    await resolveScanCandidates(barcode, scannerAction);
  };

  const handleCandidateSelection = async (candidate: BookingScanCandidate) => {
    if (!scanResolution) return;
    try {
      setScanLoading(true);
      const updated = await executeScanTransition({
        bookingId: candidate.bookingId,
        barcode: scanResolution.barcode,
        action: scanResolution.action,
      });
      toast.success(`Booking #${candidate.bookingId} ${scanResolution.action} completed`);
      setCandidateDialogOpen(false);
      await fetchAll();
      setSelectedId(updated?.booking?.id || candidate.bookingId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to apply selected candidate');
      console.error(error);
    } finally {
      setScanLoading(false);
    }
  };

  if (isPending || loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{
          background:
            'var(--workspace-background)',
        }}
      >
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto"></div>
          <p className="mt-4 text-foreground">Loading booking operations...</p>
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
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" className="border-border text-foreground hover:bg-muted">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-2 text-foreground">
                <BookOpenCheck className="h-8 w-8 text-primary" />
                Booking Operations
              </h1>
              <p className="text-muted-foreground mt-1">
                Manage lifecycle, participants, checklist, activity timeline, and external calendar/Teams links.
              </p>
            </div>
            <Button
              variant="outline"
              className="border-border text-foreground hover:bg-muted"
              onClick={() => handleSync(true)}
              disabled={syncing || !anyProviderEnabled}
            >
              {syncing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
              Sync Providers
            </Button>
            <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button className="bg-primary hover:bg-primary/85 text-primary-foreground">
                  <Plus className="h-4 w-4 mr-2" />
                  New Booking
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl bg-popover border-border text-foreground">
                <DialogHeader>
                  <DialogTitle className="text-foreground">Create Booking</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="grid gap-2">
                      <Label className="text-foreground">Target Type</Label>
                      <select
                        value={createForm.targetType}
                        onChange={(e) =>
                          setCreateForm((prev) => ({
                            ...prev,
                            targetType: e.target.value as 'asset' | 'package',
                          }))
                        }
                        className="w-full h-10 px-3 rounded-md border border-border bg-muted text-foreground"
                      >
                        <option value="asset">Asset</option>
                        <option value="package">Package</option>
                      </select>
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-foreground">Customer</Label>
                      <select
                        value={createForm.customerId}
                        onChange={(e) => setCreateForm((prev) => ({ ...prev, customerId: e.target.value }))}
                        className="w-full h-10 px-3 rounded-md border border-border bg-muted text-foreground"
                        required
                      >
                        <option value="">Select customer...</option>
                        {customers.map((customer) => (
                          <option key={customer.id} value={customer.id}>
                            {customer.name} ({customer.email})
                          </option>
                        ))}
                      </select>
                    </div>
                    {createForm.targetType === 'asset' ? (
                      <div className="grid gap-2 md:col-span-2">
                        <Label className="text-foreground">Asset</Label>
                        <select
                          value={createForm.itemId}
                          onChange={(e) => setCreateForm((prev) => ({ ...prev, itemId: e.target.value }))}
                          className="w-full h-10 px-3 rounded-md border border-border bg-muted text-foreground"
                          required
                        >
                          <option value="">Select asset...</option>
                          {assets
                            .filter((asset) => asset.available > 0)
                            .map((asset) => (
                              <option key={asset.id} value={asset.id}>
                                {asset.name} ({asset.itemType}, avail: {asset.available})
                              </option>
                            ))}
                        </select>
                      </div>
                    ) : (
                      <div className="grid gap-2 md:col-span-2">
                        <Label className="text-foreground">Package</Label>
                        <select
                          value={createForm.packageId}
                          onChange={(e) => setCreateForm((prev) => ({ ...prev, packageId: e.target.value }))}
                          className="w-full h-10 px-3 rounded-md border border-border bg-muted text-foreground"
                          required
                        >
                          <option value="">Select package...</option>
                          {packages
                            .filter((pkg) => pkg.status === 'active')
                            .map((pkg) => (
                              <option key={pkg.id} value={pkg.id}>
                                {pkg.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}
                    <div className="grid gap-2">
                      <Label className="text-foreground">Start</Label>
                      <Input
                        type="datetime-local"
                        value={createForm.startDate}
                        onChange={(e) => setCreateForm((prev) => ({ ...prev, startDate: e.target.value }))}
                        className="bg-muted border-border text-foreground"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-foreground">End</Label>
                      <Input
                        type="datetime-local"
                        value={createForm.endDate}
                        onChange={(e) => setCreateForm((prev) => ({ ...prev, endDate: e.target.value }))}
                        className="bg-muted border-border text-foreground"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label className="text-foreground">Notes</Label>
                    <Input
                      value={createForm.notes}
                      onChange={(e) => setCreateForm((prev) => ({ ...prev, notes: e.target.value }))}
                      className="bg-muted border-border text-foreground"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-foreground">Providers</Label>
                    <div className="flex gap-4">
                      {(['google', 'microsoft'] as const).map((provider) => (
                        <label
                          key={provider}
                          className={`flex items-center gap-2 text-sm ${
                            provider === 'google'
                              ? canUseGoogle
                                ? 'text-foreground'
                                : 'text-muted-foreground'
                              : canUseMicrosoft
                                ? 'text-foreground'
                                : 'text-muted-foreground'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={createForm.providers.includes(provider)}
                            disabled={provider === 'google' ? !canUseGoogle : !canUseMicrosoft}
                            onChange={(e) => {
                              const providerEnabled =
                                provider === 'google' ? canUseGoogle : canUseMicrosoft;
                              if (!providerEnabled) return;
                              setCreateForm((prev) => ({
                                ...prev,
                                providers: e.target.checked
                                  ? Array.from(new Set([...prev.providers, provider]))
                                  : prev.providers.filter((item) => item !== provider),
                              }));
                            }}
                          />
                          {provider === 'google' ? 'Google Calendar' : 'Microsoft Teams'}
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Auto-sync interval: {Math.max(10, settings.bookingSyncIntervalSeconds || 60)}s
                    </p>
                    {!anyProviderEnabled ? (
                      <p className="text-xs text-yellow-800 dark:text-yellow-300">
                        Provider links are disabled in settings. Enable Google and/or Microsoft to attach external meetings.
                      </p>
                    ) : null}
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="border-border text-foreground hover:bg-muted"
                      onClick={() => {
                        setCreateDialogOpen(false);
                        resetCreateForm();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" className="bg-primary hover:bg-primary/85 text-primary-foreground">
                      Create Booking
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            {statusOrder.map((status) => (
              <button
                type="button"
                key={status}
                onClick={() => setFilterStatus((prev) => (prev === status ? 'all' : status))}
                className="rounded-md border px-3 py-2 text-left transition-colors border-border bg-muted hover:bg-muted"
              >
                <p className="text-xs text-muted-foreground">{statusLabels[status]}</p>
                <p className="text-xl font-semibold text-foreground">{countsByStatus[status]}</p>
              </button>
            ))}
          </div>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground text-base">Scan Check-In / Check-Out</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={scannerAction}
                  onChange={(event) =>
                    setScannerAction(event.target.value as 'checkin' | 'checkout')
                  }
                  className="h-10 px-3 rounded-md border border-border bg-muted text-foreground"
                >
                  <option value="checkin">Check-In</option>
                  <option value="checkout">Check-Out</option>
                </select>
                <Input
                  placeholder="Scan or enter barcode..."
                  value={scannedBarcodeInput}
                  onChange={(event) => setScannedBarcodeInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    void resolveScanCandidates(scannedBarcodeInput, scannerAction);
                  }}
                  className="max-w-sm bg-muted border-border text-foreground placeholder:text-muted-foreground"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void resolveScanCandidates(scannedBarcodeInput, scannerAction)}
                  disabled={scanLoading}
                  className="border-border text-foreground hover:bg-muted"
                >
                  {scanLoading ? 'Resolving...' : 'Resolve'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setScannerOpen(true)}
                  className="border-border text-foreground hover:bg-muted"
                >
                  <Camera className="h-4 w-4 mr-2" />
                  Scan Barcode
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Asset barcode matches direct bookings. Package bookings match component barcodes and
                show a candidate picker when multiple bookings qualify.
              </p>
            </CardContent>
          </Card>

          <div className="grid lg:grid-cols-5 gap-4">
            <Card className="lg:col-span-2 bg-card border-border">
              <CardHeader className="space-y-3">
                <CardTitle className="text-foreground">Bookings</CardTitle>
                <Input
                  placeholder="Search bookings..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                />
              </CardHeader>
              <CardContent className="space-y-2 max-h-[680px] overflow-y-auto">
                {filteredBookings.length === 0 ? (
                  <div className="text-sm text-muted-foreground py-6 text-center">No bookings found.</div>
                ) : (
                  filteredBookings.map((entry) => {
                    const targetName =
                      entry.target.type === 'asset'
                        ? entry.target.item?.name || 'Unknown asset'
                        : entry.target.package?.name || 'Unknown package';
                    return (
                      <button
                        key={entry.booking.id}
                        type="button"
                        className={`w-full text-left p-3 rounded-md border transition-colors ${
                          selectedId === entry.booking.id
                            ? 'border-[var(--ms5-green)] bg-muted'
                            : 'border-border hover:bg-muted'
                        }`}
                        onClick={() => setSelectedId(entry.booking.id)}
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium text-foreground">#{entry.booking.id}</p>
                          <Badge variant="secondary">{statusLabels[entry.booking.status]}</Badge>
                        </div>
                        <p className="text-sm text-foreground mt-1">{entry.customer?.name || 'Unknown customer'}</p>
                        <p className="text-xs text-muted-foreground mt-1">{targetName}</p>
                        {entry.project ? (
                          <p className="text-xs text-primary mt-1">
                            Project: {entry.project.projectCode}
                          </p>
                        ) : null}
                        <p className="text-xs text-muted-foreground mt-1">
                          Expenses: {settings.financeCurrencyCode}{' '}
                          {(entry.finance.totalExpenseCents / 100).toFixed(2)} ({entry.finance.expenseCount})
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(entry.booking.startDate).toLocaleString()}
                        </p>
                      </button>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <div className="lg:col-span-3 space-y-4">
              {!selectedBooking ? (
                <Card className="bg-card border-border">
                  <CardContent className="py-12 text-center text-muted-foreground">
                    Select a booking to view details.
                  </CardContent>
                </Card>
              ) : (
                <>
                  <Card className="bg-card border-border">
                    <CardHeader>
                      <CardTitle className="text-foreground flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2">
                          Booking #{selectedBooking.booking.id}
                          {selectedBooking.project ? (
                            <Link
                              href={`/projects`}
                              className="text-xs underline text-primary"
                            >
                              {selectedBooking.project.projectCode}
                            </Link>
                          ) : null}
                        </span>
                        <Badge variant="secondary">{statusLabels[selectedBooking.booking.status]}</Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid md:grid-cols-2 gap-3 text-sm">
                        <div>
                          <p className="text-muted-foreground">Customer</p>
                          <p className="text-foreground">{selectedBooking.customer?.name || 'Unknown'}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Target</p>
                          <p className="text-foreground">
                            {selectedBooking.target.type === 'asset'
                              ? selectedBooking.target.item?.name || 'Asset'
                              : selectedBooking.target.package?.name || 'Package'}
                          </p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Start</p>
                          <p className="text-foreground">{new Date(selectedBooking.booking.startDate).toLocaleString()}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">End</p>
                          <p className="text-foreground">{new Date(selectedBooking.booking.endDate).toLocaleString()}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Linked Expenses</p>
                          <p className="text-foreground">
                            {settings.financeCurrencyCode}{' '}
                            {(selectedBooking.finance.totalExpenseCents / 100).toFixed(2)} (
                            {selectedBooking.finance.expenseCount})
                          </p>
                        </div>
                      </div>
                      {selectedBooking.booking.notes ? (
                        <div>
                          <p className="text-muted-foreground text-sm">Notes</p>
                          <p className="text-foreground text-sm">{selectedBooking.booking.notes}</p>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap gap-2">
                        {statusActions[selectedBooking.booking.status].map((status) => (
                          <Button
                            key={status}
                            variant="outline"
                            size="sm"
                            className="border-border text-foreground hover:bg-muted"
                            onClick={() => handleStatusChange(status)}
                          >
                            Move to {statusLabels[status]}
                          </Button>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  <div className="grid md:grid-cols-2 gap-4">
                    <Card className="bg-card border-border">
                      <CardHeader>
                        <CardTitle className="text-foreground text-base flex items-center gap-2">
                          <Users className="h-4 w-4" />
                          Participants ({selectedBooking.participants.length})
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <form onSubmit={handleAddParticipant} className="space-y-2">
                          <Input
                            placeholder="Name"
                            value={participantForm.name}
                            onChange={(e) => setParticipantForm((prev) => ({ ...prev, name: e.target.value }))}
                            className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                          />
                          <Input
                            placeholder="Email"
                            value={participantForm.email}
                            onChange={(e) => setParticipantForm((prev) => ({ ...prev, email: e.target.value }))}
                            className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                          />
                          <Button type="submit" size="sm" className="bg-primary hover:bg-primary/85 text-primary-foreground">
                            Add Participant
                          </Button>
                        </form>
                        <div className="space-y-2">
                          {selectedBooking.participants.map((participant) => (
                            <div key={participant.id} className="rounded-md border border-border p-2">
                              <p className="text-sm text-foreground">{participant.name}</p>
                              <p className="text-xs text-muted-foreground">{participant.email}</p>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="bg-card border-border">
                      <CardHeader>
                        <CardTitle className="text-foreground text-base">
                          Checklist ({selectedBooking.checklist.completed}/{selectedBooking.checklist.total})
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <form onSubmit={handleAddChecklistItem} className="flex gap-2">
                          <Input
                            placeholder="Checklist item..."
                            value={checklistTitle}
                            onChange={(e) => setChecklistTitle(e.target.value)}
                            className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
                          />
                          <Button type="submit" size="sm" className="bg-primary hover:bg-primary/85 text-primary-foreground">
                            Add
                          </Button>
                        </form>
                        <div className="space-y-2">
                          {selectedBooking.checklist.items.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No checklist items yet.</p>
                          ) : (
                            selectedBooking.checklist.items.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                className="w-full rounded-md border border-border p-2 text-left flex items-center gap-2 hover:bg-white/5"
                                onClick={() => toggleChecklistItem(item.id, item.isCompleted)}
                              >
                                {item.isCompleted ? (
                                  <CheckCircle2 className="h-4 w-4 text-green-800 dark:text-green-400" />
                                ) : (
                                  <Circle className="h-4 w-4 text-muted-foreground" />
                                )}
                                <span className={`text-sm ${item.isCompleted ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                                  {item.title}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  <Card className="bg-card border-border">
                    <CardHeader>
                      <CardTitle className="text-foreground text-base">External Links</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {selectedBooking.externalLinks.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No provider links attached.</p>
                      ) : (
                        selectedBooking.externalLinks.map((link) => (
                          <div key={link.id} className="rounded-md border border-border p-3">
                            <div className="flex items-center justify-between">
                              <p className="text-sm text-foreground">
                                {link.provider === 'google' ? 'Google Calendar' : 'Microsoft Teams'}
                              </p>
                              <Badge variant={link.syncStatus === 'synced' ? 'default' : 'secondary'}>
                                {link.syncStatus}
                              </Badge>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-3 text-xs">
                              {link.webUrl ? (
                                <a href={link.webUrl} target="_blank" rel="noreferrer" className="text-primary underline">
                                  Open Event
                                </a>
                              ) : null}
                              {link.joinUrl ? (
                                <a href={link.joinUrl} target="_blank" rel="noreferrer" className="text-primary underline">
                                  Join Meeting
                                </a>
                              ) : null}
                            </div>
                            {link.lastError ? (
                              <p className="text-xs text-red-800 dark:text-red-300 mt-2">{link.lastError}</p>
                            ) : null}
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card className="bg-card border-border">
                    <CardHeader>
                      <CardTitle className="text-foreground text-base flex items-center gap-2">
                        <Clock3 className="h-4 w-4" />
                        Activity Timeline
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 max-h-[280px] overflow-y-auto">
                      {selectedBooking.activity.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No activity yet.</p>
                      ) : (
                        selectedBooking.activity.map((entry) => (
                          <div key={entry.id} className="rounded-md border border-border p-2">
                            <p className="text-sm text-foreground">{entry.message}</p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {new Date(entry.createdAt).toLocaleString()} • {entry.eventType}
                            </p>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <Dialog open={candidateDialogOpen} onOpenChange={setCandidateDialogOpen}>
        <DialogContent className="max-w-2xl bg-popover border-border text-foreground">
          <DialogHeader>
            <DialogTitle className="text-foreground">Select Booking Candidate</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {scanResolution?.candidates.map((candidate) => (
              <button
                key={candidate.bookingId}
                type="button"
                className="w-full text-left rounded-md border border-border p-3 hover:bg-white/5"
                onClick={() => void handleCandidateSelection(candidate)}
                disabled={scanLoading}
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">
                    Booking #{candidate.bookingId} • {candidate.customerName}
                  </p>
                  <Badge variant="secondary">{statusLabels[candidate.status]}</Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Target: {candidate.targetName}
                  {candidate.componentName ? ` (Component: ${candidate.componentName})` : ''}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {new Date(candidate.startDate).toLocaleString()} -{' '}
                  {new Date(candidate.endDate).toLocaleString()}
                </p>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {scannerOpen && (
        <BarcodeScanner onScan={handleScannerDecoded} onClose={() => setScannerOpen(false)} />
      )}
    </div>
  );
}
