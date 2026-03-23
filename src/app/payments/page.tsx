"use client";

import { useCallback, useEffect, useState } from 'react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { DollarSign, Plus, Receipt, FileText, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';

interface Payment {
  payment: {
    id: number;
    bookingId: number;
    customerId: number;
    amount: number;
    status: string;
    method: string | null;
    transactionId: string | null;
    invoiceNumber: string | null;
    paidAt: Date | null;
    createdAt: Date;
  };
  booking: {
    id: number;
    itemId: number;
    startDate: Date;
    endDate: Date;
  } | null;
  customer: {
    id: number;
    name: string;
    email: string;
  } | null;
}

interface Booking {
  booking: {
    id: number;
    customerId: number;
    itemId: number | null;
    packageId?: number | null;
    targetType?: 'asset' | 'package';
  };
  customer: {
    name: string;
  } | null;
  item: {
    name: string;
    price: number;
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
}

export default function PaymentsPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showInvoiceDialog, setShowInvoiceDialog] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Payment | null>(null);
  const [formData, setFormData] = useState({
    bookingId: '',
    amount: '',
    method: 'cash',
  });

  useEffect(() => {
    if (!isPending && !session?.user) {
      router.push('/login');
    }
  }, [session, isPending, router]);

  const fetchData = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) {
        setLoading(true);
      }
      const [paymentsRes, bookingsRes] = await Promise.all([
        fetch('/api/payments', { cache: 'no-store' }),
        fetch('/api/bookings', { cache: 'no-store' }),
      ]);

      if (!paymentsRes.ok || !bookingsRes.ok) {
        throw new Error('Failed to fetch data');
      }

      const [paymentsData, bookingsData] = await Promise.all([
        paymentsRes.json(),
        bookingsRes.json(),
      ]);

      setPayments(paymentsData);
      setBookings(bookingsData.filter((b: Booking) => b.booking.id));
    } catch (error) {
      toast.error('Failed to load data');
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
      void fetchData(false);
    };

    void fetchData(true);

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
  }, [session, fetchData]);

  const getBookingDisplayName = (booking: Booking) => {
    if (booking.target?.type === 'package') {
      return booking.target.package?.name || booking.package?.name || 'Package';
    }
    if (booking.target?.type === 'asset') {
      return booking.target.item?.name || booking.item?.name || 'Asset';
    }
    return booking.item?.name || booking.package?.name || 'Booking';
  };

  const getBookingSuggestedAmount = (booking: Booking | undefined) => {
    if (!booking) return '';
    const priceCents =
      booking.item?.price ??
      (booking.target?.type === 'asset' ? booking.target.item?.price || null : null);
    return typeof priceCents === 'number' ? (priceCents / 100).toString() : '';
  };

  const getInvoiceNumber = (payment: Payment['payment']) =>
    payment.invoiceNumber || `INV-${String(payment.id).padStart(6, '0')}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.bookingId || !formData.amount) {
      toast.error('Please fill in all required fields');
      return;
    }

    try {
      const booking = bookings.find((b) => b.booking.id === parseInt(formData.bookingId, 10));
      if (!booking) throw new Error('Booking not found');

      const response = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: parseInt(formData.bookingId),
          customerId: booking.booking.customerId,
          amount: parseFloat(formData.amount),
          method: formData.method,
        }),
      });

      if (!response.ok) throw new Error('Failed to create payment');

      toast.success('Invoice created successfully');
      setShowAddDialog(false);
      resetForm();
      void fetchData(false);
    } catch (error) {
      toast.error('Failed to create payment');
      console.error(error);
    }
  };

  const handleMarkAsPaid = async (paymentId: number) => {
    try {
      const response = await fetch(`/api/payments/${paymentId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'paid',
        }),
      });

      if (!response.ok) throw new Error('Failed to update payment');

      toast.success('Payment marked as paid');
      void fetchData(false);
    } catch (error) {
      toast.error('Failed to update payment');
      console.error(error);
    }
  };

  const resetForm = () => {
    setFormData({
      bookingId: '',
      amount: '',
      method: 'cash',
    });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'paid':
        return 'default';
      case 'pending':
        return 'secondary';
      case 'failed':
        return 'destructive';
      case 'refunded':
        return 'outline';
      default:
        return 'secondary';
    }
  };

  const sortedPayments = [...payments].sort((a, b) => {
    return new Date(b.payment.createdAt).getTime() - new Date(a.payment.createdAt).getTime();
  });

  const totalRevenue = payments
    .filter((p) => p.payment.status === 'paid')
    .reduce((sum, p) => sum + p.payment.amount, 0);

  const pendingRevenue = payments
    .filter((p) => p.payment.status === 'pending')
    .reduce((sum, p) => sum + p.payment.amount, 0);

  if (isPending) {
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
      <div className="relative z-10 p-4 md:p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-4 mb-6">
            <Link href="/dashboard">
              <Button variant="ghost" size="icon" className="border-white/20 text-white hover:bg-white/10">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="flex-1">
              <h1 className="text-3xl font-bold flex items-center gap-2 text-white">
                <DollarSign className="h-8 w-8 text-[var(--ms5-green)]" />
                Payments & Invoicing
              </h1>
              <p className="text-white/70 mt-1">
                Track payments and manage invoices
              </p>
            </div>
            <Link href="/finance">
              <Button variant="outline" className="border-white/20 text-white hover:bg-white/10">
                Open Finance
              </Button>
            </Link>
            <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
              <DialogTrigger asChild>
                <Button className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white">
                  <Plus className="h-4 w-4 mr-2" />
                  Create Invoice
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-black/95 border-white/20 text-white">
                <DialogHeader>
                  <DialogTitle className="text-white">Create New Invoice</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <Label htmlFor="booking" className="text-white">Booking *</Label>
                    <select
                      id="booking"
                      value={formData.bookingId}
                      onChange={(e) => {
                        const booking = bookings.find(
                          (b) => b.booking.id === parseInt(e.target.value, 10)
                        );
                        setFormData({
                          ...formData,
                          bookingId: e.target.value,
                          amount: getBookingSuggestedAmount(booking),
                        });
                      }}
                      className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                      required
                    >
                      <option value="">Select a booking</option>
                      {bookings.map((booking) => (
                        <option key={booking.booking.id} value={booking.booking.id}>
                          {booking.customer?.name || 'Unknown Customer'} -{' '}
                          {getBookingDisplayName(booking)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="amount" className="text-white">Amount ($) *</Label>
                    <Input
                      id="amount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={formData.amount}
                      onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                      required
                      className="bg-white/10 border-white/20 text-white"
                    />
                  </div>
                  <div>
                    <Label htmlFor="method" className="text-white">Payment Method</Label>
                    <select
                      id="method"
                      value={formData.method}
                      onChange={(e) => setFormData({ ...formData, method: e.target.value })}
                      className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                    >
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="bank_transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div className="flex justify-end gap-2 pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setShowAddDialog(false);
                        resetForm();
                      }}
                      className="border-white/20 text-white hover:bg-white/10"
                    >
                      Cancel
                    </Button>
                    <Button type="submit" className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white">Create Invoice</Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader>
                <CardTitle className="text-sm font-medium text-white/80">
                  Total Revenue
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">
                  ${(totalRevenue / 100).toFixed(2)}
                </div>
              </CardContent>
            </Card>
            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader>
                <CardTitle className="text-sm font-medium text-white/80">
                  Pending Payments
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">
                  ${(pendingRevenue / 100).toFixed(2)}
                </div>
              </CardContent>
            </Card>
            <Card className="bg-black/40 backdrop-blur-md border-white/10">
              <CardHeader>
                <CardTitle className="text-sm font-medium text-white/80">
                  Total Invoices
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-white">{payments.length}</div>
              </CardContent>
            </Card>
          </div>

          <Card className="bg-black/40 backdrop-blur-md border-white/10">
            <CardHeader>
              <CardTitle className="text-white">Payment History ({sortedPayments.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-16 w-full bg-white/10" />
                  ))}
                </div>
              ) : sortedPayments.length === 0 ? (
                <div className="text-center py-12">
                  <Receipt className="h-12 w-12 text-[var(--ms5-green)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2 text-white">No payments yet</h3>
                  <p className="text-white/70">
                    Create your first invoice to get started
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10">
                        <TableHead className="text-white/80">Invoice #</TableHead>
                        <TableHead className="text-white/80">Customer</TableHead>
                        <TableHead className="text-white/80">Amount</TableHead>
                        <TableHead className="text-white/80">Method</TableHead>
                        <TableHead className="text-white/80">Status</TableHead>
                        <TableHead className="text-white/80">Date</TableHead>
                        <TableHead className="text-right text-white/80">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedPayments.map(({ payment, customer }) => (
                        <TableRow key={payment.id} className="border-white/10">
                          <TableCell className="font-mono text-sm text-white">
                            {getInvoiceNumber(payment)}
                          </TableCell>
                          <TableCell className="font-medium text-white">
                            {customer?.name || 'Unknown'}
                          </TableCell>
                          <TableCell className="font-semibold text-white">
                            ${(payment.amount / 100).toFixed(2)}
                          </TableCell>
                          <TableCell className="capitalize text-white/80">
                            {payment.method || '-'}
                          </TableCell>
                          <TableCell>
                            <Badge variant={getStatusColor(payment.status)}>
                              {payment.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-white/80">
                            {new Date(payment.createdAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedInvoice({ payment, customer, booking: null });
                                  setShowInvoiceDialog(true);
                                }}
                                className="border-white/20 text-white hover:bg-white/10"
                              >
                                <FileText className="h-4 w-4 mr-1" />
                                View
                              </Button>
                              {payment.status === 'pending' && (
                                <Button
                                  variant="default"
                                  size="sm"
                                  onClick={() => handleMarkAsPaid(payment.id)}
                                  className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white"
                                >
                                  Mark Paid
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Invoice View Dialog */}
      <Dialog open={showInvoiceDialog} onOpenChange={setShowInvoiceDialog}>
        <DialogContent className="max-w-2xl bg-black/95 border-white/20 text-white">
          <DialogHeader>
            <DialogTitle className="text-white">Invoice Details</DialogTitle>
          </DialogHeader>
          {selectedInvoice && (
            <div className="space-y-4">
              <div className="border border-white/20 rounded-lg p-6 bg-white/5">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-2xl font-bold text-white">INVOICE</h3>
                    <p className="text-sm text-white/70 mt-1">
                      #{getInvoiceNumber(selectedInvoice.payment)}
                    </p>
                  </div>
                  <Badge variant={getStatusColor(selectedInvoice.payment.status)} className="text-sm">
                    {selectedInvoice.payment.status.toUpperCase()}
                  </Badge>
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-sm text-white/70">Bill To</p>
                    <p className="font-semibold text-white">{selectedInvoice.customer?.name}</p>
                    <p className="text-sm text-white/80">{selectedInvoice.customer?.email}</p>
                  </div>
                  <div className="border-t border-white/20 pt-4">
                    <div className="flex justify-between py-2">
                      <span className="text-white/70">Amount:</span>
                      <span className="font-semibold text-white">
                        ${(selectedInvoice.payment.amount / 100).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-white/70">Payment Method:</span>
                      <span className="capitalize text-white">{selectedInvoice.payment.method || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-white/70">Issue Date:</span>
                      <span className="text-white">
                        {new Date(selectedInvoice.payment.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {selectedInvoice.payment.paidAt && (
                      <div className="flex justify-between py-2">
                        <span className="text-white/70">Paid Date:</span>
                        <span className="text-white">
                          {new Date(selectedInvoice.payment.paidAt).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="border-t border-white/20 pt-4">
                    <div className="flex justify-between text-lg font-bold">
                      <span className="text-white">Total:</span>
                      <span className="text-white">${(selectedInvoice.payment.amount / 100).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
