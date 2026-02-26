"use client";

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Package, CalendarDays, DollarSign, Users, ArrowRight, CheckCircle, Shield, Cloud, FolderKanban } from 'lucide-react';
import Link from 'next/link';

type HomeCmsContent = {
  heroTitle: string | null;
  heroSubtitle: string | null;
  primaryCtaLabel: string | null;
  secondaryCtaLabel: string | null;
  featuresTitle: string | null;
  ctaTitle: string | null;
  ctaSubtitle: string | null;
  ctaButtonLabel: string | null;
  footerText: string | null;
};

export default function Home() {
  const { data: session, isPending } = useSession();
  const { settings } = useAppSettings();
  const router = useRouter();
  const [cmsContent, setCmsContent] = useState<HomeCmsContent | null>(null);

  useEffect(() => {
    if (!isPending && session?.user) {
      router.push('/dashboard');
    }
  }, [session, isPending, router]);

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();

    const loadCmsContent = async () => {
      try {
        const response = await fetch('/api/cms/public?scope=home', {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json();
        if (!mounted) return;
        setCmsContent(payload?.content || null);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          console.error('Home CMS fetch error:', error);
        }
      }
    };

    void loadCmsContent();
    return () => {
      mounted = false;
      controller.abort();
    };
  }, []);

  const copy = useMemo(
    () => ({
      heroTitle: cmsContent?.heroTitle || settings.appName,
      heroSubtitle: cmsContent?.heroSubtitle || settings.appTagline,
      primaryCtaLabel: cmsContent?.primaryCtaLabel || 'Get Started',
      secondaryCtaLabel: cmsContent?.secondaryCtaLabel || 'Login to Dashboard',
      featuresTitle: cmsContent?.featuresTitle || 'Key Features',
      ctaTitle: cmsContent?.ctaTitle || 'Ready to Get Started?',
      ctaSubtitle:
        cmsContent?.ctaSubtitle ||
        'Join today and streamline assets, packages, bookings, and payments in one place',
      ctaButtonLabel: cmsContent?.ctaButtonLabel || 'Start Using the System',
      footerText:
        cmsContent?.footerText ||
        `© ${new Date().getFullYear()} ${settings.appName}. Built with Next.js and Better Auth.`,
    }),
    [cmsContent, settings.appName, settings.appTagline]
  );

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

  if (session?.user) return null;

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
      <div className="relative z-10">
        {/* Hero Section */}
        <div className="border-b">
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-16 md:py-24">
            <div className="text-center max-w-3xl mx-auto">
              <div className="flex items-center justify-center gap-2 mb-6">
                <Package className="h-12 w-12 text-primary" />
                <h1 className="text-4xl md:text-5xl font-bold">{copy.heroTitle}</h1>
              </div>
              <p className="text-xl text-muted-foreground mb-8">
                {copy.heroSubtitle}
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Link href="/login">
                  <Button size="lg" className="w-full sm:w-auto">
                    {copy.primaryCtaLabel}
                    <ArrowRight className="ml-2 h-5 w-5" />
                  </Button>
                </Link>
                <Link href="/login">
                  <Button size="lg" variant="outline" className="w-full sm:w-auto">
                    {copy.secondaryCtaLabel}
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Features Section */}
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-16">
          <h2 className="text-3xl font-bold text-center mb-12">{copy.featuresTitle}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card className="border-2 hover:shadow-lg transition-shadow">
              <CardContent className="pt-6">
                <Package className="h-12 w-12 mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Assets & Consumables</h3>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Fixed asset tracking
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Consumable stock control
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Package builder
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Barcode scanning
                  </li>
                </ul>
              </CardContent>
            </Card>

            <Card className="border-2 hover:shadow-lg transition-shadow">
              <CardContent className="pt-6">
                <CalendarDays className="h-12 w-12 mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Booking Operations</h3>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Lifecycle to completion
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Participant management
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Google Calendar linking
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Microsoft Teams meetings
                  </li>
                </ul>
              </CardContent>
            </Card>

            <Card className="border-2 hover:shadow-lg transition-shadow">
              <CardContent className="pt-6">
                <FolderKanban className="h-12 w-12 mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Project Storage</h3>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    One booking to one project workspace
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    NAS-linked media metadata + uploads
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Delivery package and approval loop
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Full production workflow stages
                  </li>
                </ul>
              </CardContent>
            </Card>

            <Card className="border-2 hover:shadow-lg transition-shadow">
              <CardContent className="pt-6">
                <DollarSign className="h-12 w-12 mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Payment Processing</h3>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Invoice generation
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Payment tracking
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Revenue reports
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Transaction history
                  </li>
                </ul>
              </CardContent>
            </Card>

            <Card className="border-2 hover:shadow-lg transition-shadow">
              <CardContent className="pt-6">
                <Users className="h-12 w-12 mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Customer Management</h3>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Customer database
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Contact information
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Booking history
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    Payment tracking
                  </li>
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Technical Features */}
        <div className="bg-muted/50 py-16">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <h2 className="text-3xl font-bold text-center mb-12">Built for Scale</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="text-center">
                <Cloud className="h-12 w-12 mx-auto mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Cloud & On-Premise</h3>
                <p className="text-muted-foreground">
                  Deploy anywhere - cloud or on-premise infrastructure
                </p>
              </div>
              <div className="text-center">
                <Shield className="h-12 w-12 mx-auto mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Secure Authentication</h3>
                <p className="text-muted-foreground">
                  Built-in user authentication and access control
                </p>
              </div>
              <div className="text-center">
                <Package className="h-12 w-12 mx-auto mb-4 text-primary" />
                <h3 className="text-xl font-semibold mb-2">Modern Stack</h3>
                <p className="text-muted-foreground">
                  Next.js, TypeScript, Turso DB, and Better Auth
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* CTA Section */}
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-16 text-center">
          <h2 className="text-3xl font-bold mb-4">{copy.ctaTitle}</h2>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            {copy.ctaSubtitle}
          </p>
          <Link href="/login">
            <Button size="lg">
              {copy.ctaButtonLabel}
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </Link>
        </div>

        {/* Footer */}
        <div className="border-t py-8">
          <div className="max-w-7xl mx-auto px-4 md:px-8 text-center text-sm text-muted-foreground">
            <p>{copy.footerText}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
