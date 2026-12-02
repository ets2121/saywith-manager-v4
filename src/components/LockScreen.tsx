
"use client";

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { SayWithLogo } from './SayWithLogo';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { KeyRound, Loader2 } from 'lucide-react';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';

interface LockScreenProps {
  onUnlock: () => void;
}

export function LockScreen({ onUnlock }: LockScreenProps) {
  const [mounted, setMounted] = useState(false);
  const [pin, setPin] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    setMounted(true);
  }, []);

  const verifyPin = async (inputPin: string) => {
    if (isLoading) return;
    setIsLoading(true);

    try {
      const res = await fetch('/api/auth/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: inputPin }),
      });

      const data = await res.json();
      if (res.ok && data.success && data.customToken) {
        await signInWithCustomToken(auth, data.customToken);
        toast({ variant: 'success', title: 'Access Granted', description: 'Authenticated with Firebase Studio session.' });
        onUnlock();
        return;
      }

      toast({
        variant: 'destructive',
        title: res.status === 401 ? 'Incorrect PIN' : 'Authentication Setup Error',
        description: data?.error || data?.details || 'Please check your PIN and try again.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Verification Failed',
        description: err?.message || 'Could not sign in with Firebase session.',
      });
    } finally {
      setPin('');
      setIsLoading(false);
    }
  };

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (/^\d*$/.test(value) && value.length <= 4) {
      setPin(value);
      if (value.length === 4) {
        verifyPin(value);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.length < 4) {
      toast({
        variant: 'destructive',
        title: 'Incomplete PIN',
        description: 'Please enter a 4-digit PIN.',
      });
      return;
    }
    verifyPin(pin);
  };

  if (!mounted) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background text-foreground p-4" suppressHydrationWarning>
        <Card className="w-full max-w-sm border-border" suppressHydrationWarning>
          <CardHeader className="text-center" suppressHydrationWarning>
            <SayWithLogo className="h-12 w-auto mx-auto mb-4" />
            <CardTitle className="text-2xl">Enter Access PIN</CardTitle>
            <CardDescription>This area is restricted. Please enter your 4-digit PIN to continue.</CardDescription>
          </CardHeader>
          <CardContent className="h-32 flex items-center justify-center" suppressHydrationWarning>
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-background text-foreground p-4" suppressHydrationWarning>
      <Card className="w-full max-w-sm border-border" suppressHydrationWarning>
          <CardHeader className="text-center" suppressHydrationWarning>
              <SayWithLogo className="h-12 w-auto mx-auto mb-4" />
              <CardTitle className="text-2xl">Enter Access PIN</CardTitle>
              <CardDescription>This area is restricted. Please enter your 4-digit PIN to continue.</CardDescription>
          </CardHeader>
          <CardContent suppressHydrationWarning>
              <form onSubmit={handleSubmit} className="space-y-4" suppressHydrationWarning>
                  <div className="relative" suppressHydrationWarning>
                      <span className="pointer-events-none" suppressHydrationWarning>
                        <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                      </span>
                      <Input
                          type="password"
                          value={pin}
                          onChange={handlePinChange}
                          maxLength={4}
                          placeholder="••••"
                          className="pl-10 text-center text-2xl tracking-[0.5em]"
                          suppressHydrationWarning
                      />
                  </div>
                  <Button type="submit" disabled={isLoading || pin.length < 4} className="w-full bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
                      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      {isLoading ? 'Verifying...' : 'Unlock'}
                  </Button>
              </form>
          </CardContent>
      </Card>
    </div>
  );
}
