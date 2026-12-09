"use client";

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authClient, useSession } from '@/lib/auth-client';
import { useAppSettings } from '@/components/providers/app-settings-provider';
import { getSafeNextPath } from '@/lib/app-settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LogIn, UserPlus, Package } from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';

type LoginCmsContent = {
  appName: string | null;
  appTagline: string | null;
  cardTitle: string | null;
  cardDescription: string | null;
  legalText: string | null;
};

function LoginPageFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    </div>
  );
}

function LoginPageContent({ registrationEnabled }: { registrationEnabled: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, isPending } = useSession();
  const { settings } = useAppSettings();
  const [loading, setLoading] = useState(false);
  const [cmsContent, setCmsContent] = useState<LoginCmsContent | null>(null);
  const [loginData, setLoginData] = useState({
    email: '',
    password: '',
    rememberMe: true,
  });
  const [registerData, setRegisterData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const redirectPath = getSafeNextPath(searchParams.get('next')) || '/dashboard';

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    const loadCmsContent = async () => {
      try {
        const response = await fetch('/api/cms/public?scope=login', {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = await response.json();
        if (!mounted) return;
        setCmsContent(payload?.content || null);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          console.error('Login CMS fetch error:', error);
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
      appName: cmsContent?.appName || settings.appName,
      appTagline: cmsContent?.appTagline || settings.appTagline,
      cardTitle: cmsContent?.cardTitle || 'Welcome',
      cardDescription: cmsContent?.cardDescription || (registrationEnabled
        ? 'Login or create an account to get started'
        : 'Sign in with your workspace account'),
      legalText:
        cmsContent?.legalText ||
        'By continuing, you agree to our Terms of Service and Privacy Policy',
    }),
    [cmsContent, registrationEnabled, settings.appName, settings.appTagline]
  );

  useEffect(() => {
    if (!isPending && session?.user) {
      router.push(redirectPath);
    }
  }, [session, isPending, router, redirectPath]);

  useEffect(() => {
    if (searchParams.get('registered') === 'true') {
      toast.success('Registration successful! Please login.');
    }
  }, [searchParams]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { error } = await authClient.signIn.email({
        email: loginData.email,
        password: loginData.password,
        rememberMe: loginData.rememberMe,
        callbackURL: redirectPath,
      });

      if (error) {
        toast.error('Invalid email or password');
        return;
      }

      toast.success('Login successful!');
      router.push(redirectPath);
    } catch (error) {
      toast.error('Login failed');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (registerData.password !== registerData.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    if (registerData.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    setLoading(true);

    try {
      const { error } = await authClient.signUp.email({
        email: registerData.email,
        name: registerData.name,
        password: registerData.password,
      });

      if (error?.code) {
        if (error.code === 'USER_ALREADY_EXISTS') {
          toast.error('User already exists with this email');
        } else {
          toast.error('Registration failed');
        }
        return;
      }

      toast.success('Registration successful! Please login.');
      router.push('/login?registered=true');
    } catch (error) {
      toast.error('Registration failed');
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  if (isPending) {
    return <LoginPageFallback />;
  }

  if (session?.user) return null;

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 relative"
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
      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 text-2xl font-bold mb-2">
            <Package className="h-8 w-8" />
            {copy.appName}
          </Link>
          <p className="text-muted-foreground">
            {copy.appTagline}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{copy.cardTitle}</CardTitle>
            <CardDescription>
              {copy.cardDescription}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="login" className="w-full">
              <TabsList className={registrationEnabled ? 'grid w-full grid-cols-2' : 'grid w-full grid-cols-1'}>
                <TabsTrigger value="login">Login</TabsTrigger>
                {registrationEnabled && <TabsTrigger value="register">Register</TabsTrigger>}
              </TabsList>

              <TabsContent value="login">
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <Label htmlFor="login-email">Email</Label>
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="you@example.com"
                      value={loginData.email}
                      onChange={(e) => setLoginData({ ...loginData, email: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="login-password">Password</Label>
                    <Input
                      id="login-password"
                      type="password"
                      placeholder="••••••••"
                      value={loginData.password}
                      onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                      required
                    />
                  </div>
                  <div className="flex items-center">
                    <input
                      id="remember-me"
                      type="checkbox"
                      checked={loginData.rememberMe}
                      onChange={(e) => setLoginData({ ...loginData, rememberMe: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300"
                    />
                    <Label htmlFor="remember-me" className="ml-2 text-sm">
                      Remember me
                    </Label>
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    <LogIn className="h-4 w-4 mr-2" />
                    {loading ? 'Logging in...' : 'Login'}
                  </Button>
                </form>
              </TabsContent>

              {registrationEnabled && <TabsContent value="register">
                <form onSubmit={handleRegister} className="space-y-4">
                  <div>
                    <Label htmlFor="register-name">Full Name</Label>
                    <Input
                      id="register-name"
                      type="text"
                      placeholder="John Doe"
                      value={registerData.name}
                      onChange={(e) => setRegisterData({ ...registerData, name: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="register-email">Email</Label>
                    <Input
                      id="register-email"
                      type="email"
                      placeholder="you@example.com"
                      value={registerData.email}
                      onChange={(e) => setRegisterData({ ...registerData, email: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="register-password">Password</Label>
                    <Input
                      id="register-password"
                      type="password"
                      placeholder="••••••••"
                      value={registerData.password}
                      onChange={(e) => setRegisterData({ ...registerData, password: e.target.value })}
                      required
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      Must be at least 8 characters
                    </p>
                  </div>
                  <div>
                    <Label htmlFor="confirm-password">Confirm Password</Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      placeholder="••••••••"
                      value={registerData.confirmPassword}
                      onChange={(e) => setRegisterData({ ...registerData, confirmPassword: e.target.value })}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={loading}>
                    <UserPlus className="h-4 w-4 mr-2" />
                    {loading ? 'Creating account...' : 'Create Account'}
                  </Button>
                </form>
              </TabsContent>}
            </Tabs>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground mt-4">
          {copy.legalText}
        </p>
      </div>
    </div>
  );
}

export default function LoginForm({ registrationEnabled }: { registrationEnabled: boolean }) {
  return (
    <Suspense fallback={<LoginPageFallback />}>
      <LoginPageContent registrationEnabled={registrationEnabled} />
    </Suspense>
  );
}
