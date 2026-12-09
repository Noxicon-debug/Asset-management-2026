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
import {
  Download,
  FileText,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Wallet,
} from 'lucide-react';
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
    customerId: number;
    status: string;
    itemId: number | null;
    packageId: number | null;
    targetType?: 'asset' | 'package';
  };
  customer: {
    name: string;
  } | null;
  item: {
    name: string;
    price?: number;
  } | null;
  package?: {
    name: string;
    description: string | null;
  } | null;
  target?:
    | {
        type: 'asset';
        item: {
          name: string;
          price?: number;
        } | null;
      }
    | {
        type: 'package';
        package: {
          name: string;
          description: string | null;
        } | null;
      };
};

type ProjectOption = {
  project: {
    id: number;
    bookingId: number;
    projectCode: string;
    title: string;
  };
};

type PaymentRow = {
  payment: {
    id: number;
    bookingId: number;
    customerId: number;
    amount: number;
    status: string;
    method: string | null;
    transactionId: string | null;
    invoiceNumber: string | null;
    paidAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  booking: {
    id: number;
    itemId: number | null;
    startDate: string;
    endDate: string;
  } | null;
  customer: {
    id: number;
    name: string;
    email: string;
  } | null;
};

type ExpenseRow = {
  expense: {
    id: number;
    entryDate: string;
    amountCents: number;
    category: string;
    vendor: string | null;
    description: string | null;
    bookingId: number | null;
    projectId: number | null;
    status: string;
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

type InvoiceForm = {
  bookingId: string;
  amount: string;
  method: string;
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

const emptyInvoiceForm = (): InvoiceForm => ({
  bookingId: '',
  amount: '',
  method: 'cash',
});

const amountLabel = (currencyCode: string, amountCents: number) =>
  `${currencyCode} ${(amountCents / 100).toFixed(2)}`;

const toDate = (value: string | Date | null | undefined) => {
  const parsed = value instanceof Date ? value : new Date(String(value || ''));
  if (Number.isNaN(parsed.getTime())) return new Date();
  return parsed;
};

const getInvoiceNumber = (payment: PaymentRow['payment']) =>
  payment.invoiceNumber || `INV-${String(payment.id).padStart(6, '0')}`;

const getInvoiceDueDate = (createdAt: string | Date) => {
  const due = new Date(toDate(createdAt));
  due.setDate(due.getDate() + 30);
  return due;
};

const escapeCsvValue = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
};

const downloadCsv = (filename: string, headers: string[], rows: Array<Array<string | number | null>>) => {
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => escapeCsvValue(cell)).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

const getStatusVariant = (status: string): 'default' | 'secondary' | 'destructive' | 'outline' => {
  switch ((status || '').toLowerCase()) {
    case 'paid':
    case 'posted':
      return 'default';
    case 'pending':
    case 'draft':
      return 'secondary';
    case 'failed':
    case 'cancelled':
      return 'destructive';
    case 'refunded':
      return 'outline';
    default:
      return 'secondary';
  }
};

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
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);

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

  const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false);
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState<InvoiceForm>(emptyInvoiceForm());

  const [invoiceViewOpen, setInvoiceViewOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<PaymentRow | null>(null);

  const canEdit = role === 'admin';
  const currencyCode = summary?.currencyCode || ledger?.currencyCode || 'PGK';

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login?next=%2Ffinance');
    }
  }, [isPending, router, session]);

  const loadRole = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/me');
      if (!response.ok) return;
      const payload = await response.json();
      setRole(payload?.role === 'admin' ? 'admin' : 'user');
    } catch {
      setRole('user');
    }
  }, []);

  const buildQueryString = useCallback(
    (includeSourceType: boolean) => {
      const params = new URLSearchParams();
      if (filters.from) params.set('from', filters.from);
      if (filters.to) params.set('to', filters.to);
      if (includeSourceType && filters.sourceType && filters.sourceType !== 'all') {
        params.set('type', filters.sourceType);
      }
      if (filters.status) params.set('status', filters.status);
      if (filters.category) params.set('category', filters.category);
      if (filters.bookingId) params.set('bookingId', filters.bookingId);
      if (filters.projectId) params.set('projectId', filters.projectId);
      return params.toString();
    },
    [filters]
  );

  const fetchFinance = useCallback(
    async (showLoading = false) => {
      try {
        if (showLoading) setLoading(true);
        else setRefreshing(true);

        const financeQuery = buildQueryString(true);
        const sharedQuery = buildQueryString(false);

        const [
          summaryRes,
          ledgerRes,
          bookingsRes,
          projectsRes,
          paymentsRes,
          expensesRes,
        ] = await Promise.all([
          fetch(`/api/finance/summary${financeQuery ? `?${financeQuery}` : ''}`, {
            cache: 'no-store',
          }),
          fetch(`/api/finance/ledger${financeQuery ? `?${financeQuery}` : ''}`, {
            cache: 'no-store',
          }),
          fetch('/api/bookings', { cache: 'no-store' }),
          fetch('/api/projects', { cache: 'no-store' }),
          fetch('/api/payments', { cache: 'no-store' }),
          fetch(`/api/finance/expenses${sharedQuery ? `?${sharedQuery}` : ''}`, {
            cache: 'no-store',
          }),
        ]);

        if (
          !summaryRes.ok ||
          !ledgerRes.ok ||
          !bookingsRes.ok ||
          !projectsRes.ok ||
          !paymentsRes.ok ||
          !expensesRes.ok
        ) {
          throw new Error('Failed to load finance data');
        }

        const [
          summaryData,
          ledgerData,
          bookingsData,
          projectsData,
          paymentsData,
          expensesData,
        ] = await Promise.all([
          summaryRes.json(),
          ledgerRes.json(),
          bookingsRes.json(),
          projectsRes.json(),
          paymentsRes.json(),
          expensesRes.json(),
        ]);

        setSummary(summaryData);
        setLedger(ledgerData);
        setBookings(
          Array.isArray(bookingsData)
            ? bookingsData.filter((row) => Number.isInteger(row?.booking?.id))
            : []
        );
        setProjects(
          Array.isArray(projectsData)
            ? projectsData.filter((row) => Number.isInteger(row?.project?.id))
            : []
        );
        setPayments(Array.isArray(paymentsData) ? paymentsData : []);
        setExpenses(Array.isArray(expensesData) ? expensesData : []);
      } catch (error) {
        console.error(error);
        toast.error('Failed to load finance and payments data');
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

  const projectByBookingId = useMemo(() => {
    const map = new Map<number, ProjectOption['project']>();
    for (const row of projects) {
      if (Number.isInteger(row.project.bookingId)) {
        map.set(row.project.bookingId, row.project);
      }
    }
    return map;
  }, [projects]);

  const bookingsById = useMemo(() => {
    const map = new Map<number, BookingOption>();
    for (const row of bookings) {
      map.set(row.booking.id, row);
    }
    return map;
  }, [bookings]);

  const getBookingDisplayName = useCallback((booking: BookingOption) => {
    if (booking.target?.type === 'package') {
      return booking.target.package?.name || booking.package?.name || 'Package';
    }
    if (booking.target?.type === 'asset') {
      return booking.target.item?.name || booking.item?.name || 'Asset';
    }
    return booking.item?.name || booking.package?.name || 'Booking';
  }, []);

  const getBookingSuggestedAmount = useCallback((booking: BookingOption | undefined) => {
    if (!booking) return '';
    const priceCents =
      booking.item?.price ??
      (booking.target?.type === 'asset' ? booking.target.item?.price || null : null);
    return typeof priceCents === 'number' ? (priceCents / 100).toString() : '';
  }, []);

  const filteredPayments = useMemo(() => {
    if (filters.sourceType === 'expense') return [];

    return [...payments]
      .filter((row) => {
        const status = (row.payment.status || '').toLowerCase();
        const method = (row.payment.method || '').toLowerCase();
        const paymentDate = toDate(row.payment.paidAt || row.payment.createdAt);

        if (filters.from) {
          const fromDate = new Date(filters.from);
          if (Number.isFinite(fromDate.getTime()) && paymentDate < fromDate) return false;
        }
        if (filters.to) {
          const toDateFilter = new Date(filters.to);
          if (Number.isFinite(toDateFilter.getTime()) && paymentDate > toDateFilter) return false;
        }
        if (filters.status && status !== filters.status.toLowerCase()) return false;
        if (filters.category && !method.includes(filters.category.toLowerCase())) return false;
        if (filters.bookingId && row.payment.bookingId !== Number(filters.bookingId)) return false;
        if (filters.projectId) {
          const linkedProject = projectByBookingId.get(row.payment.bookingId);
          if (!linkedProject || linkedProject.id !== Number(filters.projectId)) return false;
        }

        return true;
      })
      .sort(
        (a, b) =>
          +toDate(b.payment.paidAt || b.payment.createdAt) -
          +toDate(a.payment.paidAt || a.payment.createdAt)
      );
  }, [filters, payments, projectByBookingId]);

  const nonCancelledExpenses = useMemo(
    () => expenses.filter((row) => (row.expense.status || '').toLowerCase() !== 'cancelled'),
    [expenses]
  );

  const receivablesAnalytics = useMemo(() => {
    const pendingPayments = filteredPayments.filter(
      (row) => (row.payment.status || '').toLowerCase() === 'pending'
    );

    const buckets = {
      currentCents: 0,
      d1To30Cents: 0,
      d31To60Cents: 0,
      d61To90Cents: 0,
      d90PlusCents: 0,
      overdueAmountCents: 0,
      overdueCount: 0,
    };

    const now = new Date();
    for (const row of pendingPayments) {
      const dueDate = getInvoiceDueDate(row.payment.createdAt);
      const daysOverdue = Math.floor((+now - +dueDate) / (1000 * 60 * 60 * 24));
      const amount = row.payment.amount;

      if (daysOverdue <= 0) {
        buckets.currentCents += amount;
      } else if (daysOverdue <= 30) {
        buckets.d1To30Cents += amount;
      } else if (daysOverdue <= 60) {
        buckets.d31To60Cents += amount;
      } else if (daysOverdue <= 90) {
        buckets.d61To90Cents += amount;
      } else {
        buckets.d90PlusCents += amount;
      }

      if (daysOverdue > 0) {
        buckets.overdueAmountCents += amount;
        buckets.overdueCount += 1;
      }
    }

    return buckets;
  }, [filteredPayments]);

  const paymentMethodBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of filteredPayments) {
      const key = (row.payment.method || 'unknown').toLowerCase();
      map.set(key, (map.get(key) || 0) + row.payment.amount);
    }
    return [...map.entries()]
      .map(([method, totalCents]) => ({ method, totalCents }))
      .sort((a, b) => b.totalCents - a.totalCents);
  }, [filteredPayments]);

  const topCustomers = useMemo(() => {
    const byCustomer = new Map<
      string,
      {
        customerName: string;
        paidRevenueCents: number;
        pendingRevenueCents: number;
        totalRevenueCents: number;
        invoiceCount: number;
      }
    >();

    for (const row of filteredPayments) {
      const name = row.customer?.name || 'Unknown customer';
      const existing = byCustomer.get(name) || {
        customerName: name,
        paidRevenueCents: 0,
        pendingRevenueCents: 0,
        totalRevenueCents: 0,
        invoiceCount: 0,
      };
      const status = (row.payment.status || '').toLowerCase();
      existing.invoiceCount += 1;
      existing.totalRevenueCents += row.payment.amount;
      if (status === 'paid') existing.paidRevenueCents += row.payment.amount;
      if (status === 'pending') existing.pendingRevenueCents += row.payment.amount;
      byCustomer.set(name, existing);
    }

    return [...byCustomer.values()]
      .sort((a, b) => b.totalRevenueCents - a.totalRevenueCents)
      .slice(0, 5);
  }, [filteredPayments]);

  const expenseByCategory = useMemo(() => {
    if (filters.sourceType === 'payment') return [];

    const map = new Map<string, number>();
    for (const row of nonCancelledExpenses) {
      const category = (row.expense.category || 'uncategorized').toLowerCase();
      map.set(category, (map.get(category) || 0) + row.expense.amountCents);
    }

    return [...map.entries()]
      .map(([category, totalCents]) => ({ category, totalCents }))
      .sort((a, b) => b.totalCents - a.totalCents);
  }, [filters.sourceType, nonCancelledExpenses]);

  const trendMax = useMemo(() => {
    if (!summary?.trend.length) return 1;
    return Math.max(
      1,
      ...summary.trend.map((point) => Math.max(point.revenueCents, point.expenseCents))
    );
  }, [summary]);

  const totalInvoices = filteredPayments.length;
  const averageInvoiceCents =
    totalInvoices > 0
      ? Math.round(filteredPayments.reduce((sum, row) => sum + row.payment.amount, 0) / totalInvoices)
      : 0;
  const collectionRate =
    summary && summary.totalRevenueCents > 0
      ? (summary.paidRevenueCents / summary.totalRevenueCents) * 100
      : 0;

  const resetExpenseForm = () => setExpenseForm(emptyExpenseForm());
  const resetInvoiceForm = () => setInvoiceForm(emptyInvoiceForm());

  const openCreateExpense = () => {
    resetExpenseForm();
    setExpenseDialogOpen(true);
  };

  const openCreateInvoice = () => {
    resetInvoiceForm();
    setInvoiceDialogOpen(true);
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

  const saveInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit) {
      toast.error('Only admins can create invoices');
      return;
    }

    if (!invoiceForm.bookingId || !invoiceForm.amount) {
      toast.error('Booking and amount are required');
      return;
    }

    const booking = bookingsById.get(Number(invoiceForm.bookingId));
    if (!booking) {
      toast.error('Selected booking was not found');
      return;
    }

    const amount = Number(invoiceForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid positive amount');
      return;
    }

    try {
      setSavingInvoice(true);
      const response = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: Number(invoiceForm.bookingId),
          customerId: booking.booking.customerId,
          amount,
          method: invoiceForm.method,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to create invoice');
      }

      toast.success('Invoice created');
      setInvoiceDialogOpen(false);
      resetInvoiceForm();
      await fetchFinance(false);
    } catch (error) {
      console.error(error);
      toast.error((error as Error).message || 'Failed to create invoice');
    } finally {
      setSavingInvoice(false);
    }
  };

  const markInvoicePaid = async (row: PaymentRow) => {
    if (!canEdit) {
      toast.error('Only admins can update payment status');
      return;
    }

    try {
      const response = await fetch(`/api/payments/${row.payment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'paid' }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || 'Failed to update invoice');
      }

      toast.success('Invoice marked as paid');
      await fetchFinance(false);
    } catch (error) {
      console.error(error);
      toast.error((error as Error).message || 'Failed to update invoice');
    }
  };

  const exportLedgerCsv = () => {
    if (!ledger?.entries.length) {
      toast.error('No ledger rows to export');
      return;
    }

    downloadCsv(
      'finance-ledger.csv',
      ['Date', 'Source', 'Reference', 'Description', 'Amount', 'Status', 'Booking', 'Project'],
      ledger.entries.map((entry) => [
        toDate(entry.entryDate).toISOString(),
        entry.sourceType,
        entry.invoiceNumber || `${entry.sourceType}-${entry.sourceId}`,
        entry.description || '',
        entry.direction === 'in' ? entry.amountCents / 100 : -(entry.amountCents / 100),
        entry.status,
        entry.bookingId || '',
        entry.projectId || '',
      ])
    );
    toast.success('Ledger export downloaded');
  };

  const exportInvoicesCsv = () => {
    if (!filteredPayments.length) {
      toast.error('No invoices to export');
      return;
    }

    downloadCsv(
      'finance-invoices.csv',
      ['Invoice Number', 'Customer', 'Booking ID', 'Amount', 'Method', 'Status', 'Issue Date', 'Due Date'],
      filteredPayments.map((row) => [
        getInvoiceNumber(row.payment),
        row.customer?.name || 'Unknown customer',
        row.payment.bookingId,
        row.payment.amount / 100,
        row.payment.method || '',
        row.payment.status,
        toDate(row.payment.createdAt).toISOString(),
        getInvoiceDueDate(row.payment.createdAt).toISOString(),
      ])
    );
    toast.success('Invoice export downloaded');
  };

  if (isPending || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-foreground" />
          <p className="mt-3 text-muted-foreground">Loading finance workspace...</p>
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
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h1 className="text-3xl font-semibold text-foreground flex items-center gap-2">
                <Wallet className="h-7 w-7 text-primary" />
                Finance & Payments Hub
              </h1>
              <p className="text-muted-foreground">
                Invoices, receivables, expenses, cashflow, and profitability in one workspace.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="border-border text-foreground hover:bg-muted"
                onClick={() => fetchFinance(false)}
                disabled={refreshing}
              >
                <RefreshCw className={`h-4 w-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              <Button
                variant="outline"
                className="border-border text-foreground hover:bg-muted"
                onClick={exportInvoicesCsv}
              >
                <Download className="h-4 w-4 mr-2" />
                Export Invoices
              </Button>
              <Button
                variant="outline"
                className="border-border text-foreground hover:bg-muted"
                onClick={exportLedgerCsv}
              >
                <Download className="h-4 w-4 mr-2" />
                Export Ledger
              </Button>

              {canEdit ? (
                <Dialog open={invoiceDialogOpen} onOpenChange={setInvoiceDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      className="bg-primary hover:bg-primary/90 text-primary-foreground"
                      onClick={openCreateInvoice}
                    >
                      <Receipt className="h-4 w-4 mr-2" />
                      Create Invoice
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Create Invoice</DialogTitle>
                    </DialogHeader>
                    <form className="space-y-3" onSubmit={saveInvoice}>
                      <div className="grid gap-2">
                        <Label htmlFor="invoice-booking">Booking</Label>
                        <select
                          id="invoice-booking"
                          className="h-9 rounded-md border bg-background px-2 text-sm"
                          value={invoiceForm.bookingId}
                          onChange={(event) => {
                            const booking = bookingsById.get(Number(event.target.value));
                            setInvoiceForm((prev) => ({
                              ...prev,
                              bookingId: event.target.value,
                              amount: getBookingSuggestedAmount(booking),
                            }));
                          }}
                          required
                        >
                          <option value="">Select booking</option>
                          {bookings.map((row) => (
                            <option key={row.booking.id} value={row.booking.id}>
                              #{row.booking.id} • {row.customer?.name || 'Customer'} •{' '}
                              {getBookingDisplayName(row)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid md:grid-cols-2 gap-3">
                        <div className="grid gap-2">
                          <Label htmlFor="invoice-amount">Amount ({currencyCode})</Label>
                          <Input
                            id="invoice-amount"
                            type="number"
                            step="0.01"
                            value={invoiceForm.amount}
                            onChange={(event) =>
                              setInvoiceForm((prev) => ({ ...prev, amount: event.target.value }))
                            }
                            required
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="invoice-method">Payment Method</Label>
                          <select
                            id="invoice-method"
                            className="h-9 rounded-md border bg-background px-2 text-sm"
                            value={invoiceForm.method}
                            onChange={(event) =>
                              setInvoiceForm((prev) => ({ ...prev, method: event.target.value }))
                            }
                          >
                            <option value="cash">Cash</option>
                            <option value="card">Card</option>
                            <option value="bank_transfer">Bank Transfer</option>
                            <option value="mobile_money">Mobile Money</option>
                          </select>
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Default invoice due date is calculated as 30 days from issue date.
                      </p>
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setInvoiceDialogOpen(false);
                            resetInvoiceForm();
                          }}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={savingInvoice}>
                          {savingInvoice ? 'Saving...' : 'Create'}
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              ) : null}

              {canEdit ? (
                <Dialog open={expenseDialogOpen} onOpenChange={setExpenseDialogOpen}>
                  <DialogTrigger asChild>
                    <Button
                      className="bg-primary hover:bg-primary/90 text-primary-foreground"
                      onClick={openCreateExpense}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add Expense
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{expenseForm.id ? 'Edit Expense' : 'Add Expense'}</DialogTitle>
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
                                #{row.booking.id} • {row.customer?.name || 'Customer'} • {row.booking.status}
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

          {!canEdit ? (
            <Card className="bg-amber-500/10 border-amber-300/30">
              <CardContent className="py-3 text-sm text-amber-800 dark:text-amber-100">
                Read-only mode: only admins can create invoices or modify expenses.
              </CardContent>
            </Card>
          ) : null}

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground text-base">Filters</CardTitle>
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
                placeholder="Category / Method"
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

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Total Revenue</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-foreground">
                  {amountLabel(currencyCode, summary?.totalRevenueCents || 0)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">{totalInvoices} invoices</p>
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Pending Receivables</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-foreground">
                  {amountLabel(currencyCode, summary?.pendingRevenueCents || 0)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {filteredPayments.filter((row) => row.payment.status.toLowerCase() === 'pending').length} pending invoices
                </p>
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Overdue Receivables</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-rose-800 dark:text-rose-300">
                  {amountLabel(currencyCode, receivablesAnalytics.overdueAmountCents)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {receivablesAnalytics.overdueCount} overdue invoices
                </p>
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Expenses</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-foreground">
                  {amountLabel(currencyCode, summary?.totalExpenseCents || 0)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {nonCancelledExpenses.length} active expenses
                </p>
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Net Profit</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-foreground">
                  {amountLabel(currencyCode, summary?.netProfitCents || 0)}
                </p>
                <p className="text-xs text-muted-foreground mt-1">Paid revenue minus expenses</p>
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-sm text-muted-foreground">Collection Rate</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold text-foreground">{collectionRate.toFixed(1)}%</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Avg invoice {amountLabel(currencyCode, averageInvoiceCents)}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-foreground">Receivables Aging (Pending)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Current (not overdue)</span>
                  <span>{amountLabel(currencyCode, receivablesAnalytics.currentCents)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>1-30 days overdue</span>
                  <span>{amountLabel(currencyCode, receivablesAnalytics.d1To30Cents)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>31-60 days overdue</span>
                  <span>{amountLabel(currencyCode, receivablesAnalytics.d31To60Cents)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>61-90 days overdue</span>
                  <span>{amountLabel(currencyCode, receivablesAnalytics.d61To90Cents)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>90+ days overdue</span>
                  <span>{amountLabel(currencyCode, receivablesAnalytics.d90PlusCents)}</span>
                </div>
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-foreground">Payment Method Mix</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {paymentMethodBreakdown.length ? (
                  paymentMethodBreakdown.map((row) => (
                    <div key={row.method} className="flex justify-between text-muted-foreground">
                      <span className="capitalize">{row.method.replaceAll('_', ' ')}</span>
                      <span>{amountLabel(currencyCode, row.totalCents)}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">No payment data for selected filters.</p>
                )}
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-foreground">Top Customers (Revenue)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {topCustomers.length ? (
                  topCustomers.map((row) => (
                    <div key={row.customerName} className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-foreground font-medium">{row.customerName}</p>
                        <p className="text-muted-foreground text-xs">
                          {row.invoiceCount} invoices • pending{' '}
                          {amountLabel(currencyCode, row.pendingRevenueCents)}
                        </p>
                      </div>
                      <p className="text-foreground">{amountLabel(currencyCode, row.totalRevenueCents)}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">No customer revenue data for selected filters.</p>
                )}
              </CardContent>
            </Card>

            <Card className="glass-panel border-border">
              <CardHeader>
                <CardTitle className="text-foreground">Expense Breakdown by Category</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {expenseByCategory.length ? (
                  expenseByCategory.slice(0, 8).map((row) => (
                    <div key={row.category} className="flex justify-between text-muted-foreground">
                      <span className="capitalize">{row.category}</span>
                      <span>{amountLabel(currencyCode, row.totalCents)}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground">No expense category data for selected filters.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground">Monthly Cashflow Trend</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {summary?.trend.length ? (
                summary.trend.map((point) => (
                  <div key={point.month} className="space-y-1">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{point.month}</span>
                      <span>
                        Revenue {amountLabel(currencyCode, point.revenueCents)} | Expense{' '}
                        {amountLabel(currencyCode, point.expenseCents)} | Net{' '}
                        {amountLabel(currencyCode, point.netProfitCents)}
                      </span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden flex">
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
                <p className="text-sm text-muted-foreground">No trend data for current filters.</p>
              )}
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground">Invoices & Payments</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Booking</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Issued</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPayments.length ? (
                    filteredPayments.map((row) => {
                      const dueDate = getInvoiceDueDate(row.payment.createdAt);
                      const isOverdue =
                        row.payment.status.toLowerCase() === 'pending' && dueDate < new Date();
                      const linkedBooking = bookingsById.get(row.payment.bookingId);

                      return (
                        <TableRow key={row.payment.id}>
                          <TableCell className="font-mono text-xs">
                            {getInvoiceNumber(row.payment)}
                          </TableCell>
                          <TableCell>{row.customer?.name || 'Unknown customer'}</TableCell>
                          <TableCell>
                            #{row.payment.bookingId}
                            {linkedBooking ? ` • ${getBookingDisplayName(linkedBooking)}` : ''}
                          </TableCell>
                          <TableCell>{amountLabel(currencyCode, row.payment.amount)}</TableCell>
                          <TableCell className="capitalize">
                            {(row.payment.method || 'n/a').replaceAll('_', ' ')}
                          </TableCell>
                          <TableCell>
                            <Badge variant={getStatusVariant(row.payment.status)}>
                              {row.payment.status}
                            </Badge>
                          </TableCell>
                          <TableCell>{toDate(row.payment.createdAt).toLocaleDateString()}</TableCell>
                          <TableCell className={isOverdue ? 'text-rose-800 dark:text-rose-300' : ''}>
                            {dueDate.toLocaleDateString()}
                            {isOverdue ? ' (overdue)' : ''}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSelectedInvoice(row);
                                  setInvoiceViewOpen(true);
                                }}
                              >
                                <FileText className="h-4 w-4 mr-1" />
                                View
                              </Button>
                              {canEdit && row.payment.status.toLowerCase() === 'pending' ? (
                                <Button size="sm" onClick={() => markInvoicePaid(row)}>
                                  Mark Paid
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center text-muted-foreground">
                        No invoices found for selected filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-foreground">Unified Ledger</CardTitle>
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
                        <TableCell>{toDate(entry.entryDate).toLocaleString()}</TableCell>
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
                            entry.direction === 'in' ? 'text-emerald-800 dark:text-emerald-400' : 'text-rose-800 dark:text-rose-400'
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

      <Dialog open={invoiceViewOpen} onOpenChange={setInvoiceViewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Invoice Details</DialogTitle>
          </DialogHeader>

          {selectedInvoice ? (
            <div className="space-y-4">
              <div className="rounded-lg border p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground">Invoice</p>
                    <p className="text-xl font-semibold">{getInvoiceNumber(selectedInvoice.payment)}</p>
                  </div>
                  <Badge variant={getStatusVariant(selectedInvoice.payment.status)}>
                    {selectedInvoice.payment.status.toUpperCase()}
                  </Badge>
                </div>

                <div className="grid md:grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-muted-foreground">Customer</p>
                    <p className="font-medium">{selectedInvoice.customer?.name || 'Unknown customer'}</p>
                    <p className="text-muted-foreground">{selectedInvoice.customer?.email || '-'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Booking</p>
                    <p className="font-medium">#{selectedInvoice.payment.bookingId}</p>
                    <p className="text-muted-foreground">
                      {bookingsById.get(selectedInvoice.payment.bookingId)
                        ? getBookingDisplayName(bookingsById.get(selectedInvoice.payment.bookingId) as BookingOption)
                        : 'Booking'}
                    </p>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-3 text-sm border-t pt-3">
                  <div>
                    <p className="text-muted-foreground">Issue Date</p>
                    <p>{toDate(selectedInvoice.payment.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Due Date</p>
                    <p>{getInvoiceDueDate(selectedInvoice.payment.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Payment Method</p>
                    <p className="capitalize">
                      {(selectedInvoice.payment.method || 'n/a').replaceAll('_', ' ')}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Paid Date</p>
                    <p>
                      {selectedInvoice.payment.paidAt
                        ? toDate(selectedInvoice.payment.paidAt).toLocaleDateString()
                        : '-'}
                    </p>
                  </div>
                </div>

                <div className="border-t pt-3 flex justify-between items-center">
                  <p className="text-muted-foreground">Total</p>
                  <p className="text-xl font-semibold">
                    {amountLabel(currencyCode, selectedInvoice.payment.amount)}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
