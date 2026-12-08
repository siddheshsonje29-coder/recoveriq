import React, { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  BarChart3,
  Bot,
  Briefcase,
  Building2,
  CalendarClock,
  CreditCard,
  FileSpreadsheet,
  FileText,
  GitBranch,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Navigation,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';
import { Badge, cn } from '../components/ui';
import { RoleKey } from '../types';

interface NavItem {
  label: string;
  to: string;
  icon: React.ElementType;
}

const NAV_BY_ROLE: Record<RoleKey, NavItem[]> = {
  EXECUTIVE_ADMIN: [
    { label: 'Overview', to: '/executive', icon: LayoutDashboard },
    { label: 'Portfolio Analytics', to: '/executive/portfolio', icon: BarChart3 },
    { label: 'Recovery Performance', to: '/executive/recovery', icon: TrendingUp },
    { label: 'Regional Intelligence', to: '/executive/regions', icon: MapPin },
    { label: 'Sentiment Analytics', to: '/sentiment', icon: Sparkles },
    { label: 'Agent Performance', to: '/agents/leaderboard', icon: Trophy },
    { label: 'Compliance Center', to: '/compliance', icon: ShieldCheck },
    { label: 'Reports & Intake', to: '/imports', icon: FileSpreadsheet },
    { label: 'User Management', to: '/users', icon: Users },
    { label: 'Settings', to: '/settings', icon: Settings },
  ],
  LEVEL1_MANAGER: [
    { label: 'Overview', to: '/manager', icon: LayoutDashboard },
    { label: 'Case Management', to: '/cases', icon: Briefcase },
    { label: 'Customer Directory', to: '/customers', icon: Users },
    { label: 'Risk Assessment', to: '/risk', icon: ShieldAlert },
    { label: 'Recovery Routing', to: '/routing', icon: GitBranch },
    { label: 'Agent Management', to: '/agents', icon: UserCheck },
    { label: 'Promise-to-Pay', to: '/promises', icon: CalendarClock },
    { label: 'Payment Verification', to: '/payments', icon: CreditCard },
    { label: 'AI Voice Center', to: '/voice', icon: Bot },
    { label: 'Communication Center', to: '/communications', icon: MessageSquare },
    { label: 'Reports & Intake', to: '/imports', icon: FileSpreadsheet },
    { label: 'Compliance', to: '/compliance', icon: ShieldCheck },
    { label: 'Settings', to: '/settings', icon: Settings },
  ],
  LEVEL2_MANAGER: [
    { label: 'Overview', to: '/manager', icon: LayoutDashboard },
    { label: 'Case Management', to: '/cases', icon: Briefcase },
    { label: 'Customer Directory', to: '/customers', icon: Users },
    { label: 'Risk Assessment', to: '/risk', icon: ShieldAlert },
    { label: 'Recovery Routing', to: '/routing', icon: GitBranch },
    { label: 'Agent Management', to: '/agents', icon: UserCheck },
    { label: 'Promise-to-Pay', to: '/promises', icon: CalendarClock },
    { label: 'Payment Verification', to: '/payments', icon: CreditCard },
    { label: 'AI Voice Center', to: '/voice', icon: Bot },
    { label: 'Communication Center', to: '/communications', icon: MessageSquare },
    { label: 'Reports & Intake', to: '/imports', icon: FileSpreadsheet },
    { label: 'Compliance', to: '/compliance', icon: ShieldCheck },
    { label: 'Settings', to: '/settings', icon: Settings },
  ],
  FIELD_AGENT: [
    { label: 'My Dashboard', to: '/agent', icon: LayoutDashboard },
    { label: 'Assigned Cases', to: '/agent/cases', icon: Briefcase },
    { label: "Today's Visits", to: '/agent/visits', icon: Navigation },
    { label: 'Customer Details', to: '/customers', icon: Users },
    { label: 'GPS Check-in', to: '/agent/checkin', icon: MapPin },
    { label: 'Borrower Notes', to: '/agent/notes', icon: FileText },
    { label: 'Promise-to-Pay', to: '/promises', icon: CalendarClock },
    { label: 'Payment Requests', to: '/payments', icon: CreditCard },
    { label: 'My Performance', to: '/agent/performance', icon: Trophy },
    { label: 'Profile', to: '/settings', icon: Settings },
  ],
};

export default function AppLayout() {
  const { user, refreshToken, clearSession } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      toast.success('Connectivity restored. Ready to sync offline activities.');
    };
    const onOffline = () => {
      setIsOnline(false);
      toast.warning('You are offline. Cached cases & local activity queue remain active.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const socket = connectSocket((event, payload) => {
      queryClient.invalidateQueries({ queryKey: ['executive-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['manager-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['promises'] });

      if (event === 'payment.verified') {
        toast.success(`Verified payment ₹${payload.amount || ''} (${payload.receiptNumber || ''})`);
      } else if (event === 'compliance.alert') {
        toast.error(`Compliance Policy Alert: ${payload.reason || 'Action blocked'}`);
      } else if (event === 'case.assigned') {
        toast.info(`Case ${payload.caseNumber || ''} assigned to ${payload.agentName || 'agent'}`);
      } else if (event === 'escalation.created') {
        toast.warning(`Escalation raised on ${payload.caseNumber || 'case'}`);
      }
    });
    return () => {
      if (socket) disconnectSocket();
    };
  }, [queryClient]);

  if (!user) return null;
  const navItems = NAV_BY_ROLE[user.role] || [];

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout', { refreshToken });
    } catch {
      // Ignore network errors during logout
    }
    disconnectSocket();
    clearSession();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#172033] flex flex-col md:flex-row">
      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-40 bg-white border-b border-[#E2E8F0] px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-lg border border-[#E2E8F0] text-[#172033] hover:bg-slate-50"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#4F46E5] flex items-center justify-center text-white font-bold text-sm">
              R
            </div>
            <span className="font-bold text-base tracking-tight text-[#172033]">RecoverIQ</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={isOnline ? 'teal' : 'amber'}>
            {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {isOnline ? 'Online' : 'Offline'}
          </Badge>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/30 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Clean Light Sidebar */}
      <aside
        className={cn(
          'fixed md:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-[#E2E8F0] flex flex-col transition-transform duration-200',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <Link to={navItems[0]?.to || '/'} className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#4F46E5] to-[#0D9488] flex items-center justify-center text-white font-bold text-lg shadow-xs">
              R
            </div>
            <div>
              <p className="font-bold text-base text-[#172033] leading-tight">RecoverIQ</p>
              <p className="text-[11px] text-slate-500">One Case. One Trail.</p>
            </div>
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Building2 className="w-3.5 h-3.5 text-[#4F46E5]" />
            <span className="truncate font-medium text-[#172033]">{user.organizationName}</span>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <Badge tone="indigo">{user.roleName}</Badge>
            <Badge tone={isOnline ? 'teal' : 'amber'}>
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? 'Live' : 'Offline'}
            </Badge>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              location.pathname === item.to ||
              (item.to !== '/executive' &&
                item.to !== '/manager' &&
                item.to !== '/agent' &&
                location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'bg-indigo-50 text-[#4F46E5] border border-indigo-100'
                    : 'text-slate-600 hover:bg-[#F8FAFC] hover:text-[#172033]'
                )}
              >
                <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-[#4F46E5]' : 'text-slate-400')} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E2E8F0] bg-white">
          <div className="flex items-center justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#172033] truncate">{user.fullName}</p>
              <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Secure logout"
              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-20 md:pb-8">
        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-800 flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5" />
            Offline mode active — previously synced cases are available; new notes/PTPs are queued in IndexedDB (GPS/payment verification requires connectivity).
          </div>
        )}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Outlet />
        </div>
      </main>

      {/* Mobile PWA Bottom Navigation for Field Agents */}
      {user.role === 'FIELD_AGENT' && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E2E8F0] grid grid-cols-4 px-2 py-1.5">
          {[
            { label: 'Home', to: '/agent', icon: LayoutDashboard },
            { label: 'Cases', to: '/agent/cases', icon: Briefcase },
            { label: 'Check-In', to: '/agent/checkin', icon: MapPin },
            { label: 'Payments', to: '/payments', icon: CreditCard },
          ].map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex flex-col items-center justify-center py-1 rounded-lg text-[11px] font-medium',
                  active ? 'text-[#4F46E5]' : 'text-slate-500'
                )}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
