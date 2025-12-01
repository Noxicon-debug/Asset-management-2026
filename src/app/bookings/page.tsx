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
import { Calendar, Plus, LogIn, LogOut, X, ArrowLeft, CalendarDays } from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';

interface Booking {
  booking: {
    id: number;
    customerId: number;
    itemId: number;
    startDate: Date;
    endDate: Date;
    status: string;
    notes: string | null;
    checkedInAt: Date | null;
    checkedOutAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
  customer: {
    id: number;
    name: string;
    email: string;
  } | null;
  item: {
    id: number;
    name: string;
    category: string | null;
  } | null;
}

interface Customer {
  id: number;
  name: string;
  email: string;
}

interface InventoryItem {
  id: number;
  name: string;
  available: number;
}

export default function BookingsPage() {
  const { data: session, isPending } = useSession();
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [formData, setFormData] = useState({
    customerId: '',
    itemId: '',
    startDate: '',
    endDate: '',
    notes: '',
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
      const [bookingsRes, customersRes, itemsRes] = await Promise.all([
        fetch('/api/bookings'),
        fetch('/api/customers'),
        fetch('/api/inventory'),
      ]);

      if (!bookingsRes.ok || !customersRes.ok || !itemsRes.ok) {
        throw new Error('Failed to fetch data');
      }

      const [bookingsData, customersData, itemsData] = await Promise.all([
        bookingsRes.json(),
        customersRes.json(),
        itemsRes.json(),
      ]);

      setBookings(bookingsData);
      setCustomers(customersData);
      setItems(itemsData);
    } catch (error) {
      toast.error('Failed to load data');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.customerId || !formData.itemId || !formData.startDate || !formData.endDate) {
      toast.error('Please fill in all required fields');
      return;
    }

    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: parseInt(formData.customerId),
          itemId: parseInt(formData.itemId),
          startDate: formData.startDate,
          endDate: formData.endDate,
          notes: formData.notes,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 409) {
          toast.error('Item is already booked for this time period');
        } else {
          throw new Error(data.error || 'Failed to create booking');
        }
        return;
      }

      toast.success('Booking created successfully');
      setShowAddDialog(false);
      resetForm();
      fetchData();
    } catch (error) {
      toast.error('Failed to create booking');
      console.error(error);
    }
  };

  const handleCheckIn = async (bookingId: number) => {
    try {
      const response = await fetch(`/api/bookings/${bookingId}/checkin`, {
        method: 'POST',
      });

      if (!response.ok) throw new Error('Failed to check in');

      toast.success('Checked in successfully');
      fetchData();
    } catch (error) {
      toast.error('Failed to check in');
      console.error(error);
    }
  };

  const handleCheckOut = async (bookingId: number) => {
    try {
      const response = await fetch(`/api/bookings/${bookingId}/checkout`, {
        method: 'POST',
      });

      if (!response.ok) throw new Error('Failed to check out');

      toast.success('Checked out successfully');
      fetchData();
    } catch (error) {
      toast.error('Failed to check out');
      console.error(error);
    }
  };

  const handleCancel = async (bookingId: number) => {
    if (!confirm('Are you sure you want to cancel this booking?')) return;

    try {
      const response = await fetch(`/api/bookings/${bookingId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      });

      if (!response.ok) throw new Error('Failed to cancel booking');

      toast.success('Booking cancelled successfully');
      fetchData();
    } catch (error) {
      toast.error('Failed to cancel booking');
      console.error(error);
    }
  };

  const resetForm = () => {
    setFormData({
      customerId: '',
      itemId: '',
      startDate: '',
      endDate: '',
      notes: '',
    });
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'confirmed':
        return 'default';
      case 'checked-in':
        return 'secondary';
      case 'checked-out':
        return 'outline';
      case 'cancelled':
        return 'destructive';
      default:
        return 'default';
    }
  };

  const sortedBookings = [...bookings].sort((a, b) => {
    return new Date(b.booking.createdAt).getTime() - new Date(a.booking.createdAt).getTime();
  });

  if (isPending) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[var(--ms5-green)] to-black">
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
        background: 'linear-gradient(to bottom, var(--ms5-green), black)',
      }}
    >
      {/* Tribe Background Image */}
      <div 
        className="absolute inset-0 opacity-10 pointer-events-none"
        style={{
          backgroundImage: 'url(https://slelguoygbfzlpylpxfs.supabase.co/storage/v1/object/public/project-uploads/aa6e5bbc-bf9a-476a-9b40-5d6c141eb28d/generated_images/silhouette-of-a-tribal-group-of-people-s-c9815e9f-20251119052901.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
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
                <CalendarDays className="h-8 w-8 text-[var(--ms5-green)]" />
                Booking Management
              </h1>
              <p className="text-white/70 mt-1">
                Manage reservations and prevent double-bookings
              </p>
            </div>
            <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
              <DialogTrigger asChild>
                <Button className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white">
                  <Plus className="h-4 w-4 mr-2" />
                  New Booking
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl bg-black/95 border-white/20 text-white">
                <DialogHeader>
                  <DialogTitle className="text-white">Create New Booking</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2">
                      <Label htmlFor="customer" className="text-white">Customer *</Label>
                      <select
                        id="customer"
                        value={formData.customerId}
                        onChange={(e) => setFormData({ ...formData, customerId: e.target.value })}
                        className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                        required
                      >
                        <option value="">Select a customer</option>
                        {customers.map((customer) => (
                          <option key={customer.id} value={customer.id}>
                            {customer.name} ({customer.email})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2">
                      <Label htmlFor="item" className="text-white">Item *</Label>
                      <select
                        id="item"
                        value={formData.itemId}
                        onChange={(e) => setFormData({ ...formData, itemId: e.target.value })}
                        className="w-full h-10 px-3 rounded-md border border-white/20 bg-white/10 text-white"
                        required
                      >
                        <option value="">Select an item</option>
                        {items
                          .filter((item) => item.available > 0)
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} (Available: {item.available})
                            </option>
                          ))}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="startDate" className="text-white">Start Date & Time *</Label>
                      <Input
                        id="startDate"
                        type="datetime-local"
                        value={formData.startDate}
                        onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                        required
                        className="bg-white/10 border-white/20 text-white"
                      />
                    </div>
                    <div>
                      <Label htmlFor="endDate" className="text-white">End Date & Time *</Label>
                      <Input
                        id="endDate"
                        type="datetime-local"
                        value={formData.endDate}
                        onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                        required
                        className="bg-white/10 border-white/20 text-white"
                      />
                    </div>
                    <div className="col-span-2">
                      <Label htmlFor="notes" className="text-white">Notes</Label>
                      <Input
                        id="notes"
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        placeholder="Additional information..."
                        className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                      />
                    </div>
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
                    <Button type="submit" className="bg-[var(--ms5-green)] hover:bg-[var(--ms5-green-dark)] text-white">Create Booking</Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card className="bg-black/40 backdrop-blur-md border-white/10">
            <CardHeader>
              <CardTitle className="text-white">All Bookings ({sortedBookings.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <Skeleton key={i} className="h-20 w-full bg-white/10" />
                  ))}
                </div>
              ) : sortedBookings.length === 0 ? (
                <div className="text-center py-12">
                  <Calendar className="h-12 w-12 text-[var(--ms5-green)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold mb-2 text-white">No bookings yet</h3>
                  <p className="text-white/70">
                    Create your first booking to get started
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-white/10">
                        <TableHead className="text-white/80">Customer</TableHead>
                        <TableHead className="text-white/80">Item</TableHead>
                        <TableHead className="text-white/80">Start Date</TableHead>
                        <TableHead className="text-white/80">End Date</TableHead>
                        <TableHead className="text-white/80">Status</TableHead>
                        <TableHead className="text-white/80">Notes</TableHead>
                        <TableHead className="text-right text-white/80">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedBookings.map(({ booking, customer, item }) => (
                        <TableRow key={booking.id} className="border-white/10">
                          <TableCell className="font-medium text-white">
                            {customer?.name || 'Unknown'}
                          </TableCell>
                          <TableCell className="text-white/80">{item?.name || 'Unknown'}</TableCell>
                          <TableCell className="text-white/80">
                            {new Date(booking.startDate).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-white/80">
                            {new Date(booking.endDate).toLocaleString()}
                          </TableCell>
                          <TableCell>
                            <Badge variant={getStatusColor(booking.status)}>
                              {booking.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-xs truncate text-white/80">
                            {booking.notes || '-'}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              {booking.status === 'confirmed' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleCheckIn(booking.id)}
                                  className="border-white/20 text-white hover:bg-white/10"
                                >
                                  <LogIn className="h-4 w-4 mr-1" />
                                  Check In
                                </Button>
                              )}
                              {booking.status === 'checked-in' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleCheckOut(booking.id)}
                                  className="border-white/20 text-white hover:bg-white/10"
                                >
                                  <LogOut className="h-4 w-4 mr-1" />
                                  Check Out
                                </Button>
                              )}
                              {(booking.status === 'confirmed' || booking.status === 'pending') && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleCancel(booking.id)}
                                  className="text-white hover:bg-white/10"
                                >
                                  <X className="h-4 w-4 mr-1" />
                                  Cancel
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
    </div>
  );
}