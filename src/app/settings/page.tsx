"use client";

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Save, ShieldCheck, Upload } from 'lucide-react';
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
  enableGoogleCalendar: boolean;
  enableMicrosoftTeams: boolean;
  bookingSyncIntervalSeconds: number;
};

export default function SettingsPage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const { settings, isLoading, isSaving, saveSettings, uploadAsset } = useAppSettings();

  const [role, setRole] = useState<'admin' | 'user' | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);
  const [testingProvider, setTestingProvider] = useState<'google' | 'microsoft' | null>(null);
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
    enableGoogleCalendar: settings.enableGoogleCalendar,
    enableMicrosoftTeams: settings.enableMicrosoftTeams,
    bookingSyncIntervalSeconds: settings.bookingSyncIntervalSeconds,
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
      enableGoogleCalendar: settings.enableGoogleCalendar,
      enableMicrosoftTeams: settings.enableMicrosoftTeams,
      bookingSyncIntervalSeconds: settings.bookingSyncIntervalSeconds,
    });
  }, [settings]);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login?next=%2Fsettings');
    }
  }, [isPending, session, router]);

  useEffect(() => {
    const fetchRole = async () => {
      if (!session?.user) {
        setRoleLoading(false);
        return;
      }

      try {
        const token = localStorage.getItem('bearer_token');
        const response = await fetch('/api/auth/me', {
          headers: {
            Authorization: `Bearer ${token || ''}`,
          },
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
      form.enableGoogleCalendar !== settings.enableGoogleCalendar ||
      form.enableMicrosoftTeams !== settings.enableMicrosoftTeams ||
      form.bookingSyncIntervalSeconds !== settings.bookingSyncIntervalSeconds,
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
      enableGoogleCalendar: form.enableGoogleCalendar,
      enableMicrosoftTeams: form.enableMicrosoftTeams,
      bookingSyncIntervalSeconds: form.bookingSyncIntervalSeconds,
    });

    if (!result.ok) {
      toast.error(result.error || 'Failed to save settings');
      return;
    }
    toast.success('Settings updated');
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
          <CardContent className="grid md:grid-cols-3 gap-4">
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
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
