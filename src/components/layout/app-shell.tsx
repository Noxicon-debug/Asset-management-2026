"use client";

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { AppSidebarTabs } from '@/components/layout/app-sidebar-tabs';
import { Button } from '@/components/ui/button';
import { useAppSettings } from '@/components/providers/app-settings-provider';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { settings } = useAppSettings();

  if (pathname === '/login') {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-background">
      {(settings.maintenanceMode || settings.readOnlyMode) && (
        <div className="border-b border-amber-500/40 bg-amber-100/80 px-3 py-2 text-xs text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
          {settings.maintenanceBanner?.trim()
            ? settings.maintenanceBanner
            : settings.maintenanceMode
              ? 'Maintenance mode enabled. Some functions may be temporarily restricted.'
              : 'Read-only mode enabled. Non-admin write actions are blocked.'}
        </div>
      )}
      <div className="md:hidden border-b border-border px-3 py-2 flex items-center justify-between bg-card/60 backdrop-blur-sm sticky top-0 z-40">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon">
              <Menu className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="p-0 w-80">
            <SheetHeader className="sr-only">
              <SheetTitle>Navigation</SheetTitle>
            </SheetHeader>
            <AppSidebarTabs onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>

      <div className="flex min-h-screen">
        <aside className="hidden md:block w-72 shrink-0">
          <div className="sticky top-0 h-screen">
            <AppSidebarTabs />
          </div>
        </aside>
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}
