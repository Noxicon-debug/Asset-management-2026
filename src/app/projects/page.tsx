"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, FolderKanban, Loader2, Plus, RefreshCw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  PROJECT_SERVICE_CREATE_OPTIONS,
  PROJECT_SERVICE_LABELS,
  type ProjectServiceType,
} from '@/lib/project-types';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

type ProjectStatus = 'yet_to_start' | 'pending' | 'completed' | 'cancelled';
type StageState = 'pending' | 'in_progress' | 'done' | 'skipped';

type ProjectListEntry = {
  project: {
    id: number;
    projectCode: string;
    bookingId: number;
    title: string;
    serviceType: ProjectServiceType;
    status: ProjectStatus;
    currentStage: string;
    updatedAt: string;
  };
  booking: {
    id: number;
    status: string;
    startDate: string;
    endDate: string;
  } | null;
  customer: {
    id: number;
    name: string;
    email: string;
  } | null;
  gallery: {
    assetCount: number;
    previewAsset: {
      id: number;
      fileName: string;
      mimeType: string | null;
      nasRelativePath: string | null;
      storageMode: string;
    } | null;
    primaryNasPath: string | null;
  };
  finance: {
    expenseCount: number;
    totalExpenseCents: number;
  };
};

type ProjectDetail = {
  project: {
    id: number;
    projectCode: string;
    bookingId: number;
    customerId: number;
    title: string;
    description: string | null;
    serviceType: ProjectServiceType;
    status: ProjectStatus;
    currentStage: string;
    priority: string;
    startDate: string | null;
    dueDate: string | null;
    createdAt: string;
    updatedAt: string;
  };
  customer: {
    id: number;
    name: string;
    email: string;
    phone: string | null;
  } | null;
  booking: {
    id: number;
    status: string;
    startDate: string;
    endDate: string;
  } | null;
  stages: Array<{
    id: number;
    stageKey: string;
    stageLabel: string;
    stageOrder: number;
    state: StageState;
    startedAt: string | null;
    completedAt: string | null;
    notes: string | null;
  }>;
  tasks: Array<{
    id: number;
    stageKey: string;
    title: string;
    isRequired: boolean;
    isDone: boolean;
  }>;
  deliveries: Array<{
    id: number;
    deliveryVersion: number;
    title: string;
    deliveryPathOrLink: string;
    clientStatus: 'sent' | 'under_review' | 'revision_requested' | 'approved';
  }>;
  activity: Array<{
    id: number;
    eventType: string;
    message: string;
    createdAt: string;
  }>;
  finance: {
    expenseCount: number;
    totalExpenseCents: number;
  };
};

type AssetRecord = {
  id: number;
  stageKey: string;
  assetType: string;
  storageMode: string;
  nasRelativePath: string | null;
  fileName: string;
  sizeBytes: number | null;
  createdAt: string;
};

type BookingOption = {
  booking: {
    id: number;
    status: string;
  };
  customer: {
    name: string;
  } | null;
};

const statusLabel: Record<ProjectStatus, string> = {
  yet_to_start: 'Yet to Start',
  pending: 'Pending',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const statusBadgeClass: Record<ProjectStatus, string> = {
  yet_to_start: 'bg-slate-700 text-foreground',
  pending: 'bg-blue-600 text-white',
  completed: 'bg-emerald-600 text-white',
  cancelled: 'bg-rose-700 text-white',
};

const serviceLabel = PROJECT_SERVICE_LABELS;

export default function ProjectsPage() {
  const { data: session, isPending } = useSession();
  const { settings } = useAppSettings();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [projectRows, setProjectRows] = useState<ProjectListEntry[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [filterStatus, setFilterStatus] = useState<'all' | ProjectStatus>('all');
  const [search, setSearch] = useState('');

  const [bookings, setBookings] = useState<BookingOption[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    bookingId: '',
    serviceType: 'video_production' as ProjectServiceType,
    title: '',
  });

  const [newTask, setNewTask] = useState({ stageKey: 'pre_production', title: '' });
  const [registerAsset, setRegisterAsset] = useState({
    stageKey: 'ingest_backup',
    assetType: 'raw',
    nasRelativePath: '',
  });
  const [uploadAsset, setUploadAsset] = useState({
    stageKey: 'client_review',
    assetType: 'doc',
    file: null as File | null,
  });
  const [newDelivery, setNewDelivery] = useState({
    title: '',
    deliveryPathOrLink: '',
    notes: '',
  });
  const [stageDraft, setStageDraft] = useState<Record<string, StageState>>({});

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login?next=%2Fprojects');
    }
  }, [isPending, router, session]);

  useEffect(() => {
    if (!selectedProjectId && projectRows.length > 0) {
      setSelectedProjectId(projectRows[0].project.id);
    }
  }, [projectRows, selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId) {
      setDetail(null);
      setAssets([]);
      return;
    }
    void fetchDetail(selectedProjectId, true);
  }, [selectedProjectId]);

  useEffect(() => {
    const nextState: Record<string, StageState> = {};
    for (const stage of detail?.stages || []) {
      nextState[stage.stageKey] = stage.state;
    }
    setStageDraft(nextState);
  }, [detail]);

  const fetchAll = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) {
        setLoading(true);
      }
      const [projectsRes, bookingsRes] = await Promise.all([
        fetch('/api/projects', { cache: 'no-store' }),
        fetch('/api/bookings', { cache: 'no-store' }),
      ]);
      if (!projectsRes.ok || !bookingsRes.ok) {
        throw new Error('Failed to load projects');
      }
      const [projectsData, bookingsData] = await Promise.all([
        projectsRes.json(),
        bookingsRes.json(),
      ]);
      setProjectRows(projectsData);
      setBookings(bookingsData);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to load projects');
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, []);

  const fetchDetail = useCallback(async (projectId: number, showRefreshing = true) => {
    try {
      if (showRefreshing) {
        setRefreshing(true);
      }
      const [detailRes, assetsRes] = await Promise.all([
        fetch(`/api/projects/${projectId}`, { cache: 'no-store' }),
        fetch(`/api/projects/${projectId}/assets`, { cache: 'no-store' }),
      ]);
      if (!detailRes.ok || !assetsRes.ok) {
        throw new Error('Failed to load project details');
      }
      const [detailData, assetData] = await Promise.all([
        detailRes.json(),
        assetsRes.json(),
      ]);
      setDetail(detailData);
      setAssets(assetData);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to load project details');
    } finally {
      if (showRefreshing) {
        setRefreshing(false);
      }
    }
  }, []);

  const refreshCurrent = async () => {
    await fetchAll(false);
    if (selectedProjectId) {
      await fetchDetail(selectedProjectId, false);
    }
  };

  useEffect(() => {
    if (!session?.user) return;

    const refresh = () => {
      void fetchAll(false);
      if (selectedProjectId) {
        void fetchDetail(selectedProjectId, false);
      }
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
  }, [session, selectedProjectId, fetchAll, fetchDetail]);

  const handleCreateProject = async (event: React.FormEvent) => {
    event.preventDefault();
    const bookingId = Number(createForm.bookingId);
    if (!Number.isInteger(bookingId)) {
      toast.error('Select a booking');
      return;
    }

    try {
      setCreating(true);
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId,
          serviceType: createForm.serviceType,
          title: createForm.title || null,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to create project');

      toast.success('Project created');
      setCreateOpen(false);
      setCreateForm({ bookingId: '', serviceType: 'video_production', title: '' });
      await fetchAll();
      if (payload?.project?.id) setSelectedProjectId(payload.project.id);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to create project');
    } finally {
      setCreating(false);
    }
  };

  const handleStageUpdate = async (stageKey: string) => {
    if (!selectedProjectId) return;
    const state = stageDraft[stageKey];
    if (!state) return;

    try {
      const response = await fetch(
        `/api/projects/${selectedProjectId}/workflow/stages/${stageKey}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state }),
        }
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to update stage');
      toast.success('Stage updated');
      await refreshCurrent();
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update stage');
    }
  };

  const toggleTask = async (taskId: number, isDone: boolean) => {
    if (!selectedProjectId) return;
    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/tasks/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isDone: !isDone }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to update task');
      await fetchDetail(selectedProjectId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update task');
    }
  };

  const createTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedProjectId) return;
    if (!newTask.title.trim()) {
      toast.error('Task title is required');
      return;
    }

    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newTask),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to create task');
      toast.success('Task added');
      setNewTask((previous) => ({ ...previous, title: '' }));
      await fetchDetail(selectedProjectId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to add task');
    }
  };

  const registerNasAsset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedProjectId) return;
    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/assets/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(registerAsset),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to register asset');
      toast.success('NAS asset registered');
      setRegisterAsset((previous) => ({ ...previous, nasRelativePath: '' }));
      await fetchDetail(selectedProjectId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to register asset');
    }
  };

  const uploadSmallAsset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedProjectId || !uploadAsset.file) {
      toast.error('Choose a file to upload');
      return;
    }

    try {
      const formData = new FormData();
      formData.append('file', uploadAsset.file);
      formData.append('stageKey', uploadAsset.stageKey);
      formData.append('assetType', uploadAsset.assetType);

      const response = await fetch(`/api/projects/${selectedProjectId}/assets/upload`, {
        method: 'POST',
        body: formData,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to upload file');

      toast.success('File uploaded');
      setUploadAsset((previous) => ({ ...previous, file: null }));
      await fetchDetail(selectedProjectId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to upload file');
    }
  };

  const createDelivery = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedProjectId) return;
    if (!newDelivery.title.trim() || !newDelivery.deliveryPathOrLink.trim()) {
      toast.error('Delivery title and link/path are required');
      return;
    }

    try {
      const response = await fetch(`/api/projects/${selectedProjectId}/deliveries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newDelivery),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to create delivery');

      toast.success('Delivery added');
      setNewDelivery({ title: '', deliveryPathOrLink: '', notes: '' });
      await fetchDetail(selectedProjectId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to create delivery');
    }
  };

  const updateDeliveryStatus = async (deliveryId: number, clientStatus: string) => {
    if (!selectedProjectId) return;
    try {
      const response = await fetch(
        `/api/projects/${selectedProjectId}/deliveries/${deliveryId}/status`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientStatus }),
        }
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'Failed to update delivery status');

      toast.success('Delivery status updated');
      await fetchDetail(selectedProjectId);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update delivery status');
    }
  };

  const filteredProjects = useMemo(() => {
    return projectRows.filter((entry) => {
      if (filterStatus !== 'all' && entry.project.status !== filterStatus) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        entry.project.projectCode.toLowerCase().includes(q) ||
        entry.project.title.toLowerCase().includes(q) ||
        (entry.customer?.name || '').toLowerCase().includes(q)
      );
    });
  }, [projectRows, filterStatus, search]);

  const statusCounts = useMemo(() => {
    return {
      yet_to_start: projectRows.filter((entry) => entry.project.status === 'yet_to_start').length,
      pending: projectRows.filter((entry) => entry.project.status === 'pending').length,
      completed: projectRows.filter((entry) => entry.project.status === 'completed').length,
      cancelled: projectRows.filter((entry) => entry.project.status === 'cancelled').length,
    };
  }, [projectRows]);

  const progress = useMemo(() => {
    const tasks = detail?.tasks || [];
    const totalRequired = tasks.filter((task) => task.isRequired).length;
    const doneRequired = tasks.filter((task) => task.isRequired && task.isDone).length;
    const percent = totalRequired === 0 ? 0 : Math.round((doneRequired / totalRequired) * 100);
    return { totalRequired, doneRequired, percent };
  }, [detail]);

  const toNasFileUrl = (relativePath: string | null) => {
    if (!relativePath) return null;
    const root = (settings.nasRootPath || '').replace(/\/+$/, '');
    const rel = relativePath.replace(/^\/+/, '');
    if (!root) return null;
    return `file://${encodeURI(`${root}/${rel}`)}`;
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
          <Loader2 className="h-8 w-8 animate-spin mx-auto" />
          <p className="mt-3 text-muted-foreground">Loading projects...</p>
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
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex items-center gap-3">
          <Link href="/dashboard">
            <Button variant="ghost" size="icon" className="border-border text-foreground hover:bg-muted">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="flex-1">
            <h1 className="text-3xl font-semibold text-foreground flex items-center gap-2">
              <FolderKanban className="h-8 w-8 text-primary" />
              Projects
            </h1>
            <p className="text-muted-foreground">Multimedia workflow from booking to delivery approval.</p>
          </div>
          <Button variant="outline" className="border-border text-foreground" onClick={refreshCurrent}>
            <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="bg-primary hover:opacity-90 text-primary-foreground">
                <Plus className="h-4 w-4 mr-2" />
                New Project
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Project from Booking</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleCreateProject} className="space-y-3">
                <div className="grid gap-2">
                  <Label>Booking</Label>
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    value={createForm.bookingId}
                    onChange={(event) =>
                      setCreateForm((previous) => ({ ...previous, bookingId: event.target.value }))
                    }
                    required
                  >
                    <option value="">Select booking...</option>
                    {bookings.map((entry) => (
                      <option key={entry.booking.id} value={entry.booking.id}>
                        #{entry.booking.id} - {entry.customer?.name || 'Unknown customer'} ({entry.booking.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label>Service Template</Label>
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    value={createForm.serviceType}
                    onChange={(event) =>
                      setCreateForm((previous) => ({
                        ...previous,
                        serviceType: event.target.value as ProjectServiceType,
                      }))
                    }
                  >
                    {PROJECT_SERVICE_CREATE_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {serviceLabel[value]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label>Title (optional override)</Label>
                  <Input
                    value={createForm.title}
                    onChange={(event) =>
                      setCreateForm((previous) => ({ ...previous, title: event.target.value }))
                    }
                    placeholder="Client Campaign Title"
                  />
                </div>
                <Button type="submit" disabled={creating} className="w-full">
                  {creating ? 'Creating...' : 'Create Project'}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {(['yet_to_start', 'pending', 'completed', 'cancelled'] as ProjectStatus[]).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus((previous) => (previous === status ? 'all' : status))}
              className="rounded-md border border-border bg-muted px-3 py-2 text-left"
            >
              <p className="text-xs text-muted-foreground">{statusLabel[status]}</p>
              <p className="text-xl text-foreground font-semibold">{statusCounts[status]}</p>
            </button>
          ))}
        </div>

        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-foreground">Project Gallery</CardTitle>
          </CardHeader>
          <CardContent>
            {projectRows.length === 0 ? (
              <div className="text-sm text-muted-foreground py-8 text-center">
                No projects available for gallery preview.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {projectRows.map((entry) => {
                  const preview = entry.gallery?.previewAsset;
                  const nasUrl = toNasFileUrl(entry.gallery?.primaryNasPath || preview?.nasRelativePath || null);
                  const canPreviewImage = !!preview && (preview.mimeType?.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(preview.fileName));
                  return (
                    <div
                      key={entry.project.id}
                      className="rounded-md border border-white/15 bg-muted overflow-hidden"
                    >
                      <div className="h-32 bg-muted relative">
                        {preview && canPreviewImage ? (
                          <img
                            src={`/api/projects/assets/${preview.id}/preview`}
                            alt={entry.project.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-muted-foreground text-xs">
                            No preview image
                          </div>
                        )}
                      </div>
                      <div className="p-2 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-muted-foreground truncate">{entry.project.projectCode}</p>
                          <Badge className={statusBadgeClass[entry.project.status]}>
                            {statusLabel[entry.project.status]}
                          </Badge>
                        </div>
                        <p className="text-sm text-foreground truncate">{entry.project.title}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {entry.customer?.name || 'Unknown customer'} • {entry.gallery.assetCount} assets •{' '}
                          {settings.financeCurrencyCode} {(entry.finance.totalExpenseCents / 100).toFixed(2)} expenses
                        </p>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-border text-foreground"
                            onClick={() => setSelectedProjectId(entry.project.id)}
                          >
                            Open
                          </Button>
                          {nasUrl ? (
                            <a
                              href={nasUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs underline text-muted-foreground hover:text-foreground truncate"
                            >
                              NAS Link
                            </a>
                          ) : (
                            <span className="text-xs text-muted-foreground">NAS unavailable</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid lg:grid-cols-5 gap-4">
          <Card className="lg:col-span-2 bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground">Project List</CardTitle>
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by code, title, customer"
                className="bg-muted border-border text-foreground placeholder:text-muted-foreground"
              />
            </CardHeader>
            <CardContent className="space-y-2 max-h-[760px] overflow-y-auto">
              {filteredProjects.length === 0 ? (
                <div className="text-sm text-muted-foreground py-8 text-center">No projects found.</div>
              ) : (
                filteredProjects.map((entry) => (
                  <button
                    key={entry.project.id}
                    type="button"
                    onClick={() => setSelectedProjectId(entry.project.id)}
                    className={`w-full text-left rounded-md border p-3 transition-colors ${
                      selectedProjectId === entry.project.id
                        ? 'border-[var(--app-accent-color)] bg-muted'
                        : 'border-white/15 hover:bg-muted'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">{entry.project.projectCode}</p>
                      <Badge className={statusBadgeClass[entry.project.status]}>
                        {statusLabel[entry.project.status]}
                      </Badge>
                    </div>
                    <p className="text-sm text-foreground mt-1">{entry.project.title}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {entry.customer?.name || 'Unknown customer'} • {serviceLabel[entry.project.serviceType]}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Expenses: {settings.financeCurrencyCode}{' '}
                      {(entry.finance.totalExpenseCents / 100).toFixed(2)} ({entry.finance.expenseCount})
                    </p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <div className="lg:col-span-3 space-y-4">
            {!detail ? (
              <Card className="bg-card border-border">
                <CardContent className="py-16 text-center text-muted-foreground">
                  Select a project to view details.
                </CardContent>
              </Card>
            ) : (
              <>
                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-foreground flex items-center justify-between gap-3">
                      <div>
                        <p>{detail.project.projectCode}</p>
                        <p className="text-sm text-muted-foreground font-normal mt-1">{detail.project.title}</p>
                      </div>
                      <Badge className={statusBadgeClass[detail.project.status]}>
                        {statusLabel[detail.project.status]}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid md:grid-cols-2 gap-3 text-sm">
                    <div className="text-muted-foreground">
                      <p><span className="text-muted-foreground">Customer:</span> {detail.customer?.name || 'N/A'}</p>
                      <p><span className="text-muted-foreground">Service:</span> {serviceLabel[detail.project.serviceType]}</p>
                      <p><span className="text-muted-foreground">Current Stage:</span> {detail.project.currentStage}</p>
                    </div>
                    <div className="text-muted-foreground">
                      <p><span className="text-muted-foreground">Booking:</span> #{detail.project.bookingId}</p>
                      <p><span className="text-muted-foreground">Booking Status:</span> {detail.booking?.status || 'N/A'}</p>
                      <p><span className="text-muted-foreground">Due:</span> {detail.project.dueDate ? new Date(detail.project.dueDate).toLocaleString() : 'N/A'}</p>
                      <p>
                        <span className="text-muted-foreground">Expenses:</span> {settings.financeCurrencyCode}{' '}
                        {(detail.finance.totalExpenseCents / 100).toFixed(2)} ({detail.finance.expenseCount})
                      </p>
                    </div>
                    {detail.project.description ? (
                      <p className="text-muted-foreground md:col-span-2">{detail.project.description}</p>
                    ) : null}
                    <div className="md:col-span-2 space-y-2">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Required Task Completion</span>
                        <span>
                          {progress.doneRequired}/{progress.totalRequired} ({progress.percent}%)
                        </span>
                      </div>
                      <Progress value={progress.percent} className="h-2 bg-muted" />
                    </div>
                    <div className="md:col-span-2">
                      <Link href="/bookings" className="text-sm underline text-muted-foreground hover:text-foreground">
                        Open Booking Operations
                      </Link>
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-foreground">Workflow Stages</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {detail.stages.map((stage) => (
                      <div key={stage.id} className="rounded-md border border-border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-foreground font-medium">{stage.stageOrder}. {stage.stageLabel}</p>
                            <p className="text-xs text-muted-foreground">{stage.stageKey}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              className="h-9 rounded-md border border-border bg-muted px-2 text-foreground text-sm"
                              value={stageDraft[stage.stageKey] || stage.state}
                              onChange={(event) =>
                                setStageDraft((previous) => ({
                                  ...previous,
                                  [stage.stageKey]: event.target.value as StageState,
                                }))
                              }
                            >
                              <option value="pending">Pending</option>
                              <option value="in_progress">In Progress</option>
                              <option value="done">Done</option>
                              <option value="skipped">Skipped</option>
                            </select>
                            <Button size="sm" onClick={() => handleStageUpdate(stage.stageKey)}>
                              Apply
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-foreground">Checklist Tasks</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <form onSubmit={createTask} className="grid md:grid-cols-4 gap-2">
                      <select
                        className="h-10 rounded-md border border-border bg-muted px-3 text-foreground"
                        value={newTask.stageKey}
                        onChange={(event) => setNewTask((previous) => ({ ...previous, stageKey: event.target.value }))}
                      >
                        {detail.stages.map((stage) => (
                          <option key={stage.id} value={stage.stageKey}>{stage.stageLabel}</option>
                        ))}
                      </select>
                      <Input
                        className="md:col-span-2 bg-muted border-border text-foreground"
                        value={newTask.title}
                        onChange={(event) => setNewTask((previous) => ({ ...previous, title: event.target.value }))}
                        placeholder="Add task"
                      />
                      <Button type="submit">Add Task</Button>
                    </form>

                    <div className="space-y-1 max-h-56 overflow-y-auto">
                      {detail.tasks.map((task) => (
                        <label key={task.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={task.isDone}
                            onChange={() => toggleTask(task.id, task.isDone)}
                          />
                          <span className={task.isDone ? 'line-through text-muted-foreground' : ''}>{task.title}</span>
                          <span className="text-xs text-muted-foreground">[{task.stageKey}]</span>
                        </label>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-foreground">Assets (Hybrid NAS)</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <form onSubmit={registerNasAsset} className="grid md:grid-cols-4 gap-2">
                      <select
                        className="h-10 rounded-md border border-border bg-muted px-3 text-foreground"
                        value={registerAsset.stageKey}
                        onChange={(event) =>
                          setRegisterAsset((previous) => ({ ...previous, stageKey: event.target.value }))
                        }
                      >
                        {detail.stages.map((stage) => (
                          <option key={stage.id} value={stage.stageKey}>{stage.stageLabel}</option>
                        ))}
                      </select>
                      <select
                        className="h-10 rounded-md border border-border bg-muted px-3 text-foreground"
                        value={registerAsset.assetType}
                        onChange={(event) =>
                          setRegisterAsset((previous) => ({ ...previous, assetType: event.target.value }))
                        }
                      >
                        <option value="raw">raw</option>
                        <option value="select">select</option>
                        <option value="edit">edit</option>
                        <option value="final">final</option>
                        <option value="doc">doc</option>
                        <option value="preview">preview</option>
                      </select>
                      <Input
                        className="md:col-span-2 bg-muted border-border text-foreground"
                        value={registerAsset.nasRelativePath}
                        onChange={(event) =>
                          setRegisterAsset((previous) => ({
                            ...previous,
                            nasRelativePath: event.target.value,
                          }))
                        }
                        placeholder="2026/PRJ-2026-000001/raw/clip-a.mov"
                      />
                      <Button type="submit" className="md:col-span-4">Register NAS Asset</Button>
                    </form>

                    <form onSubmit={uploadSmallAsset} className="grid md:grid-cols-4 gap-2">
                      <select
                        className="h-10 rounded-md border border-border bg-muted px-3 text-foreground"
                        value={uploadAsset.stageKey}
                        onChange={(event) =>
                          setUploadAsset((previous) => ({ ...previous, stageKey: event.target.value }))
                        }
                      >
                        {detail.stages.map((stage) => (
                          <option key={stage.id} value={stage.stageKey}>{stage.stageLabel}</option>
                        ))}
                      </select>
                      <select
                        className="h-10 rounded-md border border-border bg-muted px-3 text-foreground"
                        value={uploadAsset.assetType}
                        onChange={(event) =>
                          setUploadAsset((previous) => ({ ...previous, assetType: event.target.value }))
                        }
                      >
                        <option value="doc">doc</option>
                        <option value="preview">preview</option>
                      </select>
                      <Input
                        type="file"
                        className="md:col-span-2 bg-muted border-border text-foreground"
                        onChange={(event) =>
                          setUploadAsset((previous) => ({
                            ...previous,
                            file: event.target.files?.[0] || null,
                          }))
                        }
                      />
                      <Button type="submit" className="md:col-span-4">
                        <Upload className="h-4 w-4 mr-2" />
                        Upload Small File
                      </Button>
                    </form>

                    <div className="max-h-48 overflow-y-auto space-y-1">
                      {assets.map((asset) => (
                        <div key={asset.id} className="text-xs text-muted-foreground border border-border rounded-md p-2">
                          <p className="font-medium">{asset.fileName} <span className="text-muted-foreground">({asset.assetType})</span></p>
                          <p className="text-muted-foreground">{asset.nasRelativePath || '-'} </p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-foreground">Deliveries & Approval Loop</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <form onSubmit={createDelivery} className="grid md:grid-cols-2 gap-2">
                      <Input
                        value={newDelivery.title}
                        onChange={(event) =>
                          setNewDelivery((previous) => ({ ...previous, title: event.target.value }))
                        }
                        placeholder="Delivery title"
                        className="bg-muted border-border text-foreground"
                      />
                      <Input
                        value={newDelivery.deliveryPathOrLink}
                        onChange={(event) =>
                          setNewDelivery((previous) => ({
                            ...previous,
                            deliveryPathOrLink: event.target.value,
                          }))
                        }
                        placeholder="NAS path or URL"
                        className="bg-muted border-border text-foreground"
                      />
                      <Textarea
                        value={newDelivery.notes}
                        onChange={(event) =>
                          setNewDelivery((previous) => ({ ...previous, notes: event.target.value }))
                        }
                        placeholder="Notes"
                        rows={2}
                        className="md:col-span-2 bg-muted border-border text-foreground"
                      />
                      <Button type="submit" className="md:col-span-2">Create Delivery</Button>
                    </form>

                    <div className="space-y-2">
                      {detail.deliveries.map((delivery) => (
                        <div key={delivery.id} className="rounded-md border border-border p-2 text-sm text-muted-foreground">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p>v{delivery.deliveryVersion}: {delivery.title}</p>
                            <select
                              className="h-8 rounded-md border border-border bg-muted px-2 text-foreground text-xs"
                              value={delivery.clientStatus}
                              onChange={(event) =>
                                updateDeliveryStatus(delivery.id, event.target.value)
                              }
                            >
                              <option value="sent">sent</option>
                              <option value="under_review">under_review</option>
                              <option value="revision_requested">revision_requested</option>
                              <option value="approved">approved</option>
                            </select>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">{delivery.deliveryPathOrLink}</p>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card className="bg-card border-border">
                  <CardHeader>
                    <CardTitle className="text-foreground">Activity Timeline</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 max-h-64 overflow-y-auto">
                    {detail.activity.map((entry) => (
                      <div key={entry.id} className="rounded-md border border-border p-2 text-sm text-muted-foreground">
                        <p>{entry.message}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {new Date(entry.createdAt).toLocaleString()} • {entry.eventType}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
