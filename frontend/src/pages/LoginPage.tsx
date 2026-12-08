import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { getHomeRouteForRole, useAuthStore } from '../store/authStore';
import { Badge, Button, Card, Input, Modal } from '../components/ui';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid work email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  rememberMe: z.boolean().optional(),
});

type LoginFormValues = z.infer<typeof loginSchema>;

const DEMO_ACCOUNTS = [
  {
    role: 'Executive / Admin',
    name: 'Aarav Kulkarni',
    email: 'exec@recoveriq.demo',
    tone: 'indigo' as const,
  },
  {
    role: 'Level-1 Manager',
    name: 'Meenakshi Iyer',
    email: 'l1manager@recoveriq.demo',
    tone: 'teal' as const,
  },
  {
    role: 'Level-2 Manager',
    name: 'Raghavendra Rao',
    email: 'l2manager@recoveriq.demo',
    tone: 'amber' as const,
  },
  {
    role: 'Field Agent (PWA)',
    name: 'Vikram Desai',
    email: 'agent@recoveriq.demo',
    tone: 'green' as const,
  },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const { setSession } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', rememberMe: true },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError('');
    try {
      const { data } = await api.post('/auth/login', values);
      setSession(data.user, data.accessToken, data.refreshToken);
      toast.success(`Welcome back, ${data.user.fullName}`);
      navigate(getHomeRouteForRole(data.user.role));
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Unable to sign in. Please verify your credentials.';
      setServerError(message);
      toast.error(message);
    }
  };

  const fillDemo = (email: string) => {
    setValue('email', email, { shouldValidate: true });
    setValue('password', 'RecoverIQ@2026', { shouldValidate: true });
    setServerError('');
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/auth/forgot-password', { email: forgotEmail });
      toast.success(data.message);
      setForgotOpen(false);
    } catch {
      toast.error('Please enter a valid email address.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Brand & Value Panel (Light Enterprise Theme) */}
      <div className="lg:w-1/2 bg-white border-b lg:border-b-0 lg:border-r border-[#E2E8F0] p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#0D9488] flex items-center justify-center text-white font-extrabold text-xl shadow-sm">
              R
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#172033] tracking-tight">RecoverIQ</h1>
              <p className="text-xs font-medium text-[#0D9488]">One Case. One Trail. Full Visibility.</p>
            </div>
          </div>

          <div className="mt-10 max-w-lg">
            <Badge tone="indigo" className="mb-4">
              <Sparkles className="w-3.5 h-3.5" /> Enterprise FinTech Debt Recovery Platform
            </Badge>
            <h2 className="text-3xl sm:text-4xl font-bold text-[#172033] tracking-tight leading-tight">
              Smarter Recovery. Fairer Actions. Verified Outcomes.
            </h2>
            <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
              Centralize overdue portfolio intelligence, explainable AI risk scoring, multilingual borrower
              communication, field agent GPS operations, and signed payment verification under strict
              compliance guardrails.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <ShieldCheck className="w-5 h-5 text-[#4F46E5] mb-2" />
              <p className="text-sm font-semibold text-[#172033]">Policy-Gated Compliance</p>
              <p className="text-xs text-slate-500 mt-1">
                Quiet hours, frequency caps, dispute freezes & full audit trails enforced automatically.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <UserCheck className="w-5 h-5 text-[#0D9488] mb-2" />
              <p className="text-sm font-semibold text-[#172033]">Offline-First Agent PWA</p>
              <p className="text-xs text-slate-500 mt-1">
                GPS check-ins, PTP capture, and Razorpay test payment links synced reliably.
              </p>
            </div>
          </div>
        </div>

        <p className="mt-8 text-xs text-slate-400">
          RecoverIQ Demo Environment • Synthetic Indian FinTech Dataset • Light Enterprise UI
        </p>
      </div>

      {/* Right Login & Demo Credentials Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <Card className="p-6 sm:p-8">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-[#172033]">Sign in to RecoverIQ</h3>
              <p className="text-sm text-slate-500 mt-1">
                Enter your authorized credentials to open your role-scoped workspace.
              </p>
            </div>

            {serverError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1.5">Email Address</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <Input
                    type="email"
                    placeholder="name@recoveriq.demo"
                    className="pl-9"
                    {...register('email')}
                  />
                </div>
                {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••••••"
                    className="pl-9 pr-10"
                    {...register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    className="rounded border-slate-300 text-[#4F46E5] focus:ring-[#4F46E5]"
                    {...register('rememberMe')}
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="text-[#4F46E5] hover:underline font-medium cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Authenticating...' : 'Sign In'}
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>
          </Card>

          {/* Local Demo Credentials */}
          <Card className="p-5 bg-white">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Local Demo Accounts (Password: RecoverIQ@2026)
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => fillDemo(acc.email)}
                  className="text-left p-2.5 rounded-lg border border-[#E2E8F0] hover:border-[#4F46E5] hover:bg-indigo-50/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <Badge tone={acc.tone}>{acc.role}</Badge>
                  </div>
                  <p className="text-xs font-semibold text-[#172033] mt-1.5">{acc.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">{acc.email}</p>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>

      <Modal open={forgotOpen} onClose={() => setForgotOpen(false)} title="Reset Account Password">
        <form onSubmit={handleForgotSubmit} className="space-y-4">
          <p className="text-xs text-slate-600">
            Enter your RecoverIQ email address. In local demonstration mode, reset requests are simulated safely.
          </p>
          <Input
            type="email"
            required
            placeholder="name@recoveriq.demo"
            value={forgotEmail}
            onChange={(e) => setForgotEmail(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setForgotOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Send Reset Instructions</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
