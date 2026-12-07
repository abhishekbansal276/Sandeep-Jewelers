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
    <div className="min-h-screen bg-[var(--color-ivory)] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background decorative elements */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[var(--color-antique-gold)]/5 rounded-full blur-3xl animate-pulse-soft" />
        <div
          className="absolute bottom-1/4 right-1/4 w-72 h-72 bg-[var(--color-gold-accent)]/5 rounded-full blur-3xl animate-pulse-soft"
          style={{ animationDelay: '1s' }}
        />
      </div>

      <div className="w-full max-w-md relative z-10 animate-fade-in">
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[var(--color-antique-gold)] to-[var(--color-gold-accent)] flex items-center justify-center mx-auto mb-6 shadow-[var(--shadow-strong)] relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/20 to-transparent" />
            <Building2 className="w-10 h-10 text-white relative z-10" />
            <Sparkles className="absolute top-2 right-2 w-5 h-5 text-white/80 animate-bounce-subtle" />
          </div>
          <h1 className="text-3xl font-heading font-semibold text-[var(--color-charcoal)]">Sandeep Jewellers</h1>
          <p className="text-[var(--color-charcoal-light)] mt-2">ERP Management System</p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-strong)] p-8">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                <input
                  {...register('email')}
                  type="email"
                  id="email"
                  className={cx(
                    'w-full px-3 py-2 rounded-md border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-antique-gold)] focus:border-transparent disabled:bg-[var(--color-warm-gray)] disabled:cursor-not-allowed',
                    'pl-12',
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
              <label htmlFor="password" className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  className={cx(
                    'w-full px-3 py-2 rounded-md border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-antique-gold)] focus:border-transparent disabled:bg-[var(--color-warm-gray)] disabled:cursor-not-allowed',
                    'pl-12 pr-12',
                    errors.password && 'border-[var(--color-error)] focus:ring-[var(--color-error)]'
                  )}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] hover:text-[var(--color-primary)] transition-colors"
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
                className="text-sm text-[var(--color-antique-gold)] hover:underline font-medium disabled:opacity-50"
              >
                {isResetting ? 'Sending reset link...' : 'Forgot password?'}
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className={cx(
                'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--color-antique-gold)] text-white hover:bg-[var(--color-gold-accent)] focus-visible:ring-[var(--color-antique-gold)]',
                'w-full py-3',
                isLoading && 'opacity-75'
              )}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />
                  Signing in...
                </>
              ) : (
                <>
                  <Shield className="w-5 h-5 mr-2" />
                  Sign In
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[var(--color-border)] text-center text-xs text-[var(--color-charcoal-light)]">
            Sign-in only. Contact the administrator for account access.
          </div>
        </div>

        {/* Features */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
          <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] p-4">
            <Shield className="w-6 h-6 text-[var(--color-antique-gold)] mx-auto mb-2" />
            <p className="text-sm font-medium text-[var(--color-charcoal)]">Secure</p>
            <p className="text-xs text-[var(--color-charcoal-light)]">Protected sign-in</p>
          </div>
          <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] p-4">
            <Building2 className="w-6 h-6 text-[var(--color-antique-gold)] mx-auto mb-2" />
            <p className="text-sm font-medium text-[var(--color-charcoal)]">Multi-Branch</p>
            <p className="text-xs text-[var(--color-charcoal-light)]">Live data sync</p>
          </div>
          <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] p-4">
            <Sparkles className="w-6 h-6 text-[var(--color-antique-gold)] mx-auto mb-2" />
            <p className="text-sm font-medium text-[var(--color-charcoal)]">Complete ERP</p>
            <p className="text-xs text-[var(--color-charcoal-light)]">Store operations</p>
          </div>
        </div>

        <p className="text-center text-xs text-[var(--color-charcoal-light)] mt-8">
          Sandeep Jewellers ERP v1.0
        </p>
      </div>
    </div>
  );
}
