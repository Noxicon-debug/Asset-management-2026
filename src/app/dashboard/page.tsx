"use client";

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession, authClient } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Package, CalendarDays, DollarSign, Users, LogOut, TrendingUp, AlertCircle, UsersRound, Plus, UserPlus, X, TrendingDown, Clock, CheckCircle2, Shield, Crown, PackageSearch, Boxes, FolderKanban, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Stats {
  totalItems: number;
  availableItems: number;
  totalBookings: number;
  activeBookings: number;
  totalRevenue: number;
  pendingPayments: number;
  totalExpenses: number;
  netProfit: number;
  totalCustomers: number;
  stockOut: number;
  upcomingBookings: number;
}

interface Team {
  id: number;
  name: string;
  description: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  creator?: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
}

interface TeamMember {
  id: number;
  teamId: number;
  userId: string;
  role: string;
  joinedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
}

interface UpcomingBooking {
  booking: {
    id: number;
    startDate: string;
    endDate: string;
    status: string;
  };
  customer: {
    name: string;
    email: string;
  } | null;
  item:
    | {
        name: string;
        category: string | null;
      }
    | null;
  target?:
    | {
        type: 'asset';
        item: {
          name: string;
          category: string | null;
        } | null;
      }
    | {
        type: 'package';
        package: {
          name: string;
          description: string | null;
        } | null;
      };
  package?: {
    name: string;
    description: string | null;
  } | null;
}

interface UserProfile {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string;
  createdAt: string;
  updatedAt: string;
}

interface UserWithRole {
  id: string;
  name: string;
  email: string;
  role: string;
}

const getBearerAuthHeader = (): Record<string, string> => {
  if (typeof window === 'undefined') return {};
  const raw = window.localStorage.getItem('bearer_token');
  const token = typeof raw === 'string' ? raw.trim() : '';
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export default function DashboardPage() {
  const { data: session, isPending, refetch } = useSession();
  const { settings } = useAppSettings();
  const router = useRouter();
  const [stats, setStats] = useState<Stats>({
    totalItems: 0,
    availableItems: 0,
    totalBookings: 0,
    activeBookings: 0,
    totalRevenue: 0,
    pendingPayments: 0,
    totalExpenses: 0,
    netProfit: 0,
    totalCustomers: 0,
    stockOut: 0,
    upcomingBookings: 0,
  });
  const [loading, setLoading] = useState(true);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingBooking[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [newTeamData, setNewTeamData] = useState({ name: '', description: '' });
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [allUsers, setAllUsers] = useState<Array<{ id: string; name: string; email: string }>>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [allUsersWithRoles, setAllUsersWithRoles] = useState<UserWithRole[]>([]);
  const [userManagementOpen, setUserManagementOpen] = useState(false);
  const [updatingRole, setUpdatingRole] = useState<string | null>(null);

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login');
    }
  }, [session, isPending, router]);

  useEffect(() => {
    if (session?.user) {
      fetchTeams();
      fetchUserProfile();
      fetchAllUsers();
    }
  }, [session]);

  const fetchStats = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) {
        setLoading(true);
      }
      const [itemsRes, bookingsRes, paymentsRes, customersRes, financeSummaryRes] = await Promise.all([
        fetch('/api/inventory', { cache: 'no-store' }),
        fetch('/api/bookings', { cache: 'no-store' }),
        fetch('/api/payments', { cache: 'no-store' }),
        fetch('/api/customers', { cache: 'no-store' }),
        fetch('/api/finance/summary', { cache: 'no-store' }),
      ]);

      if (!itemsRes.ok || !bookingsRes.ok || !paymentsRes.ok || !customersRes.ok) {
        throw new Error('Failed to fetch dashboard stats');
      }

      const [items, bookings, payments, customers] = await Promise.all([
        itemsRes.json(),
        bookingsRes.json(),
        paymentsRes.json(),
        customersRes.json(),
      ]);

      const totalItemsCount = items.reduce((sum: number, item: any) => sum + item.quantity, 0);
      const availableItems = items.reduce((sum: number, item: any) => sum + item.available, 0);
      const stockOut = totalItemsCount - availableItems;
      
      const activeBookings = bookings.filter((b: any) => 
        b.booking.status === 'confirmed' || b.booking.status === 'in_progress'
      ).length;

      // Get upcoming bookings (next 7 days)
      const now = new Date();
      const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const upcoming = bookings
        .filter((b: any) => {
          const startDate = new Date(b.booking.startDate);
          return (
            (b.booking.status === 'confirmed' || b.booking.status === 'in_progress') &&
            startDate >= now &&
            startDate <= nextWeek
          );
        })
        .sort((a: any, b: any) => 
          new Date(a.booking.startDate).getTime() - new Date(b.booking.startDate).getTime()
        )
        .slice(0, 5);

      setUpcomingEvents(upcoming);

      const fallbackRevenue = payments
        .filter((p: any) => p.payment.status === 'paid')
        .reduce((sum: number, p: any) => sum + p.payment.amount, 0);

      const fallbackPendingPayments = payments
        .filter((p: any) => p.payment.status === 'pending')
        .reduce((sum: number, p: any) => sum + p.payment.amount, 0);

      let totalRevenue = fallbackRevenue;
      let pendingPayments = fallbackPendingPayments;
      let totalExpenses = 0;
      let netProfit = fallbackRevenue;

      if (financeSummaryRes.ok) {
        const financeSummary = await financeSummaryRes.json();
        totalRevenue = Number(financeSummary?.paidRevenueCents ?? fallbackRevenue);
        pendingPayments = Number(financeSummary?.pendingRevenueCents ?? fallbackPendingPayments);
        totalExpenses = Number(financeSummary?.totalExpenseCents ?? 0);
        netProfit = Number(financeSummary?.netProfitCents ?? totalRevenue - totalExpenses);
      }

      setStats({
        totalItems: totalItemsCount,
        availableItems,
        totalBookings: bookings.length,
        activeBookings,
        totalRevenue,
        pendingPayments,
        totalExpenses,
        netProfit,
        totalCustomers: customers.length,
        stockOut,
        upcomingBookings: upcoming.length,
      });
    } catch (error) {
      toast.error('Failed to load dashboard data');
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
      void fetchStats(false);
    };

    void fetchStats(true);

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
  }, [session, fetchStats]);

  const fetchTeams = async () => {
    try {
      setTeamsLoading(true);
      const response = await fetch('/api/teams', {
        headers: getBearerAuthHeader(),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch teams');
      }

      const data = await response.json();
      setTeams(data);
    } catch (error) {
      toast.error('Failed to load teams');
      console.error(error);
    } finally {
      setTeamsLoading(false);
    }
  };

  const fetchUserProfile = async () => {
    try {
      const response = await fetch('/api/auth/me');

      if (response.ok) {
        const data = await response.json();
        setUserProfile(data);
        
        // If admin, fetch all users for role management
        if (data.role === 'admin') {
          fetchAllUsersWithRoles();
        }
      }
    } catch (error) {
      console.error('Failed to fetch user profile:', error);
    }
  };

  const fetchAllUsersWithRoles = async () => {
    try {
      const response = await fetch('/api/auth/users');

      if (response.ok) {
        const data = await response.json();
        setAllUsersWithRoles(data);
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
    }
  };

  const fetchAllUsers = async () => {
    try {
      const response = await fetch('/api/auth/users');

      if (response.ok) {
        const data = await response.json();
        // For team member functionality, we just need id, name, email
        setAllUsers(data.map((u: UserWithRole) => ({ id: u.id, name: u.name, email: u.email })));
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
    }
  };

  const fetchTeamMembers = async (teamId: number) => {
    try {
      setMembersLoading(true);
      const response = await fetch(`/api/teams/${teamId}/members`, {
        headers: getBearerAuthHeader(),
      });

      if (!response.ok) {
        throw new Error('Failed to fetch team members');
      }

      const data = await response.json();
      setTeamMembers(data);
    } catch (error) {
      toast.error('Failed to load team members');
      console.error(error);
    } finally {
      setMembersLoading(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: string) => {
    try {
      setUpdatingRole(userId);
      const response = await fetch(`/api/auth/users/${userId}/role`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerAuthHeader(),
        },
        body: JSON.stringify({ role: newRole }),
      });

      if (!response.ok) {
        throw new Error('Failed to update role');
      }

      toast.success('User role updated successfully');
      fetchAllUsersWithRoles();
    } catch (error) {
      toast.error('Failed to update user role');
      console.error(error);
    } finally {
      setUpdatingRole(null);
    }
  };

  const handleCreateTeam = async () => {
    if (!newTeamData.name.trim()) {
      toast.error('Team name is required');
      return;
    }

    try {
      setCreatingTeam(true);
      const response = await fetch('/api/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerAuthHeader(),
        },
        body: JSON.stringify({
          name: newTeamData.name,
          description: newTeamData.description || null,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to create team');
      }

      const newTeam = await response.json();
      setTeams([...teams, newTeam]);
      setCreateTeamOpen(false);
      setNewTeamData({ name: '', description: '' });
      toast.success('Team created successfully');
    } catch (error) {
      toast.error('Failed to create team');
      console.error(error);
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleAddMember = async () => {
    if (!selectedTeam || !newMemberEmail.trim()) {
      toast.error('Please enter a valid email');
      return;
    }

    try {
      setAddingMember(true);
      
      // Find user by email
      const user = allUsers.find(u => u.email.toLowerCase() === newMemberEmail.toLowerCase());
      if (!user) {
        toast.error('User not found');
        return;
      }

      const response = await fetch(`/api/teams/${selectedTeam.id}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerAuthHeader(),
        },
        body: JSON.stringify({
          userId: user.id,
          role: 'member',
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        if (data.code === 'DUPLICATE_MEMBER') {
          toast.error('User is already a team member');
        } else {
          throw new Error('Failed to add member');
        }
        return;
      }

      const newMember = await response.json();
      setTeamMembers([...teamMembers, newMember]);
      setAddMemberOpen(false);
      setNewMemberEmail('');
      toast.success('Member added successfully');
    } catch (error) {
      toast.error('Failed to add member');
      console.error(error);
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!selectedTeam) return;

    try {
      const response = await fetch(`/api/teams/${selectedTeam.id}/members?userId=${userId}`, {
        method: 'DELETE',
        headers: getBearerAuthHeader(),
      });

      if (!response.ok) {
        throw new Error('Failed to remove member');
      }

      setTeamMembers(teamMembers.filter(m => m.userId !== userId));
      toast.success('Member removed successfully');
    } catch (error) {
      toast.error('Failed to remove member');
      console.error(error);
    }
  };

  const handleTeamClick = (team: Team) => {
    setSelectedTeam(team);
    fetchTeamMembers(team.id);
  };

  const handleSignOut = async () => {
    const { error } = await authClient.signOut();

    if (error?.code) {
      toast.error('Failed to sign out');
    } else {
      localStorage.removeItem("bearer_token");
      refetch();
      router.push("/");
    }
  };

  if (isPending || loading) {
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

  const isAdmin = userProfile?.role === 'admin';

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

      {/* Content */}
      <div className="relative z-10">
        {/* Header */}
        <div className="border-b border-white/10 bg-black/30 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold text-white flex items-center gap-3">
                  <span className="bg-gradient-to-r from-[var(--ms5-green)] to-white bg-clip-text text-transparent">
                    {settings.appName}
                  </span>
                  <span className="text-white/80">|</span>
                  <span className="text-xl text-white/90 flex items-center gap-2">
                    Welcome back, {session.user.name}!
                    {isAdmin && (
                      <Badge className="bg-gradient-to-r from-yellow-500 to-orange-500 text-white border-0 ml-2">
                        <Crown className="h-3 w-3 mr-1" />
                        Admin
                      </Badge>
                    )}
                  </span>
                </h1>
                <p className="text-sm text-white/70 mt-1 flex items-center gap-2">
                  {session.user.email}
                  {!isAdmin && (
                    <Badge variant="secondary" className="bg-white/10 text-white border-white/20">
                      <Shield className="h-3 w-3 mr-1" />
                      User
                    </Badge>
                  )}
                </p>
              </div>
              <Button onClick={handleSignOut} variant="outline" className="border-white/20 text-white hover:bg-white/10">
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out
              </Button>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto p-4 md:p-8">
          {/* Quick Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-white/80">
                  Total Items
                </CardTitle>
                <Package className="h-4 w-4 text-[var(--ms5-green)]" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">{stats.totalItems}</div>
                <p className="text-xs text-white/60 mt-1">
                  {stats.availableItems} available
                </p>
              </CardContent>
            </Card>

            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-white/80">
                  Active Bookings
                </CardTitle>
                <CalendarDays className="h-4 w-4 text-[var(--ms5-green)]" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">{stats.activeBookings}</div>
                <p className="text-xs text-white/60 mt-1">
                  {stats.totalBookings} total bookings
                </p>
              </CardContent>
            </Card>

            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-white/80">
                  Total Revenue
                </CardTitle>
                <TrendingUp className="h-4 w-4 text-[var(--ms5-green)]" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">
                  ${(stats.totalRevenue / 100).toFixed(2)}
                </div>
                <p className="text-xs text-white/60 mt-1">
                  ${(stats.pendingPayments / 100).toFixed(2)} pending
                </p>
                <p className="text-xs text-white/60 mt-1">
                  ${(stats.totalExpenses / 100).toFixed(2)} expenses • $
                  {(stats.netProfit / 100).toFixed(2)} net
                </p>
              </CardContent>
            </Card>

            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-white/80">
                  Total Customers
                </CardTitle>
                <Users className="h-4 w-4 text-[var(--ms5-green)]" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">{stats.totalCustomers}</div>
                <p className="text-xs text-white/60 mt-1">
                  Registered users
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Admin-only User Management Section */}
          {isAdmin && (
            <div className="mb-8">
              <Card className="bg-black/40 backdrop-blur-md border-yellow-500/30">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-white">
                      <Crown className="h-5 w-5 text-yellow-500" />
                      Administrator Panel
                    </CardTitle>
                    <div className="flex items-center gap-2">
                      <Link href="/users">
                        <Button
                          size="sm"
                          className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white border-0"
                        >
                          <UserPlus className="h-4 w-4 mr-2" />
                          Add User
                        </Button>
                      </Link>
                      <Button
                        onClick={() => setUserManagementOpen(true)}
                        size="sm"
                        className="bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-600 hover:to-orange-600 text-white border-0"
                      >
                        <Users className="h-4 w-4 mr-2" />
                        Manage Users
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="flex items-center gap-3 p-4 rounded-lg bg-white/5 border border-white/10">
                      <div className="h-10 w-10 rounded-full bg-yellow-500/20 flex items-center justify-center">
                        <Users className="h-5 w-5 text-yellow-500" />
                      </div>
                      <div>
                        <p className="text-sm text-white/70">Total Users</p>
                        <p className="text-2xl font-bold text-white">{allUsersWithRoles.length}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-4 rounded-lg bg-white/5 border border-white/10">
                      <div className="h-10 w-10 rounded-full bg-orange-500/20 flex items-center justify-center">
                        <Crown className="h-5 w-5 text-orange-500" />
                      </div>
                      <div>
                        <p className="text-sm text-white/70">Administrators</p>
                        <p className="text-2xl font-bold text-white">
                          {allUsersWithRoles.filter(u => u.role === 'admin').length}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-4 rounded-lg bg-white/5 border border-white/10">
                      <div className="h-10 w-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                        <Shield className="h-5 w-5 text-blue-500" />
                      </div>
                      <div>
                        <p className="text-sm text-white/70">Regular Users</p>
                        <p className="text-2xl font-bold text-white">
                          {allUsersWithRoles.filter(u => u.role === 'user').length}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Inventory Stats & Upcoming Events Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            {/* Inventory Stock Stats */}
            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Package className="h-5 w-5 text-[var(--ms5-green)]" />
                  Asset & Consumable Stock Status
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-4 rounded-lg bg-white/5 border border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-[var(--ms5-green)]/20 flex items-center justify-center">
                      <TrendingUp className="h-5 w-5 text-[var(--ms5-green)]" />
                    </div>
                    <div>
                      <p className="text-sm text-white/70">Stock In (Available)</p>
                      <p className="text-2xl font-bold text-white">{stats.availableItems}</p>
                    </div>
                  </div>
                  <Badge className="bg-[var(--ms5-green)]/20 text-[var(--ms5-green)] border-[var(--ms5-green)]/30">
                    In Stock
                  </Badge>
                </div>

                <div className="flex items-center justify-between p-4 rounded-lg bg-white/5 border border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-orange-500/20 flex items-center justify-center">
                      <TrendingDown className="h-5 w-5 text-orange-400" />
                    </div>
                    <div>
                      <p className="text-sm text-white/70">Stock Out (Booked)</p>
                      <p className="text-2xl font-bold text-white">{stats.stockOut}</p>
                    </div>
                  </div>
                  <Badge className="bg-orange-500/20 text-orange-400 border-orange-500/30">
                    Checked Out
                  </Badge>
                </div>

                <div className="pt-2 border-t border-white/10">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-white/70">Total Stock Items:</span>
                    <span className="text-lg font-semibold text-white">{stats.totalItems} items</span>
                  </div>
                  <div className="mt-2 h-2 bg-white/10 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-[var(--ms5-green)] rounded-full transition-all"
                      style={{ width: `${stats.totalItems > 0 ? (stats.availableItems / stats.totalItems) * 100 : 0}%` }}
                    />
                  </div>
                  <p className="text-xs text-white/60 mt-1 text-center">
                    {stats.totalItems > 0 ? ((stats.availableItems / stats.totalItems) * 100).toFixed(1) : 0}% Available
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Upcoming Events */}
            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Clock className="h-5 w-5 text-[var(--ms5-green)]" />
                  Upcoming Events (Next 7 Days)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {upcomingEvents.length === 0 ? (
                  <div className="text-center py-8">
                    <CalendarDays className="h-12 w-12 mx-auto text-white/30 mb-3" />
                    <p className="text-white/50">No upcoming events</p>
                    <p className="text-xs text-white/40 mt-1">All bookings are scheduled beyond next week</p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-80 overflow-y-auto">
                    {upcomingEvents.map((event) => (
                      <div
                        key={event.booking.id}
                        className="flex items-start gap-3 p-3 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
                      >
                        <div className="flex-shrink-0 h-10 w-10 rounded-full bg-[var(--ms5-green)]/20 flex items-center justify-center">
                          <CalendarDays className="h-5 w-5 text-[var(--ms5-green)]" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium text-white truncate">
                                {(event.target?.type === 'asset'
                                  ? event.target.item?.name
                                  : event.target?.package?.name) ||
                                  event.item?.name ||
                                  event.package?.name ||
                                  'Unknown Item'}
                              </p>
                              <p className="text-sm text-white/70">
                                {event.customer?.name || 'Unknown Customer'}
                              </p>
                            </div>
                            <Badge 
                              className={
                                event.booking.status === 'confirmed' 
                                  ? 'bg-blue-500/20 text-blue-400 border-blue-500/30' 
                                  : 'bg-green-500/20 text-green-400 border-green-500/30'
                              }
                            >
                              {event.booking.status === 'in_progress' ? 'Active' : 'Confirmed'}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-1 mt-2 text-xs text-white/60">
                            <Clock className="h-3 w-3" />
                            <span>
                              {new Date(event.booking.startDate).toLocaleDateString()} at{' '}
                              {new Date(event.booking.startDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {upcomingEvents.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-white/10">
                    <Link href="/bookings">
                      <Button variant="outline" size="sm" className="w-full border-white/20 text-white hover:bg-white/10">
                        View All Bookings
                      </Button>
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Quick Actions */}
          <div className="mb-8">
            <h2 className="text-xl font-semibold mb-4 text-white">Quick Actions</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-8 gap-4">
              <Link href="/fixed-assets">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <Package className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Fixed Assets</h3>
                    <p className="text-sm text-white/70">
                      Manage durable assets, scans, and returns
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/consumables">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <PackageSearch className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Consumables</h3>
                    <p className="text-sm text-white/70">
                      Track one-time stock and low availability
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/packages">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <Boxes className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Packages</h3>
                    <p className="text-sm text-white/70">
                      Build bookable kits from inventory components
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/bookings">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <CalendarDays className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Bookings</h3>
                    <p className="text-sm text-white/70">
                      Create bookings, check-in/out, prevent conflicts
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/projects">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <FolderKanban className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Projects</h3>
                    <p className="text-sm text-white/70">
                      Drive production workflow, NAS assets, and delivery approvals
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/payments">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <DollarSign className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Payments</h3>
                    <p className="text-sm text-white/70">
                      Generate invoices, track payments, view history
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/finance">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <Wallet className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Finance</h3>
                    <p className="text-sm text-white/70">
                      Track profit/loss, expenses, and unified financial ledger
                    </p>
                  </CardContent>
                </Card>
              </Link>

              <Link href="/customers">
                <Card className="hover:shadow-lg transition-shadow cursor-pointer h-full bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50">
                  <CardContent className="pt-6">
                    <Users className="h-8 w-8 mb-3 text-[var(--ms5-green)]" />
                    <h3 className="font-semibold mb-2 text-white">Customers</h3>
                    <p className="text-sm text-white/70">
                      Manage customer database and information
                    </p>
                  </CardContent>
                </Card>
              </Link>
            </div>
          </div>

          {/* Teams Section */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-white">{settings.appName} Teams</h2>
              <Button 
                onClick={() => setCreateTeamOpen(true)} 
                size="sm"
                className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
              >
                <Plus className="h-4 w-4 mr-2" />
                Create Team
              </Button>
            </div>

            {teamsLoading ? (
              <div className="flex justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--ms5-green)]"></div>
              </div>
            ) : teams.length === 0 ? (
              <Card className="bg-black/40 backdrop-blur-md border-white/10">
                <CardContent className="py-8 text-center">
                  <UsersRound className="h-12 w-12 mx-auto text-[var(--ms5-green)] mb-3" />
                  <p className="text-white/70 mb-4">No teams yet</p>
                  <Button 
                    onClick={() => setCreateTeamOpen(true)} 
                    variant="outline" 
                    size="sm"
                    className="border-white/20 text-white hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Create Your First Team
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {teams.map((team) => (
                  <Card 
                    key={team.id} 
                    className="hover:shadow-lg transition-all cursor-pointer bg-black/40 backdrop-blur-md border-white/10 hover:border-[var(--ms5-green)]/50"
                    onClick={() => handleTeamClick(team)}
                  >
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2">
                          <UsersRound className="h-5 w-5 text-[var(--ms5-green)]" />
                          <CardTitle className="text-lg text-white">{team.name}</CardTitle>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {team.description ? (
                        <p className="text-sm text-white/70 mb-3">
                          {team.description}
                        </p>
                      ) : (
                        <p className="text-sm text-white/50 italic mb-3">
                          No description
                        </p>
                      )}
                      <div className="flex items-center justify-between text-xs text-white/60">
                        <span>
                          Created {new Date(team.createdAt).toLocaleDateString()}
                        </span>
                        {team.creator && (
                          <span>by {team.creator.name}</span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>

          {/* System Info */}
          <Card className="bg-black/40 backdrop-blur-md border-white/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-white">
                <AlertCircle className="h-5 w-5 text-[var(--ms5-green)]" />
                System Information
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-white/70">Company:</span>
                  <span className="font-medium text-[var(--ms5-green)]">{settings.appName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/70">Deployment:</span>
                  <span className="font-medium text-white">Cloud & On-Premise Ready</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/70">Database:</span>
                  <span className="font-medium text-white">Turso (LibSQL/SQLite)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/70">Authentication:</span>
                  <span className="font-medium text-white">Better Auth (Email/Password)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/70">Status:</span>
                  <span className="font-medium text-[var(--ms5-green)]">All Systems Operational</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* User Management Dialog (Admin Only) */}
      <Dialog open={userManagementOpen} onOpenChange={setUserManagementOpen}>
        <DialogContent className="bg-black/95 border-white/20 text-white max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <Crown className="h-5 w-5 text-yellow-500" />
              User Management
            </DialogTitle>
            <DialogDescription className="text-white/70">
              Manage user roles and permissions. Admins have full access to all features.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="space-y-3">
              {allUsersWithRoles.map((user) => (
                <div
                  key={user.id}
                  className="flex items-center justify-between p-4 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 transition-colors"
                >
                  <div className="flex items-center gap-3 flex-1">
                    <div className="h-10 w-10 rounded-full bg-[var(--ms5-green)]/20 flex items-center justify-center">
                      {user.role === 'admin' ? (
                        <Crown className="h-5 w-5 text-yellow-500" />
                      ) : (
                        <Shield className="h-5 w-5 text-[var(--ms5-green)]" />
                      )}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-white">{user.name}</p>
                        {user.id === userProfile?.id && (
                          <Badge variant="outline" className="border-yellow-500/50 text-yellow-500">
                            You
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-white/60">{user.email}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <Select
                      value={user.role}
                      onValueChange={(value) => handleRoleChange(user.id, value)}
                      disabled={user.id === userProfile?.id || updatingRole === user.id}
                    >
                      <SelectTrigger className="w-32 bg-white/10 border-white/20 text-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-black/95 border-white/20">
                        <SelectItem value="user" className="text-white">
                          <div className="flex items-center gap-2">
                            <Shield className="h-4 w-4" />
                            User
                          </div>
                        </SelectItem>
                        <SelectItem value="admin" className="text-white">
                          <div className="flex items-center gap-2">
                            <Crown className="h-4 w-4 text-yellow-500" />
                            Admin
                          </div>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    {updatingRole === user.id && (
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button
              onClick={() => setUserManagementOpen(false)}
              className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Team Dialog */}
      <Dialog open={createTeamOpen} onOpenChange={setCreateTeamOpen}>
        <DialogContent className="bg-black/95 border-white/20 text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Create New Team</DialogTitle>
            <DialogDescription className="text-white/70">
              Add a new team to organize your {settings.appName} workspace and collaborate with others.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="team-name" className="text-white">Team Name *</Label>
              <Input
                id="team-name"
                placeholder="Engineering Team"
                value={newTeamData.name}
                onChange={(e) =>
                  setNewTeamData({ ...newTeamData, name: e.target.value })
                }
                className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="team-description" className="text-white">Description</Label>
              <Textarea
                id="team-description"
                placeholder="Describe what this team does..."
                value={newTeamData.description}
                onChange={(e) =>
                  setNewTeamData({ ...newTeamData, description: e.target.value })
                }
                rows={3}
                className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCreateTeamOpen(false);
                setNewTeamData({ name: '', description: '' });
              }}
              disabled={creatingTeam}
              className="border-white/20 text-white hover:bg-white/10"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleCreateTeam} 
              disabled={creatingTeam}
              className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
            >
              {creatingTeam ? 'Creating...' : 'Create Team'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Team Details Dialog */}
      <Dialog open={!!selectedTeam} onOpenChange={() => setSelectedTeam(null)}>
        <DialogContent className="bg-black/95 border-white/20 text-white max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-white flex items-center gap-2">
              <UsersRound className="h-5 w-5 text-[var(--ms5-green)]" />
              {selectedTeam?.name}
            </DialogTitle>
            <DialogDescription className="text-white/70">
              {selectedTeam?.description || 'No description'}
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-white">Team Members</h3>
              <Button
                onClick={() => setAddMemberOpen(true)}
                size="sm"
                className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
              >
                <UserPlus className="h-4 w-4 mr-2" />
                Add Member
              </Button>
            </div>

            {membersLoading ? (
              <div className="flex justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--ms5-green)]"></div>
              </div>
            ) : teamMembers.length === 0 ? (
              <div className="text-center py-8">
                <Users className="h-12 w-12 mx-auto text-white/30 mb-3" />
                <p className="text-white/50">No members yet</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {teamMembers.map((member) => (
                  <div
                    key={member.id}
                    className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/10"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-[var(--ms5-green)]/20 flex items-center justify-center">
                        <span className="text-[var(--ms5-green)] font-semibold">
                          {member.user.name.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium text-white">{member.user.name}</p>
                        <p className="text-sm text-white/60">{member.user.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="bg-white/10 text-white border-white/20">
                        {member.role}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveMember(member.userId)}
                        className="h-8 w-8 p-0 hover:bg-red-500/20 hover:text-red-400"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Member Dialog */}
      <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
        <DialogContent className="bg-black/95 border-white/20 text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Add Team Member</DialogTitle>
            <DialogDescription className="text-white/70">
              Enter the email address of the user you want to add to {selectedTeam?.name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="member-email" className="text-white">Email Address *</Label>
              <Input
                id="member-email"
                type="email"
                placeholder="user@example.com"
                value={newMemberEmail}
                onChange={(e) => setNewMemberEmail(e.target.value)}
                className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setAddMemberOpen(false);
                setNewMemberEmail('');
              }}
              disabled={addingMember}
              className="border-white/20 text-white hover:bg-white/10"
            >
              Cancel
            </Button>
            <Button 
              onClick={handleAddMember} 
              disabled={addingMember}
              className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
            >
              {addingMember ? 'Adding...' : 'Add Member'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
