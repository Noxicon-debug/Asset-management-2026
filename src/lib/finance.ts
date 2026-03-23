import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { appSettings, bookings, customers, financeExpenses, payments, projects } from '@/db/schema';

const SETTINGS_ID = 1;
const DEFAULT_FINANCE_CURRENCY = 'PGK';

export type FinanceCurrencyCode = string;
export type FinanceSourceType = 'payment' | 'expense';
export type FinanceDirection = 'in' | 'out';

export type FinanceLedgerEntry = {
  id: string;
  sourceType: FinanceSourceType;
  sourceId: number;
  direction: FinanceDirection;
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

export type FinanceSummary = {
  currencyCode: FinanceCurrencyCode;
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

export type FinanceLedgerFilters = {
  from: Date | null;
  to: Date | null;
  sourceType: 'all' | FinanceSourceType;
  status: string | null;
  category: string | null;
  bookingId: number | null;
  projectId: number | null;
  page: number;
  pageSize: number;
};

const parseDate = (value: string | null): Date | null => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
};

const parseOptionalInt = (value: string | null): number | null => {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
};

const normalizeStatus = (value: string | null) => {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
};

const normalizeCategory = (value: string | null) => {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export const parseFinanceFilters = (searchParams: URLSearchParams): FinanceLedgerFilters => {
  const sourceTypeRaw = searchParams.get('type') || searchParams.get('sourceType');
  const sourceType: FinanceLedgerFilters['sourceType'] =
    sourceTypeRaw === 'payment' || sourceTypeRaw === 'expense' ? sourceTypeRaw : 'all';

  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const pageSize = Math.max(1, Math.min(200, Number(searchParams.get('pageSize') || 50)));

  return {
    from: parseDate(searchParams.get('from')),
    to: parseDate(searchParams.get('to')),
    sourceType,
    status: normalizeStatus(searchParams.get('status')),
    category: normalizeCategory(searchParams.get('category')),
    bookingId: parseOptionalInt(searchParams.get('bookingId')),
    projectId: parseOptionalInt(searchParams.get('projectId')),
    page,
    pageSize,
  };
};

const getCurrencyCode = async () => {
  const [settings] = await db
    .select({ financeCurrencyCode: appSettings.financeCurrencyCode })
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID))
    .limit(1);
  const value = settings?.financeCurrencyCode?.trim().toUpperCase() || '';
  return /^[A-Z]{3}$/.test(value) ? value : DEFAULT_FINANCE_CURRENCY;
};

const buildPaymentConditions = (filters: FinanceLedgerFilters) => {
  const conditions = [];

  if (filters.from) {
    conditions.push(sql`coalesce(${payments.paidAt}, ${payments.createdAt}) >= ${filters.from}`);
  }
  if (filters.to) {
    conditions.push(sql`coalesce(${payments.paidAt}, ${payments.createdAt}) <= ${filters.to}`);
  }
  if (filters.bookingId) {
    conditions.push(eq(payments.bookingId, filters.bookingId));
  }
  if (filters.projectId) {
    conditions.push(eq(projects.id, filters.projectId));
  }
  if (filters.status) {
    conditions.push(eq(sql`lower(${payments.status})`, filters.status));
  }

  return conditions;
};

const buildExpenseConditions = (filters: FinanceLedgerFilters) => {
  const conditions = [];

  if (filters.from) {
    conditions.push(gte(financeExpenses.entryDate, filters.from));
  }
  if (filters.to) {
    conditions.push(lte(financeExpenses.entryDate, filters.to));
  }
  if (filters.bookingId) {
    conditions.push(eq(financeExpenses.bookingId, filters.bookingId));
  }
  if (filters.projectId) {
    conditions.push(eq(financeExpenses.projectId, filters.projectId));
  }
  if (filters.status) {
    conditions.push(eq(sql`lower(${financeExpenses.status})`, filters.status));
  }
  if (filters.category) {
    conditions.push(eq(sql`lower(${financeExpenses.category})`, filters.category.toLowerCase()));
  }

  return conditions;
};

const monthKey = (dateInput: Date | string) => {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

export const getFinanceSummary = async (filters: FinanceLedgerFilters): Promise<FinanceSummary> => {
  const [currencyCode, paymentRows, expenseRows] = await Promise.all([
    getCurrencyCode(),
    db
      .select({
        id: payments.id,
        amount: payments.amount,
        status: payments.status,
        createdAt: payments.createdAt,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .leftJoin(projects, eq(projects.bookingId, payments.bookingId))
      .where(
        buildPaymentConditions(filters).length > 0
          ? and(...buildPaymentConditions(filters))
          : undefined
      ),
    db
      .select({
        id: financeExpenses.id,
        amountCents: financeExpenses.amountCents,
        status: financeExpenses.status,
        entryDate: financeExpenses.entryDate,
      })
      .from(financeExpenses)
      .where(
        buildExpenseConditions(filters).length > 0
          ? and(...buildExpenseConditions(filters))
          : undefined
      ),
  ]);

  let paidRevenueCents = 0;
  let pendingRevenueCents = 0;
  for (const payment of paymentRows) {
    const status = (payment.status || '').toLowerCase();
    if (status === 'paid') {
      paidRevenueCents += payment.amount;
    } else if (status === 'pending') {
      pendingRevenueCents += payment.amount;
    }
  }

  let totalExpenseCents = 0;
  for (const expense of expenseRows) {
    if ((expense.status || '').toLowerCase() === 'cancelled') continue;
    totalExpenseCents += expense.amountCents;
  }

  const trendMap = new Map<string, { revenueCents: number; expenseCents: number }>();
  for (const payment of paymentRows) {
    const status = (payment.status || '').toLowerCase();
    if (status !== 'paid' && status !== 'pending') continue;
    const key = monthKey(payment.paidAt || payment.createdAt);
    const existing = trendMap.get(key) || { revenueCents: 0, expenseCents: 0 };
    existing.revenueCents += payment.amount;
    trendMap.set(key, existing);
  }
  for (const expense of expenseRows) {
    if ((expense.status || '').toLowerCase() === 'cancelled') continue;
    const key = monthKey(expense.entryDate);
    const existing = trendMap.get(key) || { revenueCents: 0, expenseCents: 0 };
    existing.expenseCents += expense.amountCents;
    trendMap.set(key, existing);
  }

  const trend = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, totals]) => ({
      month,
      revenueCents: totals.revenueCents,
      expenseCents: totals.expenseCents,
      netProfitCents: totals.revenueCents - totals.expenseCents,
    }));

  return {
    currencyCode,
    totalRevenueCents: paidRevenueCents + pendingRevenueCents,
    paidRevenueCents,
    pendingRevenueCents,
    totalExpenseCents,
    netProfitCents: paidRevenueCents - totalExpenseCents,
    trend,
  };
};

export const getFinanceLedger = async (filters: FinanceLedgerFilters) => {
  const [currencyCode, paymentRows, expenseRows] = await Promise.all([
    getCurrencyCode(),
    filters.sourceType === 'expense'
      ? Promise.resolve([])
      : db
          .select({
            id: payments.id,
            amount: payments.amount,
            status: payments.status,
            createdAt: payments.createdAt,
            paidAt: payments.paidAt,
            bookingId: payments.bookingId,
            customerName: customers.name,
            invoiceNumber: payments.invoiceNumber,
            projectId: projects.id,
          })
          .from(payments)
          .leftJoin(customers, eq(customers.id, payments.customerId))
          .leftJoin(projects, eq(projects.bookingId, payments.bookingId))
          .where(
            buildPaymentConditions(filters).length > 0
              ? and(...buildPaymentConditions(filters))
              : undefined
          )
          .orderBy(desc(payments.createdAt)),
    filters.sourceType === 'payment'
      ? Promise.resolve([])
      : db
          .select({
            id: financeExpenses.id,
            entryDate: financeExpenses.entryDate,
            amountCents: financeExpenses.amountCents,
            status: financeExpenses.status,
            category: financeExpenses.category,
            vendor: financeExpenses.vendor,
            description: financeExpenses.description,
            bookingId: financeExpenses.bookingId,
            projectId: financeExpenses.projectId,
            customerName: customers.name,
          })
          .from(financeExpenses)
          .leftJoin(bookings, eq(bookings.id, financeExpenses.bookingId))
          .leftJoin(customers, eq(customers.id, bookings.customerId))
          .where(
            buildExpenseConditions(filters).length > 0
              ? and(...buildExpenseConditions(filters))
              : undefined
          )
          .orderBy(desc(financeExpenses.entryDate)),
  ]);

  const paymentEntries: FinanceLedgerEntry[] = paymentRows.map((payment) => ({
    id: `payment-${payment.id}`,
    sourceType: 'payment',
    sourceId: payment.id,
    direction: 'in',
    entryDate: (payment.paidAt || payment.createdAt).toISOString(),
    amountCents: payment.amount,
    status: payment.status,
    category: null,
    vendor: null,
    description: payment.invoiceNumber || `Payment #${payment.id}`,
    bookingId: payment.bookingId,
    projectId: payment.projectId || null,
    customerName: payment.customerName || null,
    invoiceNumber: payment.invoiceNumber || null,
  }));

  const expenseEntries: FinanceLedgerEntry[] = expenseRows.map((expense) => ({
    id: `expense-${expense.id}`,
    sourceType: 'expense',
    sourceId: expense.id,
    direction: 'out',
    entryDate: expense.entryDate.toISOString(),
    amountCents: expense.amountCents,
    status: expense.status,
    category: expense.category,
    vendor: expense.vendor || null,
    description: expense.description || null,
    bookingId: expense.bookingId || null,
    projectId: expense.projectId || null,
    customerName: expense.customerName || null,
    invoiceNumber: null,
  }));

  const allEntries = [...paymentEntries, ...expenseEntries].sort(
    (a, b) => +new Date(b.entryDate) - +new Date(a.entryDate)
  );

  const total = allEntries.length;
  const start = (filters.page - 1) * filters.pageSize;
  const entries = allEntries.slice(start, start + filters.pageSize);

  return {
    currencyCode,
    total,
    page: filters.page,
    pageSize: filters.pageSize,
    entries,
  };
};
