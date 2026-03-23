"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpenCheck,
  Boxes,
  Box,
  CreditCard,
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
  { label: 'Payments', href: '/payments', protected: true, icon: CreditCard },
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
        'h-full w-full border-r border-border bg-card/70 backdrop-blur-sm p-4 flex flex-col',
        className
      )}
    >
      <div className="mb-6 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={`${settings.appName} logo`}
              className="h-9 w-9 rounded-md object-cover border border-border"
            />
          ) : (
            <div
              className="h-9 w-9 rounded-md border border-border flex items-center justify-center text-white text-sm font-bold"
              style={{ background: 'var(--app-accent-color)' }}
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

      <nav className="space-y-1">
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
              className={cn(
                'w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors border',
                isActive
                  ? 'border-transparent text-white'
                  : 'border-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
              style={isActive ? { backgroundColor: 'var(--app-accent-color)' } : undefined}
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
