"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Crown, Loader2, Shield, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type UserProfile = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type UserRecord = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export default function UsersPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [creating, setCreating] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'user',
  });

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login?next=%2Fusers');
    }
  }, [isPending, router, session]);

  const fetchData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);

      const profileRes = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!profileRes.ok) {
        throw new Error('Failed to load current user profile');
      }
      const me = (await profileRes.json()) as UserProfile;
      setProfile(me);

      if (me.role !== 'admin') {
        setUsers([]);
        return;
      }

      const usersRes = await fetch('/api/auth/users', { cache: 'no-store' });
      if (!usersRes.ok) {
        throw new Error('Failed to load users');
      }
      const allUsers = (await usersRes.json()) as UserRecord[];
      setUsers(allUsers);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to load users');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!session?.user) return;
    void fetchData(true);
  }, [session, fetchData]);

  const createUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile || profile.role !== 'admin') return;

    try {
      setCreating(true);
      const response = await fetch('/api/auth/users/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to create user');
      }

      toast.success('User created');
      setForm({ name: '', email: '', password: '', role: 'user' });
      await fetchData(false);
    } catch (error) {
      toast.error((error as Error).message || 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  const updateRole = async (userId: string, role: string) => {
    if (!profile || profile.role !== 'admin') return;
    try {
      setUpdatingRoleId(userId);
      const response = await fetch(`/api/auth/users/${userId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to update role');
      }
      setUsers((previous) =>
        previous.map((entry) => (entry.id === userId ? { ...entry, role } : entry))
      );
      toast.success('Role updated');
    } catch (error) {
      toast.error((error as Error).message || 'Failed to update role');
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const stats = useMemo(
    () => ({
      total: users.length,
      admins: users.filter((entry) => entry.role === 'admin').length,
      regular: users.filter((entry) => entry.role !== 'admin').length,
    }),
    [users]
  );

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
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-white" />
          <p className="mt-3 text-white/80">Loading users...</p>
        </div>
      </div>
    );
  }

  if (!session?.user) return null;

  const isAdmin = profile?.role === 'admin';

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
        <div className="max-w-6xl mx-auto space-y-4">
          <div className="flex items-center gap-3">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" className="border-white/20 text-white hover:bg-white/10">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div className="flex-1">
              <h1 className="text-3xl font-semibold text-white flex items-center gap-2">
                <Users className="h-8 w-8 text-[var(--app-accent-color)]" />
                Users
              </h1>
              <p className="text-white/70">Create users and manage roles.</p>
            </div>
          </div>

          {!isAdmin ? (
            <Card className="bg-black/40 border-white/10">
              <CardContent className="py-8 text-center text-white/80">
                Only admins can access user management.
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Card className="bg-black/40 border-white/10">
                  <CardContent className="pt-6">
                    <p className="text-sm text-white/70">Total Users</p>
                    <p className="text-2xl font-semibold text-white">{stats.total}</p>
                  </CardContent>
                </Card>
                <Card className="bg-black/40 border-white/10">
                  <CardContent className="pt-6">
                    <p className="text-sm text-white/70">Admins</p>
                    <p className="text-2xl font-semibold text-white">{stats.admins}</p>
                  </CardContent>
                </Card>
                <Card className="bg-black/40 border-white/10">
                  <CardContent className="pt-6">
                    <p className="text-sm text-white/70">Regular Users</p>
                    <p className="text-2xl font-semibold text-white">{stats.regular}</p>
                  </CardContent>
                </Card>
              </div>

              <Card className="bg-black/40 border-white/10">
                <CardHeader>
                  <CardTitle className="text-white flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-[var(--app-accent-color)]" />
                    Add User
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={createUser} className="grid md:grid-cols-4 gap-3">
                    <div className="grid gap-2">
                      <Label className="text-white">Name</Label>
                      <Input
                        value={form.name}
                        onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))}
                        className="bg-white/10 border-white/20 text-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-white">Email</Label>
                      <Input
                        type="email"
                        value={form.email}
                        onChange={(event) => setForm((previous) => ({ ...previous, email: event.target.value }))}
                        className="bg-white/10 border-white/20 text-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-white">Password</Label>
                      <Input
                        type="password"
                        value={form.password}
                        onChange={(event) =>
                          setForm((previous) => ({ ...previous, password: event.target.value }))
                        }
                        className="bg-white/10 border-white/20 text-white"
                        required
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label className="text-white">Role</Label>
                      <Select
                        value={form.role}
                        onValueChange={(value) => setForm((previous) => ({ ...previous, role: value }))}
                      >
                        <SelectTrigger className="bg-white/10 border-white/20 text-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-black/95 border-white/20 text-white">
                          <SelectItem value="user">User</SelectItem>
                          <SelectItem value="admin">Admin</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      type="submit"
                      disabled={creating}
                      className="md:col-span-4 bg-[var(--app-accent-color)] hover:opacity-90 text-white"
                    >
                      {creating ? 'Creating...' : 'Add User'}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card className="bg-black/40 border-white/10">
                <CardHeader>
                  <CardTitle className="text-white">User Roles</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {users.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 rounded-md border border-white/10 p-3"
                    >
                      <div>
                        <p className="text-white font-medium">{entry.name}</p>
                        <p className="text-sm text-white/70">{entry.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {entry.role === 'admin' ? (
                          <Badge className="bg-amber-600 text-white border-0">
                            <Crown className="h-3 w-3 mr-1" />
                            Admin
                          </Badge>
                        ) : (
                          <Badge className="bg-slate-600 text-white border-0">
                            <Shield className="h-3 w-3 mr-1" />
                            User
                          </Badge>
                        )}
                        <Select
                          value={entry.role}
                          onValueChange={(value) => updateRole(entry.id, value)}
                          disabled={entry.id === profile?.id || updatingRoleId === entry.id}
                        >
                          <SelectTrigger className="w-32 bg-white/10 border-white/20 text-white">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-black/95 border-white/20 text-white">
                            <SelectItem value="user">User</SelectItem>
                            <SelectItem value="admin">Admin</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
