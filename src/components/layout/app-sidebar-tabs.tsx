"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpenCheck,
  Boxes,
  Box,
  FolderKanban,
  Gauge,
  Home,
  PackageSearch,
  Settings,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';

type SidebarItem = {
  label: string;
  href: string;
  protected: boolean;
  icon: React.ComponentType<{ className?: string }>;
};

const items: SidebarItem[] = [
  { label: 'Home', href: '/', protected: false, icon: Home },
  { label: 'Dashboard', href: '/dashboard', protected: true, icon: Gauge },
  { label: 'Fixed Assets', href: '/fixed-assets', protected: true, icon: Box },
  { label: 'Consumables', href: '/consumables', protected: true, icon: PackageSearch },
  { label: 'Packages', href: '/packages', protected: true, icon: Boxes },
  { label: 'Projects', href: '/projects', protected: true, icon: FolderKanban },
  { label: 'Bookings', href: '/bookings', protected: true, icon: BookOpenCheck },
  { label: 'Finance', href: '/finance', protected: true, icon: Wallet },
  { label: 'Customers', href: '/customers', protected: true, icon: Users },
  { label: 'Users', href: '/users', protected: true, icon: UserPlus },
  { label: 'Settings', href: '/settings', protected: true, icon: Settings },
];

export function AppSidebarTabs({
  className,
  onNavigate,
}: {
  className?: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { settings } = useAppSettings();

  return (
    <div
      className={cn(
        'glass-navigation flex h-full w-full flex-col overflow-y-auto rounded-3xl p-3',
        className
      )}
    >
      <div className="mb-4 border-b border-border px-2 py-4">
        <div className="flex items-center gap-3">
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={`${settings.appName} logo`}
              className="h-9 w-9 rounded-xl object-cover border border-border"
            />
          ) : (
            <div
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-foreground"
            >
              {settings.appName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{settings.appName}</p>
            <p className="text-xs text-muted-foreground truncate">{settings.appTagline}</p>
          </div>
        </div>
      </div>

      <nav aria-label="Workspace navigation" className="space-y-1">
        {items.map((item) => {
          const isActive =
            item.href === '/'
              ? pathname === '/'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const href =
            item.protected && !session?.user
              ? `/login?next=${encodeURIComponent(item.href)}`
              : item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                'workspace-nav-link flex min-h-11 w-full items-center gap-3 rounded-full px-4 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-secondary font-semibold text-secondary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
