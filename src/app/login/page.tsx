// Login Page - Firebase Email/Password Sign-In Only (no sign-up)
'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useAuth } from '@/context/AuthContext';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Loader2, Building2, Shield, Lock, Mail, Sparkles, AlertTriangle } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cx } from '@/utils/tailwind';

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { firebaseUser, loading } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  useEffect(() => {
    if (!loading && firebaseUser) {
      router.replace('/dashboard');
    }
  }, [firebaseUser, loading, router]);

  const onSubmit = async (data: LoginFormData) => {
    setIsLoading(true);
    try {
      await signInWithEmailAndPassword(auth, data.email.trim(), data.password);
      toast.success('Welcome back!');
      router.replace('/dashboard');
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      let message = 'Sign in failed. Please check your email and password.';
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
        message = 'Invalid email or password.';
      } else if (code === 'auth/wrong-password') {
        message = 'Incorrect password.';
      } else if (code === 'auth/invalid-email') {
        message = 'Invalid email address.';
      } else if (code === 'auth/user-disabled') {
        message = 'This account has been disabled.';
      } else if (code === 'auth/too-many-requests') {
        message = 'Too many failed attempts. Please try again later.';
      }
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const email = getValues('email')?.trim();
    if (!email) {
      toast.error('Enter your email address first to receive a password reset link.');
      return;
    }
    setIsResetting(true);
    try {
      await sendPasswordResetEmail(auth, email);
      toast.success('Password reset email sent. Check your inbox.');
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/invalid-email') {
        toast.error('Please enter a valid email address.');
      } else if (code === 'auth/user-not-found') {
        toast.error('No user found with that email address.');
      } else {
        toast.error('Unable to send password reset email.');
      }
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-cloud)] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Ambient Deep Graphite & Sunshine Yellow backdrop */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-24 -left-24 w-[440px] h-[440px] bg-[#FFD426]/20 rounded-full blur-3xl animate-pulse-soft" />
        <div
          className="absolute -bottom-24 -right-24 w-[400px] h-[400px] bg-[#131720]/10 rounded-full blur-3xl animate-pulse-soft"
          style={{ animationDelay: '1s' }}
        />
      </div>

      <div className="w-full max-w-md relative z-10 animate-fade-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#131720] to-[#1E2534] border border-[#2E3648] flex items-center justify-center mx-auto mb-5 shadow-[var(--shadow-strong)] relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-[#FFD426]/12 to-transparent" />
            <Building2 className="w-9 h-9 text-[#FFD426] relative z-10" />
            <Sparkles className="absolute top-2.5 right-2.5 w-4 h-4 text-[#FFD426] animate-bounce-subtle" />
          </div>
          <h1 className="text-3xl font-heading font-semibold text-[#131720]">
            Sandeep Jewellers
          </h1>
          <p className="text-xs uppercase tracking-[0.18em] font-semibold text-[var(--color-charcoal-light)] mt-2">
            Store Operations &amp; Billing Suite
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-strong)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#131720] via-[#FFD426] to-[#131720]" />
          <div className="p-7 sm:p-8">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-sm font-semibold text-[var(--color-graphite)] mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                  <input
                    {...register('email')}
                    type="email"
                    id="email"
                    className={cx(
                      'w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-cloud)]/50 text-[var(--color-graphite)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-sunshine)]/60 focus:border-[#D9A300] disabled:bg-[var(--color-cloud-mist)] disabled:cursor-not-allowed',
                      'pl-11',
                      errors.email && 'border-[var(--color-error)] focus:ring-[var(--color-error)]'
                    )}
                    placeholder="Enter your email"
                    autoComplete="email"
                    disabled={isLoading}
                  />
                </div>
                {errors.email && (
                  <p className="mt-1.5 text-sm text-[var(--color-error)] flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="password" className="block text-sm font-semibold text-[var(--color-graphite)] mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                  <input
                    {...register('password')}
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    className={cx(
                      'w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-cloud)]/50 text-[var(--color-graphite)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-sunshine)]/60 focus:border-[#D9A300] disabled:bg-[var(--color-cloud-mist)] disabled:cursor-not-allowed',
                      'pl-11 pr-11',
                      errors.password && 'border-[var(--color-error)] focus:ring-[var(--color-error)]'
                    )}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] hover:text-[var(--color-graphite)] transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1.5 text-sm text-[var(--color-error)] flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  disabled={isResetting || isLoading}
                  className="text-sm text-[var(--color-sunshine-ink)] hover:text-[var(--color-graphite)] hover:underline font-semibold disabled:opacity-50"
                >
                  {isResetting ? 'Sending reset link...' : 'Forgot password?'}
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className={cx(
                  'btn-primary w-full py-3 rounded-xl text-sm font-semibold',
                  isLoading && 'opacity-75'
                )}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin mr-1" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <Shield className="w-5 h-5 mr-1" />
                    Sign In
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-[var(--color-border-light)] text-center text-xs text-[var(--color-charcoal-light)]">
              Sign-in only. Contact the administrator for account access.
            </div>
          </div>
        </div>

        {/* Features */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
          <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] p-3.5 hover:border-[#C9D2E3] transition-colors">
            <div className="w-9 h-9 rounded-xl bg-[#131720] flex items-center justify-center mx-auto mb-2 shadow-2xs">
              <Shield className="w-4 h-4 text-[#FFD426]" />
            </div>
            <p className="text-sm font-semibold text-[var(--color-graphite)]">Secure</p>
            <p className="text-xs text-[var(--color-charcoal-light)]">Protected sign-in</p>
          </div>
          <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] p-3.5 hover:border-[#C9D2E3] transition-colors">
            <div className="w-9 h-9 rounded-xl bg-[#131720] flex items-center justify-center mx-auto mb-2 shadow-2xs">
              <Building2 className="w-4 h-4 text-[#FFD426]" />
            </div>
            <p className="text-sm font-semibold text-[var(--color-graphite)]">Multi-Branch</p>
            <p className="text-xs text-[var(--color-charcoal-light)]">Live data sync</p>
          </div>
          <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] p-3.5 hover:border-[#C9D2E3] transition-colors">
            <div className="w-9 h-9 rounded-xl bg-[#131720] flex items-center justify-center mx-auto mb-2 shadow-2xs">
              <Sparkles className="w-4 h-4 text-[#FFD426]" />
            </div>
            <p className="text-sm font-semibold text-[var(--color-graphite)]">Complete ERP</p>
            <p className="text-xs text-[var(--color-charcoal-light)]">Store operations</p>
          </div>
        </div>

        <p className="text-center text-xs text-[var(--color-charcoal-light)] mt-6">
          Sandeep Jewellers ERP v1.0
        </p>
      </div>
    </div>
  );
}
