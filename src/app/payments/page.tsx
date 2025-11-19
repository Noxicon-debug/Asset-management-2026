"use client";

import { useEffect, useState } from 'react';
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
    itemId: number;
  };
  customer: {
    name: string;
  } | null;
  item: {
    name: string;
    price: number;
  } | null;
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

  useEffect(() => {
    if (session?.user) {
      fetchData();
    }
  }, [session]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [paymentsRes, bookingsRes] = await Promise.all([
        fetch('/api/payments'),
        fetch('/api/bookings'),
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
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.bookingId || !formData.amount) {
      toast.error('Please fill in all required fields');
      return;
    }

    try {
      const booking = bookings.find((b) => b.booking.id === parseInt(formData.bookingId));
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
      fetchData();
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
      fetchData();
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
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!session?.user) return null;

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center gap-4 mb-6">
          <Link href="/dashboard">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          </Link>
          <div className="flex-1">
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <DollarSign className="h-8 w-8" />
              Payments & Invoicing
            </h1>
            <p className="text-muted-foreground mt-1">
              Track payments and manage invoices
            </p>
          </div>
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                Create Invoice
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New Invoice</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="booking">Booking *</Label>
                  <select
                    id="booking"
                    value={formData.bookingId}
                    onChange={(e) => {
                      const booking = bookings.find(b => b.booking.id === parseInt(e.target.value));
                      setFormData({
                        ...formData,
                        bookingId: e.target.value,
                        amount: booking?.item ? (booking.item.price / 100).toString() : '',
                      });
                    }}
                    className="w-full h-10 px-3 rounded-md border border-input bg-background"
                    required
                  >
                    <option value="">Select a booking</option>
                    {bookings.map((booking) => (
                      <option key={booking.booking.id} value={booking.booking.id}>
                        {booking.customer?.name} - {booking.item?.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="amount">Amount ($) *</Label>
                  <Input
                    id="amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="method">Payment Method</Label>
                  <select
                    id="method"
                    value={formData.method}
                    onChange={(e) => setFormData({ ...formData, method: e.target.value })}
                    className="w-full h-10 px-3 rounded-md border border-input bg-background"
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
                  >
                    Cancel
                  </Button>
                  <Button type="submit">Create Invoice</Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total Revenue
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                ${(totalRevenue / 100).toFixed(2)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Pending Payments
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                ${(pendingRevenue / 100).toFixed(2)}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Total Invoices
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{payments.length}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Payment History ({sortedPayments.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-4">
                {[...Array(5)].map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : sortedPayments.length === 0 ? (
              <div className="text-center py-12">
                <Receipt className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">No payments yet</h3>
                <p className="text-muted-foreground">
                  Create your first invoice to get started
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedPayments.map(({ payment, customer }) => (
                      <TableRow key={payment.id}>
                        <TableCell className="font-mono text-sm">
                          {payment.invoiceNumber}
                        </TableCell>
                        <TableCell className="font-medium">
                          {customer?.name || 'Unknown'}
                        </TableCell>
                        <TableCell className="font-semibold">
                          ${(payment.amount / 100).toFixed(2)}
                        </TableCell>
                        <TableCell className="capitalize">
                          {payment.method || '-'}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getStatusColor(payment.status)}>
                            {payment.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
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
                            >
                              <FileText className="h-4 w-4 mr-1" />
                              View
                            </Button>
                            {payment.status === 'pending' && (
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => handleMarkAsPaid(payment.id)}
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

      {/* Invoice View Dialog */}
      <Dialog open={showInvoiceDialog} onOpenChange={setShowInvoiceDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Invoice Details</DialogTitle>
          </DialogHeader>
          {selectedInvoice && (
            <div className="space-y-4">
              <div className="border rounded-lg p-6 bg-muted/50">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-2xl font-bold">INVOICE</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      #{selectedInvoice.payment.invoiceNumber}
                    </p>
                  </div>
                  <Badge variant={getStatusColor(selectedInvoice.payment.status)} className="text-sm">
                    {selectedInvoice.payment.status.toUpperCase()}
                  </Badge>
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Bill To</p>
                    <p className="font-semibold">{selectedInvoice.customer?.name}</p>
                    <p className="text-sm">{selectedInvoice.customer?.email}</p>
                  </div>
                  <div className="border-t pt-4">
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">Amount:</span>
                      <span className="font-semibold">
                        ${(selectedInvoice.payment.amount / 100).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">Payment Method:</span>
                      <span className="capitalize">{selectedInvoice.payment.method || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between py-2">
                      <span className="text-muted-foreground">Issue Date:</span>
                      <span>
                        {new Date(selectedInvoice.payment.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    {selectedInvoice.payment.paidAt && (
                      <div className="flex justify-between py-2">
                        <span className="text-muted-foreground">Paid Date:</span>
                        <span>
                          {new Date(selectedInvoice.payment.paidAt).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="border-t pt-4">
                    <div className="flex justify-between text-lg font-bold">
                      <span>Total:</span>
                      <span>${(selectedInvoice.payment.amount / 100).toFixed(2)}</span>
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
