"use client";

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { RefreshCw, Save, ShieldCheck, Upload } from 'lucide-react';
import { useSession } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';

type EditableSettingsForm = {
  appName: string;
  appTagline: string;
  logoUrl: string;
  faviconUrl: string;
  themeMode: 'system' | 'light' | 'dark';
  accentColor: string;
  backgroundMode: 'gradient' | 'image' | 'solid';
  backgroundImageUrl: string;
  backgroundGradientFrom: string;
  backgroundGradientTo: string;
  backgroundOverlayOpacity: number;
  density: 'compact' | 'comfortable' | 'spacious';
  radius: 'sm' | 'md' | 'lg';
  locale: string;
  timezone: string;
  dateFormat: string;
  financeCurrencyCode: string;
  enableGoogleCalendar: boolean;
  enableMicrosoftTeams: boolean;
  bookingSyncIntervalSeconds: number;
  nasRootPath: string;
  enableProjectStorage: boolean;
  allowSmallFileUploads: boolean;
  smallUploadMaxMb: number;
  deploymentMode: 'standalone' | 'cloud_hub' | 'onprem_edge';
  instanceId: string;
  instanceName: string;
  hybridSyncEnabled: boolean;
  hybridSyncHubUrl: string;
  hybridSyncIntervalSeconds: number;
  hybridSyncBatchSize: number;
  hybridSyncTimeoutSeconds: number;
  hybridSyncMaxRetries: number;
  hybridSyncBackoffSeconds: number;
  hybridSyncPushEnabled: boolean;
  hybridSyncPullEnabled: boolean;
  hybridSyncIncludeSettings: boolean;
  hybridSyncIncludeSmallUploads: boolean;
  hybridSyncSmallUploadMaxMb: number;
  maintenanceMode: boolean;
  readOnlyMode: boolean;
  maintenanceBanner: string;
  activityRetentionDays: number;
  conflictRetentionDays: number;
  tombstoneRetentionDays: number;
  cmsEnabled: boolean;
  cmsProvider: 'generic';
  cmsBaseUrl: string;
  cmsContentEndpoint: string;
  cmsCacheTtlSeconds: number;
  cmsWebhookEnabled: boolean;
};

type HybridPeer = {
  id: number;
  nodeId: string;
  displayName: string;
  enabled: boolean;
  lastSeenAt: string | null;
  updatedAt: string | null;
};

export default function SettingsPage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const { settings, isLoading, isSaving, saveSettings, uploadAsset, refreshSettings } =
    useAppSettings();

  const [role, setRole] = useState<'admin' | 'user' | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);
  const [testingProvider, setTestingProvider] = useState<'google' | 'microsoft' | null>(null);
  const [providerStatus, setProviderStatus] = useState<{
    google: {
      isConnected: boolean;
      accountEmail: string | null;
      expiresAt: string | null;
    };
    microsoft: {
      isConnected: boolean;
      accountEmail: string | null;
      expiresAt: string | null;
    };
  }>({
    google: { isConnected: false, accountEmail: null, expiresAt: null },
    microsoft: { isConnected: false, accountEmail: null, expiresAt: null },
  });
  const [hybridStatus, setHybridStatus] = useState<{
    pendingFileQueue: number;
    conflictCount: number;
    stateUpdatedAt: string | null;
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    lastError: string | null;
  }>({
    pendingFileQueue: 0,
    conflictCount: 0,
    stateUpdatedAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
  });
  const [runningHybridSync, setRunningHybridSync] = useState(false);
  const [runningCmsSync, setRunningCmsSync] = useState(false);
  const [savingHybridCredentials, setSavingHybridCredentials] = useState(false);
  const [savingCmsCredentials, setSavingCmsCredentials] = useState(false);
  const [hybridApiKeyInput, setHybridApiKeyInput] = useState('');
  const [hybridPeerNodeIdInput, setHybridPeerNodeIdInput] = useState('');
  const [cmsApiTokenInput, setCmsApiTokenInput] = useState('');
  const [cmsWebhookSecretInput, setCmsWebhookSecretInput] = useState('');
  const [hybridPeers, setHybridPeers] = useState<HybridPeer[]>([]);
  const [hybridPeersLoading, setHybridPeersLoading] = useState(false);
  const [newPeerNodeId, setNewPeerNodeId] = useState('');
  const [newPeerDisplayName, setNewPeerDisplayName] = useState('');
  const [issuedPeerKey, setIssuedPeerKey] = useState<string | null>(null);
  const [form, setForm] = useState<EditableSettingsForm>({
    appName: settings.appName,
    appTagline: settings.appTagline,
    logoUrl: settings.logoUrl || '',
    faviconUrl: settings.faviconUrl || '',
    themeMode: settings.themeMode,
    accentColor: settings.accentColor,
    backgroundMode: settings.backgroundMode,
    backgroundImageUrl: settings.backgroundImageUrl || '',
    backgroundGradientFrom: settings.backgroundGradientFrom,
    backgroundGradientTo: settings.backgroundGradientTo,
    backgroundOverlayOpacity: settings.backgroundOverlayOpacity,
    density: settings.density,
    radius: settings.radius,
    locale: settings.locale,
    timezone: settings.timezone,
    dateFormat: settings.dateFormat,
    financeCurrencyCode: settings.financeCurrencyCode,
    enableGoogleCalendar: settings.enableGoogleCalendar,
    enableMicrosoftTeams: settings.enableMicrosoftTeams,
    bookingSyncIntervalSeconds: settings.bookingSyncIntervalSeconds,
    nasRootPath: settings.nasRootPath,
    enableProjectStorage: settings.enableProjectStorage,
    allowSmallFileUploads: settings.allowSmallFileUploads,
    smallUploadMaxMb: settings.smallUploadMaxMb,
    deploymentMode: settings.deploymentMode,
    instanceId: settings.instanceId,
    instanceName: settings.instanceName,
    hybridSyncEnabled: settings.hybridSyncEnabled,
    hybridSyncHubUrl: settings.hybridSyncHubUrl || '',
    hybridSyncIntervalSeconds: settings.hybridSyncIntervalSeconds,
    hybridSyncBatchSize: settings.hybridSyncBatchSize,
    hybridSyncTimeoutSeconds: settings.hybridSyncTimeoutSeconds,
    hybridSyncMaxRetries: settings.hybridSyncMaxRetries,
    hybridSyncBackoffSeconds: settings.hybridSyncBackoffSeconds,
    hybridSyncPushEnabled: settings.hybridSyncPushEnabled,
    hybridSyncPullEnabled: settings.hybridSyncPullEnabled,
    hybridSyncIncludeSettings: settings.hybridSyncIncludeSettings,
    hybridSyncIncludeSmallUploads: settings.hybridSyncIncludeSmallUploads,
    hybridSyncSmallUploadMaxMb: settings.hybridSyncSmallUploadMaxMb,
    maintenanceMode: settings.maintenanceMode,
    readOnlyMode: settings.readOnlyMode,
    maintenanceBanner: settings.maintenanceBanner,
    activityRetentionDays: settings.activityRetentionDays,
    conflictRetentionDays: settings.conflictRetentionDays,
    tombstoneRetentionDays: settings.tombstoneRetentionDays,
    cmsEnabled: settings.cmsEnabled,
    cmsProvider: settings.cmsProvider,
    cmsBaseUrl: settings.cmsBaseUrl || '',
    cmsContentEndpoint: settings.cmsContentEndpoint,
    cmsCacheTtlSeconds: settings.cmsCacheTtlSeconds,
    cmsWebhookEnabled: settings.cmsWebhookEnabled,
  });

  const canEdit = role === 'admin';

  useEffect(() => {
    setForm({
      appName: settings.appName,
      appTagline: settings.appTagline,
      logoUrl: settings.logoUrl || '',
      faviconUrl: settings.faviconUrl || '',
      themeMode: settings.themeMode,
      accentColor: settings.accentColor,
      backgroundMode: settings.backgroundMode,
      backgroundImageUrl: settings.backgroundImageUrl || '',
      backgroundGradientFrom: settings.backgroundGradientFrom,
      backgroundGradientTo: settings.backgroundGradientTo,
      backgroundOverlayOpacity: settings.backgroundOverlayOpacity,
      density: settings.density,
      radius: settings.radius,
      locale: settings.locale,
      timezone: settings.timezone,
      dateFormat: settings.dateFormat,
      financeCurrencyCode: settings.financeCurrencyCode,
      enableGoogleCalendar: settings.enableGoogleCalendar,
      enableMicrosoftTeams: settings.enableMicrosoftTeams,
      bookingSyncIntervalSeconds: settings.bookingSyncIntervalSeconds,
      nasRootPath: settings.nasRootPath,
      enableProjectStorage: settings.enableProjectStorage,
      allowSmallFileUploads: settings.allowSmallFileUploads,
      smallUploadMaxMb: settings.smallUploadMaxMb,
      deploymentMode: settings.deploymentMode,
      instanceId: settings.instanceId,
      instanceName: settings.instanceName,
      hybridSyncEnabled: settings.hybridSyncEnabled,
      hybridSyncHubUrl: settings.hybridSyncHubUrl || '',
      hybridSyncIntervalSeconds: settings.hybridSyncIntervalSeconds,
      hybridSyncBatchSize: settings.hybridSyncBatchSize,
      hybridSyncTimeoutSeconds: settings.hybridSyncTimeoutSeconds,
      hybridSyncMaxRetries: settings.hybridSyncMaxRetries,
      hybridSyncBackoffSeconds: settings.hybridSyncBackoffSeconds,
      hybridSyncPushEnabled: settings.hybridSyncPushEnabled,
      hybridSyncPullEnabled: settings.hybridSyncPullEnabled,
      hybridSyncIncludeSettings: settings.hybridSyncIncludeSettings,
      hybridSyncIncludeSmallUploads: settings.hybridSyncIncludeSmallUploads,
      hybridSyncSmallUploadMaxMb: settings.hybridSyncSmallUploadMaxMb,
      maintenanceMode: settings.maintenanceMode,
      readOnlyMode: settings.readOnlyMode,
      maintenanceBanner: settings.maintenanceBanner,
      activityRetentionDays: settings.activityRetentionDays,
      conflictRetentionDays: settings.conflictRetentionDays,
      tombstoneRetentionDays: settings.tombstoneRetentionDays,
      cmsEnabled: settings.cmsEnabled,
      cmsProvider: settings.cmsProvider,
      cmsBaseUrl: settings.cmsBaseUrl || '',
      cmsContentEndpoint: settings.cmsContentEndpoint,
      cmsCacheTtlSeconds: settings.cmsCacheTtlSeconds,
      cmsWebhookEnabled: settings.cmsWebhookEnabled,
    });
  }, [settings]);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login?next=%2Fsettings');
    }
  }, [isPending, session, router]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const integrationProvider = params.get('integration');
    const integrationStatus = params.get('status');
    const integrationError = params.get('error');

    if (integrationProvider && integrationStatus) {
      if (integrationStatus === 'connected') {
        toast.success(
          `${integrationProvider === 'google' ? 'Google Calendar' : 'Microsoft Teams'} connected`
        );
      } else if (integrationStatus === 'failed') {
        toast.error(
          integrationError
            ? `Connection failed: ${integrationError}`
            : 'Integration connection failed'
        );
      }
    }
  }, []);

  useEffect(() => {
    const fetchRole = async () => {
      if (!session?.user) {
        setRoleLoading(false);
        return;
      }

      try {
        const rawToken = localStorage.getItem('bearer_token');
        const token = typeof rawToken === 'string' ? rawToken.trim() : '';
        const response = await fetch('/api/auth/me', {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!response.ok) throw new Error('Failed to read user profile');
        const userData = await response.json();
        setRole(userData?.role === 'admin' ? 'admin' : 'user');
      } catch (error) {
        console.error(error);
        setRole('user');
      } finally {
        setRoleLoading(false);
      }
    };

    fetchRole();
  }, [session]);

  useEffect(() => {
    const fetchProviderStatus = async () => {
      if (!session?.user) return;
      try {
        const [googleRes, microsoftRes] = await Promise.all([
          fetch('/api/integrations/google/status'),
          fetch('/api/integrations/microsoft/status'),
        ]);
        if (!googleRes.ok || !microsoftRes.ok) return;
        const [google, microsoft] = await Promise.all([
          googleRes.json(),
          microsoftRes.json(),
        ]);
        setProviderStatus({
          google: {
            isConnected: !!google?.isConnected,
            accountEmail: google?.accountEmail || null,
            expiresAt: google?.expiresAt || null,
          },
          microsoft: {
            isConnected: !!microsoft?.isConnected,
            accountEmail: microsoft?.accountEmail || null,
            expiresAt: microsoft?.expiresAt || null,
          },
        });
      } catch (error) {
        console.error(error);
      }
    };

    fetchProviderStatus();
  }, [session, role]);

  useEffect(() => {
    const fetchHybridStatus = async () => {
      if (!session?.user) return;
      try {
        const response = await fetch('/api/hybrid-sync/status');
        if (!response.ok) return;
        const payload = await response.json();
        const firstState = Array.isArray(payload?.states) ? payload.states[0] : null;
        setHybridStatus({
          pendingFileQueue: Number(payload?.pendingFileQueue || 0),
          conflictCount: Number(payload?.conflictCount || 0),
          stateUpdatedAt: firstState?.updatedAt || null,
          lastSuccessAt: firstState?.lastSuccessAt || null,
          lastFailureAt: firstState?.lastFailureAt || null,
          lastError: firstState?.lastError || null,
        });
      } catch (error) {
        console.error(error);
      }
    };

    fetchHybridStatus();
  }, [session, role, runningHybridSync]);

  useEffect(() => {
    const fetchHybridPeers = async () => {
      if (!session?.user || role !== 'admin') {
        setHybridPeers([]);
        return;
      }

      try {
        setHybridPeersLoading(true);
        const response = await fetch('/api/hybrid-sync/peers');
        if (!response.ok) return;
        const payload = await response.json();
        const peers = Array.isArray(payload) ? payload : [];
        setHybridPeers(
          peers.map((item) => ({
            id: Number(item.id),
            nodeId: typeof item.nodeId === 'string' ? item.nodeId : '',
            displayName:
              typeof item.displayName === 'string' && item.displayName.trim()
                ? item.displayName
                : typeof item.nodeId === 'string'
                  ? item.nodeId
                  : '',
            enabled: !!item.enabled,
            lastSeenAt: typeof item.lastSeenAt === 'string' ? item.lastSeenAt : null,
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : null,
          }))
        );
      } catch (error) {
        console.error(error);
      } finally {
        setHybridPeersLoading(false);
      }
    };

    fetchHybridPeers();
  }, [session, role]);

  const setField = <K extends keyof EditableSettingsForm>(
    key: K,
    value: EditableSettingsForm[K]
  ) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const handleUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'background' | 'favicon',
    field: 'logoUrl' | 'backgroundImageUrl' | 'faviconUrl'
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const result = await uploadAsset(file, target);
    if (!result.ok || !result.url) {
      toast.error(result.error || 'Failed to upload file');
      return;
    }
    setField(field, result.url);
    toast.success('Asset uploaded');
  };

  const hasUnsavedChanges = useMemo(
    () =>
      form.appName !== settings.appName ||
      form.appTagline !== settings.appTagline ||
      form.logoUrl !== (settings.logoUrl || '') ||
      form.faviconUrl !== (settings.faviconUrl || '') ||
      form.themeMode !== settings.themeMode ||
      form.accentColor !== settings.accentColor ||
      form.backgroundMode !== settings.backgroundMode ||
      form.backgroundImageUrl !== (settings.backgroundImageUrl || '') ||
      form.backgroundGradientFrom !== settings.backgroundGradientFrom ||
      form.backgroundGradientTo !== settings.backgroundGradientTo ||
      form.backgroundOverlayOpacity !== settings.backgroundOverlayOpacity ||
      form.density !== settings.density ||
      form.radius !== settings.radius ||
      form.locale !== settings.locale ||
      form.timezone !== settings.timezone ||
      form.dateFormat !== settings.dateFormat ||
      form.financeCurrencyCode !== settings.financeCurrencyCode ||
      form.enableGoogleCalendar !== settings.enableGoogleCalendar ||
      form.enableMicrosoftTeams !== settings.enableMicrosoftTeams ||
      form.bookingSyncIntervalSeconds !== settings.bookingSyncIntervalSeconds ||
      form.nasRootPath !== settings.nasRootPath ||
      form.enableProjectStorage !== settings.enableProjectStorage ||
      form.allowSmallFileUploads !== settings.allowSmallFileUploads ||
      form.smallUploadMaxMb !== settings.smallUploadMaxMb ||
      form.deploymentMode !== settings.deploymentMode ||
      form.instanceId !== settings.instanceId ||
      form.instanceName !== settings.instanceName ||
      form.hybridSyncEnabled !== settings.hybridSyncEnabled ||
      form.hybridSyncHubUrl !== (settings.hybridSyncHubUrl || '') ||
      form.hybridSyncIntervalSeconds !== settings.hybridSyncIntervalSeconds ||
      form.hybridSyncBatchSize !== settings.hybridSyncBatchSize ||
      form.hybridSyncTimeoutSeconds !== settings.hybridSyncTimeoutSeconds ||
      form.hybridSyncMaxRetries !== settings.hybridSyncMaxRetries ||
      form.hybridSyncBackoffSeconds !== settings.hybridSyncBackoffSeconds ||
      form.hybridSyncPushEnabled !== settings.hybridSyncPushEnabled ||
      form.hybridSyncPullEnabled !== settings.hybridSyncPullEnabled ||
      form.hybridSyncIncludeSettings !== settings.hybridSyncIncludeSettings ||
      form.hybridSyncIncludeSmallUploads !== settings.hybridSyncIncludeSmallUploads ||
      form.hybridSyncSmallUploadMaxMb !== settings.hybridSyncSmallUploadMaxMb ||
      form.maintenanceMode !== settings.maintenanceMode ||
      form.readOnlyMode !== settings.readOnlyMode ||
      form.maintenanceBanner !== settings.maintenanceBanner ||
      form.activityRetentionDays !== settings.activityRetentionDays ||
      form.conflictRetentionDays !== settings.conflictRetentionDays ||
      form.tombstoneRetentionDays !== settings.tombstoneRetentionDays ||
      form.cmsEnabled !== settings.cmsEnabled ||
      form.cmsProvider !== settings.cmsProvider ||
      form.cmsBaseUrl !== (settings.cmsBaseUrl || '') ||
      form.cmsContentEndpoint !== settings.cmsContentEndpoint ||
      form.cmsCacheTtlSeconds !== settings.cmsCacheTtlSeconds ||
      form.cmsWebhookEnabled !== settings.cmsWebhookEnabled,
    [form, settings]
  );

  const handleSave = async () => {
    if (!canEdit) return;

    const result = await saveSettings({
      appName: form.appName,
      appTagline: form.appTagline,
      logoUrl: form.logoUrl || null,
      faviconUrl: form.faviconUrl || null,
      themeMode: form.themeMode,
      accentColor: form.accentColor,
      backgroundMode: form.backgroundMode,
      backgroundImageUrl: form.backgroundImageUrl || null,
      backgroundGradientFrom: form.backgroundGradientFrom,
      backgroundGradientTo: form.backgroundGradientTo,
      backgroundOverlayOpacity: form.backgroundOverlayOpacity,
      density: form.density,
      radius: form.radius,
      locale: form.locale,
      timezone: form.timezone,
      dateFormat: form.dateFormat,
      financeCurrencyCode: form.financeCurrencyCode,
      enableGoogleCalendar: form.enableGoogleCalendar,
      enableMicrosoftTeams: form.enableMicrosoftTeams,
      bookingSyncIntervalSeconds: form.bookingSyncIntervalSeconds,
      nasRootPath: form.nasRootPath,
      enableProjectStorage: form.enableProjectStorage,
      allowSmallFileUploads: form.allowSmallFileUploads,
      smallUploadMaxMb: form.smallUploadMaxMb,
      deploymentMode: form.deploymentMode,
      instanceId: form.instanceId,
      instanceName: form.instanceName,
      hybridSyncEnabled: form.hybridSyncEnabled,
      hybridSyncHubUrl: form.hybridSyncHubUrl || null,
      hybridSyncIntervalSeconds: form.hybridSyncIntervalSeconds,
      hybridSyncBatchSize: form.hybridSyncBatchSize,
      hybridSyncTimeoutSeconds: form.hybridSyncTimeoutSeconds,
      hybridSyncMaxRetries: form.hybridSyncMaxRetries,
      hybridSyncBackoffSeconds: form.hybridSyncBackoffSeconds,
      hybridSyncPushEnabled: form.hybridSyncPushEnabled,
      hybridSyncPullEnabled: form.hybridSyncPullEnabled,
      hybridSyncIncludeSettings: form.hybridSyncIncludeSettings,
      hybridSyncIncludeSmallUploads: form.hybridSyncIncludeSmallUploads,
      hybridSyncSmallUploadMaxMb: form.hybridSyncSmallUploadMaxMb,
      maintenanceMode: form.maintenanceMode,
      readOnlyMode: form.readOnlyMode,
      maintenanceBanner: form.maintenanceBanner,
      activityRetentionDays: form.activityRetentionDays,
      conflictRetentionDays: form.conflictRetentionDays,
      tombstoneRetentionDays: form.tombstoneRetentionDays,
      cmsEnabled: form.cmsEnabled,
      cmsProvider: form.cmsProvider,
      cmsBaseUrl: form.cmsBaseUrl || null,
      cmsContentEndpoint: form.cmsContentEndpoint,
      cmsCacheTtlSeconds: form.cmsCacheTtlSeconds,
      cmsWebhookEnabled: form.cmsWebhookEnabled,
    });

    if (!result.ok) {
      toast.error(result.error || 'Failed to save settings');
      return;
    }
    toast.success('Settings updated');
  };

  const handleCmsSync = async () => {
    try {
      setRunningCmsSync(true);
      const response = await fetch('/api/cms/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scopes: ['home', 'login'],
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to run CMS sync');
      }
      toast.success('CMS content synced');
      await refreshSettings();
      await router.refresh();
    } catch (error) {
      toast.error((error as Error).message || 'CMS sync failed');
    } finally {
      setRunningCmsSync(false);
    }
  };

  const handleSaveCmsCredentials = async () => {
    if (!canEdit) return;
    const cmsApiToken = cmsApiTokenInput.trim();
    const cmsWebhookSecret = cmsWebhookSecretInput.trim();

    if (!cmsApiToken && !cmsWebhookSecret) {
      toast.error('Provide a CMS API token and/or webhook secret');
      return;
    }

    try {
      setSavingCmsCredentials(true);
      const response = await fetch('/api/settings/admin/cms-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cmsApiToken,
          cmsWebhookSecret,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to store CMS credentials');
      }
      setCmsApiTokenInput('');
      setCmsWebhookSecretInput('');
      toast.success('CMS credentials stored');
    } catch (error) {
      toast.error((error as Error).message || 'Failed to store CMS credentials');
    } finally {
      setSavingCmsCredentials(false);
    }
  };

  const handleHybridSyncRun = async () => {
    try {
      setRunningHybridSync(true);
      const response = await fetch('/api/hybrid-sync/run', { method: 'POST' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to run hybrid sync');
      }
      toast.success('Hybrid sync cycle completed');
    } catch (error) {
      toast.error((error as Error).message || 'Hybrid sync failed');
    } finally {
      setRunningHybridSync(false);
    }
  };

  const handleSaveHybridCredentials = async () => {
    if (!canEdit) return;
    if (
      !form.hybridSyncHubUrl.trim() ||
      !hybridPeerNodeIdInput.trim() ||
      !hybridApiKeyInput.trim()
    ) {
      toast.error('Hub URL, cloud peer node id, and API key are required');
      return;
    }

    try {
      setSavingHybridCredentials(true);
      const response = await fetch('/api/settings/admin/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hubUrl: form.hybridSyncHubUrl,
          peerNodeId: hybridPeerNodeIdInput,
          apiKey: hybridApiKeyInput,
          enabled: form.hybridSyncEnabled,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to save hybrid credentials');
      }
      setHybridApiKeyInput('');
      toast.success('Hybrid credentials stored');
    } catch (error) {
      toast.error((error as Error).message || 'Failed to save credentials');
    } finally {
      setSavingHybridCredentials(false);
    }
  };

  const handleCreateHybridPeer = async () => {
    if (!canEdit) return;
    if (!newPeerNodeId.trim()) {
      toast.error('Peer node id is required');
      return;
    }

    try {
      const response = await fetch('/api/hybrid-sync/peers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nodeId: newPeerNodeId.trim(),
          displayName: newPeerDisplayName.trim() || undefined,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to create peer');
      }

      setHybridPeers((previous) => [
        ...previous,
        {
          id: Number(payload.id),
          nodeId: String(payload.nodeId || ''),
          displayName: String(payload.displayName || payload.nodeId || ''),
          enabled: !!payload.enabled,
          lastSeenAt: null,
          updatedAt: null,
        },
      ]);
      setNewPeerNodeId('');
      setNewPeerDisplayName('');
      setIssuedPeerKey(typeof payload.apiKey === 'string' ? payload.apiKey : null);
      toast.success('Hybrid peer created');
    } catch (error) {
      toast.error((error as Error).message || 'Failed to create peer');
    }
  };

  const handleToggleHybridPeer = async (peerId: number, enabled: boolean) => {
    if (!canEdit) return;
    try {
      const response = await fetch(`/api/hybrid-sync/peers/${peerId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to update peer');
      }

      setHybridPeers((previous) =>
        previous.map((peer) =>
          peer.id === peerId
            ? {
                ...peer,
                enabled: !!payload.enabled,
                displayName: payload.displayName || peer.displayName,
                lastSeenAt:
                  typeof payload.lastSeenAt === 'string' ? payload.lastSeenAt : peer.lastSeenAt,
                updatedAt:
                  typeof payload.updatedAt === 'string' ? payload.updatedAt : peer.updatedAt,
              }
            : peer
        )
      );
      toast.success(`Peer ${enabled ? 'enabled' : 'disabled'}`);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update peer');
    }
  };

  const handleRotateHybridPeerKey = async (peerId: number) => {
    if (!canEdit) return;
    try {
      const response = await fetch(`/api/hybrid-sync/peers/${peerId}/rotate-key`, {
        method: 'POST',
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to rotate key');
      }
      setIssuedPeerKey(typeof payload.apiKey === 'string' ? payload.apiKey : null);
      toast.success('Peer key rotated');
    } catch (error) {
      toast.error((error as Error).message || 'Failed to rotate key');
    }
  };

  const handleProviderTest = async (provider: 'google' | 'microsoft') => {
    try {
      setTestingProvider(provider);
      const response = await fetch('/api/bookings/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providers: [provider] }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || `Failed to test ${provider} provider`);
      }
      toast.success(
        `${provider === 'google' ? 'Google Calendar' : 'Microsoft Teams'} sync test succeeded`
      );
    } catch (error) {
      toast.error((error as Error).message || 'Provider test failed');
    } finally {
      setTestingProvider(null);
    }
  };

  const handleConnectProvider = (provider: 'google' | 'microsoft') => {
    if (!canEdit) return;
    window.location.href =
      provider === 'google'
        ? '/api/integrations/google/connect'
        : '/api/integrations/microsoft/connect';
  };

  const handleDisconnectProvider = async (provider: 'google' | 'microsoft') => {
    if (!canEdit) return;
    try {
      const response = await fetch(
        provider === 'google'
          ? '/api/integrations/google/disconnect'
          : '/api/integrations/microsoft/disconnect',
        { method: 'POST' }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to disconnect provider');
      }
      toast.success(
        `${provider === 'google' ? 'Google Calendar' : 'Microsoft Teams'} disconnected`
      );
      const [googleRes, microsoftRes] = await Promise.all([
        fetch('/api/integrations/google/status'),
        fetch('/api/integrations/microsoft/status'),
      ]);
      if (googleRes.ok && microsoftRes.ok) {
        const [google, microsoft] = await Promise.all([googleRes.json(), microsoftRes.json()]);
        setProviderStatus({
          google: {
            isConnected: !!google?.isConnected,
            accountEmail: google?.accountEmail || null,
            expiresAt: google?.expiresAt || null,
          },
          microsoft: {
            isConnected: !!microsoft?.isConnected,
            accountEmail: microsoft?.accountEmail || null,
            expiresAt: microsoft?.expiresAt || null,
          },
        });
      }
    } catch (error) {
      toast.error((error as Error).message || 'Failed to disconnect provider');
    }
  };

  if (isPending || roleLoading || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-3 text-muted-foreground">Loading settings...</p>
        </div>
      </div>
    );
  }

  if (!session?.user) return null;

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold">Settings</h1>
            <p className="text-muted-foreground mt-1">
              Configure branding, visual style, and localization for this self-hosted instance.
            </p>
          </div>
          <Button
            onClick={handleSave}
            disabled={!canEdit || isSaving || !hasUnsavedChanges}
            className="md:w-auto"
            style={{ backgroundColor: 'var(--app-accent-color)' }}
          >
            <Save className="h-4 w-4 mr-2" />
            {isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>

        {!canEdit && (
          <Card className="border-yellow-500/50 bg-yellow-50 dark:bg-yellow-950/20">
            <CardContent className="pt-6 flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-yellow-700 dark:text-yellow-300" />
              <p className="text-sm">
                You have read-only access. Only administrators can modify global settings.
              </p>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Branding</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="app-name">Application Name</Label>
              <Input
                id="app-name"
                value={form.appName}
                onChange={(event) => setField('appName', event.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="app-tagline">Tagline</Label>
              <Textarea
                id="app-tagline"
                value={form.appTagline}
                onChange={(event) => setField('appTagline', event.target.value)}
                disabled={!canEdit}
                rows={2}
              />
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="logo-url">Logo URL</Label>
                <Input
                  id="logo-url"
                  value={form.logoUrl}
                  onChange={(event) => setField('logoUrl', event.target.value)}
                  disabled={!canEdit}
                />
                {canEdit && (
                  <div>
                    <Label htmlFor="logo-upload" className="text-xs text-muted-foreground">
                      Upload logo
                    </Label>
                    <Input
                      id="logo-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(event) => handleUpload(event, 'logo', 'logoUrl')}
                    />
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="favicon-url">Favicon URL</Label>
                <Input
                  id="favicon-url"
                  value={form.faviconUrl}
                  onChange={(event) => setField('faviconUrl', event.target.value)}
                  disabled={!canEdit}
                />
                {canEdit && (
                  <div>
                    <Label htmlFor="favicon-upload" className="text-xs text-muted-foreground">
                      Upload favicon
                    </Label>
                    <Input
                      id="favicon-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(event) => handleUpload(event, 'favicon', 'faviconUrl')}
                    />
                  </div>
                )}
              </div>
            </div>
            {(form.logoUrl || form.faviconUrl) && (
              <div className="flex flex-wrap items-center gap-4 pt-2">
                {form.logoUrl && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Logo Preview</p>
                    <img src={form.logoUrl} alt="Logo preview" className="h-12 rounded-md border" />
                  </div>
                )}
                {form.faviconUrl && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Favicon Preview</p>
                    <img
                      src={form.faviconUrl}
                      alt="Favicon preview"
                      className="h-8 w-8 rounded border"
                    />
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="theme-mode">Theme Mode</Label>
                <select
                  id="theme-mode"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={form.themeMode}
                  onChange={(event) =>
                    setField('themeMode', event.target.value as EditableSettingsForm['themeMode'])
                  }
                  disabled={!canEdit}
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="accent-color">Accent Color</Label>
                <Input
                  id="accent-color"
                  type="color"
                  value={form.accentColor}
                  onChange={(event) => setField('accentColor', event.target.value)}
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="radius-mode">Corner Radius</Label>
                <select
                  id="radius-mode"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={form.radius}
                  onChange={(event) =>
                    setField('radius', event.target.value as EditableSettingsForm['radius'])
                  }
                  disabled={!canEdit}
                >
                  <option value="sm">Small</option>
                  <option value="md">Medium</option>
                  <option value="lg">Large</option>
                </select>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="density-mode">Interface Density</Label>
                <select
                  id="density-mode"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={form.density}
                  onChange={(event) =>
                    setField('density', event.target.value as EditableSettingsForm['density'])
                  }
                  disabled={!canEdit}
                >
                  <option value="compact">Compact</option>
                  <option value="comfortable">Comfortable</option>
                  <option value="spacious">Spacious</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="background-mode">Background Mode</Label>
                <select
                  id="background-mode"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={form.backgroundMode}
                  onChange={(event) =>
                    setField(
                      'backgroundMode',
                      event.target.value as EditableSettingsForm['backgroundMode']
                    )
                  }
                  disabled={!canEdit}
                >
                  <option value="gradient">Gradient</option>
                  <option value="image">Image</option>
                  <option value="solid">Solid</option>
                </select>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="bg-gradient-from">Gradient From</Label>
                <Input
                  id="bg-gradient-from"
                  type="color"
                  value={form.backgroundGradientFrom}
                  onChange={(event) => setField('backgroundGradientFrom', event.target.value)}
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="bg-gradient-to">Gradient To</Label>
                <Input
                  id="bg-gradient-to"
                  type="color"
                  value={form.backgroundGradientTo}
                  onChange={(event) => setField('backgroundGradientTo', event.target.value)}
                  disabled={!canEdit}
                />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="bg-image-url">Background Image URL</Label>
              <Input
                id="bg-image-url"
                value={form.backgroundImageUrl}
                onChange={(event) => setField('backgroundImageUrl', event.target.value)}
                disabled={!canEdit}
              />
              {canEdit && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="bg-upload" className="text-xs text-muted-foreground">
                    Upload background
                  </Label>
                  <Upload className="h-3 w-3 text-muted-foreground" />
                </div>
              )}
              {canEdit && (
                <Input
                  id="bg-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(event) => handleUpload(event, 'background', 'backgroundImageUrl')}
                />
              )}
            </div>

            <div className="grid gap-2">
              <Label htmlFor="overlay-opacity">
                Overlay Opacity ({form.backgroundOverlayOpacity}%)
              </Label>
              <Input
                id="overlay-opacity"
                type="range"
                min={0}
                max={100}
                step={1}
                value={form.backgroundOverlayOpacity}
                onChange={(event) =>
                  setField('backgroundOverlayOpacity', Number(event.target.value))
                }
                disabled={!canEdit}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Localization</CardTitle>
          </CardHeader>
          <CardContent className="grid md:grid-cols-4 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="locale">Locale</Label>
              <Input
                id="locale"
                value={form.locale}
                onChange={(event) => setField('locale', event.target.value)}
                disabled={!canEdit}
                placeholder="en-US"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="timezone">Timezone</Label>
              <Input
                id="timezone"
                value={form.timezone}
                onChange={(event) => setField('timezone', event.target.value)}
                disabled={!canEdit}
                placeholder="UTC"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="date-format">Date Format</Label>
              <Input
                id="date-format"
                value={form.dateFormat}
                onChange={(event) => setField('dateFormat', event.target.value)}
                disabled={!canEdit}
                placeholder="yyyy-MM-dd"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="finance-currency">Finance Currency</Label>
              <Input
                id="finance-currency"
                value={form.financeCurrencyCode}
                onChange={(event) =>
                  setField('financeCurrencyCode', event.target.value.toUpperCase())
                }
                disabled={!canEdit}
                placeholder="PGK"
                maxLength={3}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Integrations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Enable Google Calendar</p>
                  <p className="text-xs text-muted-foreground">
                    Allow booking links and sync with Google events.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enableGoogleCalendar}
                  onChange={(event) => setField('enableGoogleCalendar', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Enable Microsoft Teams</p>
                  <p className="text-xs text-muted-foreground">
                    Allow Teams meeting links and sync from Microsoft Graph.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enableMicrosoftTeams}
                  onChange={(event) => setField('enableMicrosoftTeams', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="sync-interval">Sync Interval (seconds)</Label>
              <Input
                id="sync-interval"
                type="number"
                min={10}
                max={3600}
                value={form.bookingSyncIntervalSeconds}
                onChange={(event) =>
                  setField('bookingSyncIntervalSeconds', Number(event.target.value) || 60)
                }
                disabled={!canEdit}
              />
              <p className="text-xs text-muted-foreground">
                Periodic two-way provider sync interval used by Booking Operations.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={testingProvider !== null || !canEdit}
                onClick={() => handleProviderTest('google')}
              >
                {testingProvider === 'google' ? 'Testing...' : 'Test Google'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={testingProvider !== null || !canEdit}
                onClick={() => handleProviderTest('microsoft')}
              >
                {testingProvider === 'microsoft' ? 'Testing...' : 'Test Microsoft'}
              </Button>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-md border p-3 space-y-3">
                <div>
                  <p className="text-sm font-medium">Google Calendar OAuth</p>
                  <p className="text-xs text-muted-foreground">
                    {providerStatus.google.isConnected
                      ? `Connected as ${providerStatus.google.accountEmail || 'Unknown account'}`
                      : 'Not connected'}
                  </p>
                  {providerStatus.google.expiresAt ? (
                    <p className="text-xs text-muted-foreground">
                      Token expires: {new Date(providerStatus.google.expiresAt).toLocaleString()}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canEdit}
                    onClick={() => handleConnectProvider('google')}
                  >
                    {providerStatus.google.isConnected ? 'Reconnect' : 'Connect'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canEdit || !providerStatus.google.isConnected}
                    onClick={() => handleDisconnectProvider('google')}
                  >
                    Disconnect
                  </Button>
                </div>
              </div>

              <div className="rounded-md border p-3 space-y-3">
                <div>
                  <p className="text-sm font-medium">Microsoft Teams OAuth</p>
                  <p className="text-xs text-muted-foreground">
                    {providerStatus.microsoft.isConnected
                      ? `Connected as ${providerStatus.microsoft.accountEmail || 'Unknown account'}`
                      : 'Not connected'}
                  </p>
                  {providerStatus.microsoft.expiresAt ? (
                    <p className="text-xs text-muted-foreground">
                      Token expires: {new Date(providerStatus.microsoft.expiresAt).toLocaleString()}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canEdit}
                    onClick={() => handleConnectProvider('microsoft')}
                  >
                    {providerStatus.microsoft.isConnected ? 'Reconnect' : 'Connect'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canEdit || !providerStatus.microsoft.isConnected}
                    onClick={() => handleDisconnectProvider('microsoft')}
                  >
                    Disconnect
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Headless CMS (Public Content)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Enable CMS Overrides</p>
                  <p className="text-xs text-muted-foreground">
                    Use CMS content for Home/Login public copy.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.cmsEnabled}
                  onChange={(event) => setField('cmsEnabled', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Enable Webhook Trigger</p>
                  <p className="text-xs text-muted-foreground">
                    Allow signed CMS webhooks to refresh scoped cache.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.cmsWebhookEnabled}
                  onChange={(event) => setField('cmsWebhookEnabled', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="cms-provider">CMS Provider</Label>
                <select
                  id="cms-provider"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={form.cmsProvider}
                  onChange={(event) =>
                    setField(
                      'cmsProvider',
                      (event.target.value || 'generic') as EditableSettingsForm['cmsProvider']
                    )
                  }
                  disabled={!canEdit}
                >
                  <option value="generic">Generic REST</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cms-cache-ttl">Cache TTL (seconds)</Label>
                <Input
                  id="cms-cache-ttl"
                  type="number"
                  min={10}
                  max={86400}
                  value={form.cmsCacheTtlSeconds}
                  onChange={(event) =>
                    setField('cmsCacheTtlSeconds', Number(event.target.value) || 300)
                  }
                  disabled={!canEdit}
                />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="cms-base-url">CMS Base URL</Label>
              <Input
                id="cms-base-url"
                value={form.cmsBaseUrl}
                onChange={(event) => setField('cmsBaseUrl', event.target.value)}
                disabled={!canEdit}
                placeholder="https://cms.example.com"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="cms-endpoint">CMS Content Endpoint</Label>
              <Input
                id="cms-endpoint"
                value={form.cmsContentEndpoint}
                onChange={(event) => setField('cmsContentEndpoint', event.target.value)}
                disabled={!canEdit}
                placeholder="/content"
              />
              <p className="text-xs text-muted-foreground">
                Scope query parameter is appended automatically (`scope=home|login`).
              </p>
            </div>

            <div className="rounded-md border p-3 space-y-3">
              <p className="text-sm font-medium">CMS Secrets (Write-only)</p>
              <p className="text-xs text-muted-foreground">
                Stored encrypted. Leave blank to keep existing secrets.
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                <Input
                  value={cmsApiTokenInput}
                  onChange={(event) => setCmsApiTokenInput(event.target.value)}
                  disabled={!canEdit}
                  placeholder="CMS API token"
                />
                <Input
                  value={cmsWebhookSecretInput}
                  onChange={(event) => setCmsWebhookSecretInput(event.target.value)}
                  disabled={!canEdit}
                  placeholder="Webhook signing secret"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveCmsCredentials}
                disabled={!canEdit || savingCmsCredentials}
              >
                {savingCmsCredentials ? 'Saving...' : 'Save CMS Credentials'}
              </Button>
            </div>

            <div className="rounded-md border p-3 space-y-2 text-sm">
              <p className="font-medium">CMS Sync Health</p>
              <p className="text-muted-foreground">
                Status: <span className="font-medium">{settings.cmsSyncStatus || 'idle'}</span>
              </p>
              <p className="text-muted-foreground">
                Last synced:{' '}
                <span className="font-medium">
                  {settings.cmsLastSyncedAt
                    ? new Date(settings.cmsLastSyncedAt).toLocaleString()
                    : 'N/A'}
                </span>
              </p>
              {settings.cmsSyncError ? (
                <p className="text-red-600 dark:text-red-400">Last error: {settings.cmsSyncError}</p>
              ) : null}
              <Button
                type="button"
                variant="outline"
                onClick={handleCmsSync}
                disabled={!canEdit || runningCmsSync}
              >
                {runningCmsSync ? (
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4 mr-2" />
                )}
                {runningCmsSync ? 'Syncing...' : 'Run CMS Sync'}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Project Storage (Hybrid NAS)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="nas-root-path">NAS Root Path</Label>
              <Input
                id="nas-root-path"
                value={form.nasRootPath}
                onChange={(event) => setField('nasRootPath', event.target.value)}
                disabled={!canEdit}
                placeholder="/mnt/hybrid-nas/projects"
              />
              <p className="text-xs text-muted-foreground">
                Mounted filesystem root used for deterministic project folders.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Enable Project Storage</p>
                  <p className="text-xs text-muted-foreground">
                    Provision project workflow and NAS folders from bookings.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enableProjectStorage}
                  onChange={(event) => setField('enableProjectStorage', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>

              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Allow Small File Uploads</p>
                  <p className="text-xs text-muted-foreground">
                    Permit direct upload for docs/previews into project NAS paths.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.allowSmallFileUploads}
                  onChange={(event) => setField('allowSmallFileUploads', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="small-upload-max-mb">Small Upload Max Size (MB)</Label>
              <Input
                id="small-upload-max-mb"
                type="number"
                min={1}
                max={1024}
                value={form.smallUploadMaxMb}
                onChange={(event) =>
                  setField('smallUploadMaxMb', Number(event.target.value) || 1)
                }
                disabled={!canEdit}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Deployment & Hybrid Sync</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="deployment-mode">Deployment Mode</Label>
                <select
                  id="deployment-mode"
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                  value={form.deploymentMode}
                  onChange={(event) =>
                    setField(
                      'deploymentMode',
                      event.target.value as EditableSettingsForm['deploymentMode']
                    )
                  }
                  disabled={!canEdit}
                >
                  <option value="standalone">Standalone</option>
                  <option value="cloud_hub">Cloud Hub</option>
                  <option value="onprem_edge">On-Prem Edge</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="instance-id">Instance ID</Label>
                <Input
                  id="instance-id"
                  value={form.instanceId}
                  onChange={(event) => setField('instanceId', event.target.value)}
                  disabled={!canEdit}
                  placeholder="edge-001"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="instance-name">Instance Name</Label>
                <Input
                  id="instance-name"
                  value={form.instanceName}
                  onChange={(event) => setField('instanceName', event.target.value)}
                  disabled={!canEdit}
                  placeholder="Lagos On-Prem"
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Enable Hybrid Sync</p>
                  <p className="text-xs text-muted-foreground">
                    Enable bi-directional cloud/on-prem synchronization worker.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.hybridSyncEnabled}
                  onChange={(event) => setField('hybridSyncEnabled', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Include Settings in Sync</p>
                  <p className="text-xs text-muted-foreground">
                    Replicate non-sensitive global settings between deployments.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.hybridSyncIncludeSettings}
                  onChange={(event) =>
                    setField('hybridSyncIncludeSettings', event.target.checked)
                  }
                  disabled={!canEdit}
                />
              </label>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Push Enabled</p>
                  <p className="text-xs text-muted-foreground">
                    Allow this instance to push local changes to cloud hub.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.hybridSyncPushEnabled}
                  onChange={(event) => setField('hybridSyncPushEnabled', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Pull Enabled</p>
                  <p className="text-xs text-muted-foreground">
                    Allow this instance to pull remote changes from cloud hub.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.hybridSyncPullEnabled}
                  onChange={(event) => setField('hybridSyncPullEnabled', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="hybrid-hub-url">Cloud Hub URL (edge mode)</Label>
              <Input
                id="hybrid-hub-url"
                value={form.hybridSyncHubUrl}
                onChange={(event) => setField('hybridSyncHubUrl', event.target.value)}
                disabled={!canEdit}
                placeholder="https://cloud.example.com"
              />
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="hybrid-interval">Interval (s)</Label>
                <Input
                  id="hybrid-interval"
                  type="number"
                  min={10}
                  max={3600}
                  value={form.hybridSyncIntervalSeconds}
                  onChange={(event) =>
                    setField('hybridSyncIntervalSeconds', Number(event.target.value) || 10)
                  }
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="hybrid-batch-size">Batch Size</Label>
                <Input
                  id="hybrid-batch-size"
                  type="number"
                  min={10}
                  max={2000}
                  value={form.hybridSyncBatchSize}
                  onChange={(event) =>
                    setField('hybridSyncBatchSize', Number(event.target.value) || 10)
                  }
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="hybrid-timeout">Timeout (s)</Label>
                <Input
                  id="hybrid-timeout"
                  type="number"
                  min={5}
                  max={300}
                  value={form.hybridSyncTimeoutSeconds}
                  onChange={(event) =>
                    setField('hybridSyncTimeoutSeconds', Number(event.target.value) || 5)
                  }
                  disabled={!canEdit}
                />
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="hybrid-retries">Max Retries</Label>
                <Input
                  id="hybrid-retries"
                  type="number"
                  min={0}
                  max={20}
                  value={form.hybridSyncMaxRetries}
                  onChange={(event) =>
                    setField('hybridSyncMaxRetries', Number(event.target.value) || 0)
                  }
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="hybrid-backoff">Backoff (s)</Label>
                <Input
                  id="hybrid-backoff"
                  type="number"
                  min={1}
                  max={600}
                  value={form.hybridSyncBackoffSeconds}
                  onChange={(event) =>
                    setField('hybridSyncBackoffSeconds', Number(event.target.value) || 1)
                  }
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="hybrid-small-max">Small Sync File Max (MB)</Label>
                <Input
                  id="hybrid-small-max"
                  type="number"
                  min={1}
                  max={500}
                  value={form.hybridSyncSmallUploadMaxMb}
                  onChange={(event) =>
                    setField('hybridSyncSmallUploadMaxMb', Number(event.target.value) || 1)
                  }
                  disabled={!canEdit}
                />
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Include Small Uploaded Files</p>
                  <p className="text-xs text-muted-foreground">
                    Attach docs/previews to hybrid sync payloads.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.hybridSyncIncludeSmallUploads}
                  onChange={(event) =>
                    setField('hybridSyncIncludeSmallUploads', event.target.checked)
                  }
                  disabled={!canEdit}
                />
              </label>
              <div className="rounded-md border p-3 space-y-2">
                <p className="text-sm font-medium">Manual Sync Run</p>
                <p className="text-xs text-muted-foreground">
                  Trigger a full hybrid push/pull cycle immediately.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleHybridSyncRun}
                  disabled={!canEdit || runningHybridSync}
                >
                  {runningHybridSync ? 'Running...' : 'Run Hybrid Sync'}
                </Button>
              </div>
            </div>

            <div className="rounded-md border p-3 space-y-3">
              <p className="text-sm font-medium">Edge Credential Setup</p>
              <p className="text-xs text-muted-foreground">
                Stores encrypted edge credentials used for HMAC-authenticated sync calls.
              </p>
              <div className="grid md:grid-cols-2 gap-3">
                <Input
                  value={hybridPeerNodeIdInput}
                  onChange={(event) => setHybridPeerNodeIdInput(event.target.value)}
                  disabled={!canEdit}
                  placeholder="Cloud peer node id"
                />
                <Input
                  value={hybridApiKeyInput}
                  onChange={(event) => setHybridApiKeyInput(event.target.value)}
                  disabled={!canEdit}
                  placeholder="Cloud-issued API key"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveHybridCredentials}
                disabled={!canEdit || savingHybridCredentials}
              >
                {savingHybridCredentials ? 'Saving...' : 'Save Hybrid Credentials'}
              </Button>
            </div>

            <div className="rounded-md border p-3 space-y-3">
              <p className="text-sm font-medium">Cloud Hub Peer Registry</p>
              <p className="text-xs text-muted-foreground">
                Create and manage trusted edge peers for cloud sync endpoints.
              </p>

              <div className="grid md:grid-cols-3 gap-3">
                <Input
                  value={newPeerNodeId}
                  onChange={(event) => setNewPeerNodeId(event.target.value)}
                  disabled={!canEdit}
                  placeholder="new-edge-node-id"
                />
                <Input
                  value={newPeerDisplayName}
                  onChange={(event) => setNewPeerDisplayName(event.target.value)}
                  disabled={!canEdit}
                  placeholder="Display name (optional)"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCreateHybridPeer}
                  disabled={!canEdit}
                >
                  Add Peer
                </Button>
              </div>

              {issuedPeerKey ? (
                <div className="rounded border bg-muted/40 p-2 text-xs">
                  <p className="font-medium mb-1">Latest Issued Peer Key</p>
                  <p className="break-all font-mono">{issuedPeerKey}</p>
                </div>
              ) : null}

              <div className="space-y-2">
                {hybridPeersLoading ? (
                  <p className="text-xs text-muted-foreground">Loading peers...</p>
                ) : hybridPeers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No peers configured.</p>
                ) : (
                  hybridPeers.map((peer) => (
                    <div
                      key={peer.id}
                      className="rounded border p-2 flex flex-col md:flex-row md:items-center md:justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {peer.displayName} <span className="text-muted-foreground">({peer.nodeId})</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Status: {peer.enabled ? 'enabled' : 'disabled'} | Last seen:{' '}
                          {peer.lastSeenAt ? new Date(peer.lastSeenAt).toLocaleString() : 'never'}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleToggleHybridPeer(peer.id, !peer.enabled)}
                          disabled={!canEdit}
                        >
                          {peer.enabled ? 'Disable' : 'Enable'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleRotateHybridPeerKey(peer.id)}
                          disabled={!canEdit}
                        >
                          Rotate Key
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Security & Access</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Maintenance Mode</p>
                  <p className="text-xs text-muted-foreground">
                    Show maintenance banner globally and signal temporary degraded operation.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.maintenanceMode}
                  onChange={(event) => setField('maintenanceMode', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
              <label className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Read-Only Mode</p>
                  <p className="text-xs text-muted-foreground">
                    Block non-admin write operations across the API.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.readOnlyMode}
                  onChange={(event) => setField('readOnlyMode', event.target.checked)}
                  disabled={!canEdit}
                />
              </label>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="maintenance-banner">Maintenance Banner</Label>
              <Textarea
                id="maintenance-banner"
                rows={2}
                value={form.maintenanceBanner}
                onChange={(event) => setField('maintenanceBanner', event.target.value)}
                disabled={!canEdit}
                placeholder="Scheduled maintenance in progress..."
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Data Retention & System Health</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-3 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="activity-retention">Activity Retention (days)</Label>
                <Input
                  id="activity-retention"
                  type="number"
                  min={7}
                  max={3650}
                  value={form.activityRetentionDays}
                  onChange={(event) =>
                    setField('activityRetentionDays', Number(event.target.value) || 7)
                  }
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="conflict-retention">Conflict Retention (days)</Label>
                <Input
                  id="conflict-retention"
                  type="number"
                  min={7}
                  max={3650}
                  value={form.conflictRetentionDays}
                  onChange={(event) =>
                    setField('conflictRetentionDays', Number(event.target.value) || 7)
                  }
                  disabled={!canEdit}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="tombstone-retention">Tombstone Retention (days)</Label>
                <Input
                  id="tombstone-retention"
                  type="number"
                  min={1}
                  max={3650}
                  value={form.tombstoneRetentionDays}
                  onChange={(event) =>
                    setField('tombstoneRetentionDays', Number(event.target.value) || 1)
                  }
                  disabled={!canEdit}
                />
              </div>
            </div>

            <div className="rounded-md border p-3 space-y-1 text-sm">
              <p className="font-medium">Hybrid Sync Health</p>
              <p className="text-muted-foreground">
                Pending file queue: <span className="font-medium">{hybridStatus.pendingFileQueue}</span>
              </p>
              <p className="text-muted-foreground">
                Conflict count: <span className="font-medium">{hybridStatus.conflictCount}</span>
              </p>
              <p className="text-muted-foreground">
                Last success:{' '}
                <span className="font-medium">
                  {hybridStatus.lastSuccessAt
                    ? new Date(hybridStatus.lastSuccessAt).toLocaleString()
                    : 'N/A'}
                </span>
              </p>
              <p className="text-muted-foreground">
                Last failure:{' '}
                <span className="font-medium">
                  {hybridStatus.lastFailureAt
                    ? new Date(hybridStatus.lastFailureAt).toLocaleString()
                    : 'N/A'}
                </span>
              </p>
              <p className="text-muted-foreground">
                Last state update:{' '}
                <span className="font-medium">
                  {hybridStatus.stateUpdatedAt
                    ? new Date(hybridStatus.stateUpdatedAt).toLocaleString()
                    : 'N/A'}
                </span>
              </p>
              {hybridStatus.lastError ? (
                <p className="text-red-600 dark:text-red-400">Last error: {hybridStatus.lastError}</p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
