"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { Loader2, Plus, RefreshCw, Wallet } from 'lucide-react';
import { toast } from 'sonner';

type FinanceSummary = {
  currencyCode: string;
  totalRevenueCents: number;
  paidRevenueCents: number;
  pendingRevenueCents: number;
  totalExpenseCents: number;
  netProfitCents: number;
  trend: Array<{
    month: string;
    revenueCents: number;
    expenseCents: number;
    netProfitCents: number;
  }>;
};

type FinanceLedgerEntry = {
  id: string;
  sourceType: 'payment' | 'expense';
  sourceId: number;
  direction: 'in' | 'out';
  entryDate: string;
  amountCents: number;
  status: string;
  category: string | null;
  vendor: string | null;
  description: string | null;
  bookingId: number | null;
  projectId: number | null;
  customerName: string | null;
  invoiceNumber: string | null;
};

type FinanceLedgerResponse = {
  currencyCode: string;
  total: number;
  page: number;
  pageSize: number;
  entries: FinanceLedgerEntry[];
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

type ProjectOption = {
  project: {
    id: number;
    projectCode: string;
    title: string;
  };
};

type ExpenseForm = {
  id: number | null;
  entryDate: string;
  amount: string;
  category: string;
  vendor: string;
  description: string;
  status: 'draft' | 'posted' | 'cancelled';
  bookingId: string;
  projectId: string;
};

const todayInputValue = () => new Date().toISOString().slice(0, 10);

const emptyExpenseForm = (): ExpenseForm => ({
  id: null,
  entryDate: todayInputValue(),
  amount: '',
  category: 'operations',
  vendor: '',
  description: '',
  status: 'posted',
  bookingId: '',
  projectId: '',
});

const amountLabel = (currencyCode: string, amountCents: number) =>
  `${currencyCode} ${(amountCents / 100).toFixed(2)}`;

export default function FinancePage() {
  const router = useRouter();
  const { data: session, isPending } = useSession();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [ledger, setLedger] = useState<FinanceLedgerResponse | null>(null);
  const [bookings, setBookings] = useState<BookingOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);

  const [filters, setFilters] = useState({
    from: '',
    to: '',
    sourceType: 'all',
    status: '',
    category: '',
    bookingId: '',
    projectId: '',
  });

  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseForm, setExpenseForm] = useState<ExpenseForm>(emptyExpenseForm());

  const canEdit = role === 'admin';
  const currencyCode = summary?.currencyCode || ledger?.currencyCode || 'PGK';

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login?next=%2Ffinance');
    }
  }, [isPending, router, session]);

  const loadRole = useCallback(async () => {
    try {
      const rawToken = localStorage.getItem('bearer_token');
      const token = typeof rawToken === 'string' ? rawToken.trim() : '';
      const response = await fetch('/api/auth/me', {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!response.ok) return;
      const payload = await response.json();
      setRole(payload?.role === 'admin' ? 'admin' : 'user');
    } catch {
      setRole('user');
    }
  }, []);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
    if (filters.sourceType && filters.sourceType !== 'all') params.set('type', filters.sourceType);
    if (filters.status) params.set('status', filters.status);
    if (filters.category) params.set('category', filters.category);
    if (filters.bookingId) params.set('bookingId', filters.bookingId);
    if (filters.projectId) params.set('projectId', filters.projectId);
    return params.toString();
  }, [filters]);

  const fetchFinance = useCallback(
    async (showLoading = false) => {
      try {
        if (showLoading) setLoading(true);
        else setRefreshing(true);

        const query = buildQueryString();
        const [summaryRes, ledgerRes, bookingsRes, projectsRes] = await Promise.all([
          fetch(`/api/finance/summary${query ? `?${query}` : ''}`, { cache: 'no-store' }),
          fetch(`/api/finance/ledger${query ? `?${query}` : ''}`, { cache: 'no-store' }),
          fetch('/api/bookings', { cache: 'no-store' }),
          fetch('/api/projects', { cache: 'no-store' }),
        ]);

        if (!summaryRes.ok || !ledgerRes.ok || !bookingsRes.ok || !projectsRes.ok) {
          throw new Error('Failed to load finance data');
        }

        const [summaryData, ledgerData, bookingsData, projectsData] = await Promise.all([
          summaryRes.json(),
          ledgerRes.json(),
          bookingsRes.json(),
          projectsRes.json(),
        ]);

        setSummary(summaryData);
        setLedger(ledgerData);
        setBookings(bookingsData);
        setProjects(projectsData);
      } catch (error) {
        console.error(error);
        toast.error('Failed to load finance tracker data');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [buildQueryString]
  );

  useEffect(() => {
    if (!session?.user) return;
    void loadRole();
    void fetchFinance(true);

    const intervalId = window.setInterval(() => {
      void fetchFinance(false);
    }, 15000);
    const onFocus = () => void fetchFinance(false);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void fetchFinance(false);
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [session, loadRole, fetchFinance]);

  const resetExpenseForm = () => {
    setExpenseForm(emptyExpenseForm());
  };

  const openCreateExpense = () => {
    resetExpenseForm();
    setExpenseDialogOpen(true);
  };

  const openEditExpense = (entry: FinanceLedgerEntry) => {
    if (entry.sourceType !== 'expense') return;
    setExpenseForm({
      id: entry.sourceId,
      entryDate: entry.entryDate.slice(0, 10),
      amount: (entry.amountCents / 100).toFixed(2),
      category: entry.category || 'operations',
      vendor: entry.vendor || '',
      description: entry.description || '',
      status:
        entry.status === 'draft' || entry.status === 'cancelled' ? entry.status : 'posted',
      bookingId: entry.bookingId ? String(entry.bookingId) : '',
      projectId: entry.projectId ? String(entry.projectId) : '',
    });
    setExpenseDialogOpen(true);
  };

  const saveExpense = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit) {
      toast.error('Only admins can manage expenses');
      return;
    }

    const amount = Number(expenseForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid positive amount');
      return;
    }
    if (!expenseForm.category.trim()) {
      toast.error('Category is required');
      return;
    }

    try {
      setSavingExpense(true);
      const endpoint = expenseForm.id
        ? `/api/finance/expenses/${expenseForm.id}`
        : '/api/finance/expenses';
      const method = expenseForm.id ? 'PUT' : 'POST';

      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryDate: expenseForm.entryDate,
          amount,
          category: expenseForm.category.trim(),
          vendor: expenseForm.vendor.trim() || null,
          description: expenseForm.description.trim() || null,
          status: expenseForm.status,
          bookingId: expenseForm.bookingId ? Number(expenseForm.bookingId) : null,
          projectId: expenseForm.projectId ? Number(expenseForm.projectId) : null,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to save expense');
      }

      toast.success(expenseForm.id ? 'Expense updated' : 'Expense created');
      setExpenseDialogOpen(false);
      resetExpenseForm();
      await fetchFinance(false);
    } catch (error) {
      console.error(error);
      toast.error((error as Error).message || 'Failed to save expense');
    } finally {
      setSavingExpense(false);
    }
  };

  const deleteExpense = async (entry: FinanceLedgerEntry) => {
    if (!canEdit || entry.sourceType !== 'expense') return;
    if (!confirm('Delete this expense entry?')) return;

    try {
      const response = await fetch(`/api/finance/expenses/${entry.sourceId}`, {
        method: 'DELETE',
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to delete expense');
      }
      toast.success('Expense deleted');
      await fetchFinance(false);
    } catch (error) {
      console.error(error);
      toast.error((error as Error).message || 'Failed to delete expense');
    }
  };

  const trendMax = useMemo(() => {
    if (!summary?.trend.length) return 1;
    return Math.max(
      1,
      ...summary.trend.map((point) => Math.max(point.revenueCents, point.expenseCents))
    );
  }, [summary]);

  if (isPending || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-white" />
          <p className="mt-3 text-white/80">Loading finance tracker...</p>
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
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h1 className="text-3xl font-semibold text-white flex items-center gap-2">
                <Wallet className="h-7 w-7 text-[var(--app-accent-color)]" />
                Finance Tracker
              </h1>
              <p className="text-white/70">
                Unified ledger, expenses, and profitability by booking/project.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="border-white/20 text-white hover:bg-white/10"
                onClick={() => fetchFinance(false)}
                disabled={refreshing}
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {canEdit ? (
                <Dialog open={expenseDialogOpen} onOpenChange={setExpenseDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      className="bg-[var(--app-accent-color)] hover:bg-[var(--app-accent-color)]/90 text-white"
                      onClick={openCreateExpense}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add Expense
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>
                        {expenseForm.id ? 'Edit Expense' : 'Add Expense'}
                      </DialogTitle>
                    </DialogHeader>
                    <form className="space-y-3" onSubmit={saveExpense}>
                      <div className="grid md:grid-cols-2 gap-3">
                        <div className="grid gap-2">
                          <Label htmlFor="entry-date">Entry Date</Label>
                          <Input
                            id="entry-date"
                            type="date"
                            value={expenseForm.entryDate}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({ ...prev, entryDate: event.target.value }))
                            }
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="amount">Amount ({currencyCode})</Label>
                          <Input
                            id="amount"
                            type="number"
                            step="0.01"
                            value={expenseForm.amount}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({ ...prev, amount: event.target.value }))
                            }
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="category">Category</Label>
                          <Input
                            id="category"
                            value={expenseForm.category}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({ ...prev, category: event.target.value }))
                            }
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="vendor">Vendor</Label>
                          <Input
                            id="vendor"
                            value={expenseForm.vendor}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({ ...prev, vendor: event.target.value }))
                            }
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="booking-link">Linked Booking</Label>
                          <select
                            id="booking-link"
                            className="h-9 rounded-md border bg-background px-2 text-sm"
                            value={expenseForm.bookingId}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({ ...prev, bookingId: event.target.value }))
                            }
                          >
                            <option value="">No booking</option>
                            {bookings.map((row) => (
                              <option key={row.booking.id} value={row.booking.id}>
                                #{row.booking.id} • {row.customer?.name || 'Customer'} •{' '}
                                {row.booking.status}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="project-link">Linked Project</Label>
                          <select
                            id="project-link"
                            className="h-9 rounded-md border bg-background px-2 text-sm"
                            value={expenseForm.projectId}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({ ...prev, projectId: event.target.value }))
                            }
                          >
                            <option value="">No project</option>
                            {projects.map((row) => (
                              <option key={row.project.id} value={row.project.id}>
                                {row.project.projectCode} • {row.project.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="expense-status">Status</Label>
                          <select
                            id="expense-status"
                            className="h-9 rounded-md border bg-background px-2 text-sm"
                            value={expenseForm.status}
                            onChange={(event) =>
                              setExpenseForm((prev) => ({
                                ...prev,
                                status: event.target.value as ExpenseForm['status'],
                              }))
                            }
                          >
                            <option value="draft">Draft</option>
                            <option value="posted">Posted</option>
                            <option value="cancelled">Cancelled</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="description">Description</Label>
                        <Input
                          id="description"
                          value={expenseForm.description}
                          onChange={(event) =>
                            setExpenseForm((prev) => ({ ...prev, description: event.target.value }))
                          }
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setExpenseDialogOpen(false);
                            resetExpenseForm();
                          }}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={savingExpense}>
                          {savingExpense ? 'Saving...' : 'Save'}
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              ) : null}
            </div>
          </div>

          <Card className="bg-black/40 border-white/10">
            <CardHeader>
              <CardTitle className="text-white text-base">Filters</CardTitle>
            </CardHeader>
            <CardContent className="grid md:grid-cols-7 gap-3">
              <Input
                type="date"
                value={filters.from}
                onChange={(event) => setFilters((prev) => ({ ...prev, from: event.target.value }))}
              />
              <Input
                type="date"
                value={filters.to}
                onChange={(event) => setFilters((prev) => ({ ...prev, to: event.target.value }))}
              />
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={filters.sourceType}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, sourceType: event.target.value }))
                }
              >
                <option value="all">All Sources</option>
                <option value="payment">Payments</option>
                <option value="expense">Expenses</option>
              </select>
              <Input
                placeholder="Status"
                value={filters.status}
                onChange={(event) => setFilters((prev) => ({ ...prev, status: event.target.value }))}
              />
              <Input
                placeholder="Category"
                value={filters.category}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, category: event.target.value }))
                }
              />
              <Input
                placeholder="Booking ID"
                value={filters.bookingId}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, bookingId: event.target.value }))
                }
              />
              <Input
                placeholder="Project ID"
                value={filters.projectId}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, projectId: event.target.value }))
                }
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="bg-black/40 border-white/10">
              <CardHeader>
                <CardTitle className="text-sm text-white/80">Total Revenue</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-white">
                  {amountLabel(currencyCode, summary?.totalRevenueCents || 0)}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-black/40 border-white/10">
              <CardHeader>
                <CardTitle className="text-sm text-white/80">Paid Revenue</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-white">
                  {amountLabel(currencyCode, summary?.paidRevenueCents || 0)}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-black/40 border-white/10">
              <CardHeader>
                <CardTitle className="text-sm text-white/80">Expenses</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-white">
                  {amountLabel(currencyCode, summary?.totalExpenseCents || 0)}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-black/40 border-white/10">
              <CardHeader>
                <CardTitle className="text-sm text-white/80">Net Profit</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-white">
                  {amountLabel(currencyCode, summary?.netProfitCents || 0)}
                </p>
                <p className="text-xs text-white/70 mt-1">
                  Pending collections:{' '}
                  {amountLabel(currencyCode, summary?.pendingRevenueCents || 0)}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="bg-black/40 border-white/10">
            <CardHeader>
              <CardTitle className="text-white">Monthly Trend</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {summary?.trend.length ? (
                summary.trend.map((point) => (
                  <div key={point.month} className="space-y-1">
                    <div className="flex justify-between text-xs text-white/80">
                      <span>{point.month}</span>
                      <span>
                        Revenue {amountLabel(currencyCode, point.revenueCents)} | Expense{' '}
                        {amountLabel(currencyCode, point.expenseCents)}
                      </span>
                    </div>
                    <div className="h-2 bg-white/10 rounded-full overflow-hidden flex">
                      <div
                        className="h-full bg-emerald-500"
                        style={{ width: `${(point.revenueCents / trendMax) * 100}%` }}
                      />
                      <div
                        className="h-full bg-rose-500"
                        style={{ width: `${(point.expenseCents / trendMax) * 100}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-white/70">No trend data for current filters.</p>
              )}
            </CardContent>
          </Card>

          <Card className="bg-black/40 border-white/10">
            <CardHeader>
              <CardTitle className="text-white">Unified Ledger</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Details</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Links</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ledger?.entries.length ? (
                    ledger.entries.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell>{new Date(entry.entryDate).toLocaleString()}</TableCell>
                        <TableCell>
                          <Badge
                            className={
                              entry.sourceType === 'payment'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-orange-600 text-white'
                            }
                          >
                            {entry.sourceType}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <p className="font-medium">
                              {entry.description ||
                                entry.invoiceNumber ||
                                `#${entry.sourceType}-${entry.sourceId}`}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {entry.customerName || 'No customer'}{' '}
                              {entry.vendor ? `• Vendor: ${entry.vendor}` : ''}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell
                          className={
                            entry.direction === 'in' ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {entry.direction === 'in' ? '+' : '-'}
                          {amountLabel(currencyCode, entry.amountCents)}
                        </TableCell>
                        <TableCell>{entry.status}</TableCell>
                        <TableCell className="text-xs">
                          {entry.bookingId ? `B#${entry.bookingId}` : '-'}{' '}
                          {entry.projectId ? `• P#${entry.projectId}` : ''}
                        </TableCell>
                        <TableCell className="text-right">
                          {canEdit && entry.sourceType === 'expense' ? (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openEditExpense(entry)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => deleteExpense(entry)}
                              >
                                Delete
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground">
                        No finance ledger entries found for selected filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
