import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Shield, Users } from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { Badge, Button, Card, Input, Modal, PageHeader, Select } from '../components/ui';
import { formatDateTime, formatINR } from '../utils/format';

export function RegionalIntelligencePage() {
  const { data } = useQuery({
    queryKey: ['regional-intelligence'],
    queryFn: async () => (await api.get('/analytics/regions')).data,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Regional & City-State Portfolio Intelligence"
        description="Geographic overdue exposure, recovered collections, and active loan distribution across Indian cities."
      />
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">City</th>
                <th className="py-3 px-4">State</th>
                <th className="py-3 px-4">Accounts</th>
                <th className="py-3 px-4">Total Outstanding</th>
                <th className="py-3 px-4">Total Overdue</th>
                <th className="py-3 px-4">Verified Recovered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.regions || []).map((r: { city: string; state: string; accounts: number; outstanding: number; overdue: number; recovered: number }) => (
                <tr key={`${r.city}-${r.state}`} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-semibold">{r.city}</td>
                  <td className="py-3 px-4 text-slate-600">{r.state}</td>
                  <td className="py-3 px-4">{r.accounts}</td>
                  <td className="py-3 px-4">{formatINR(r.outstanding)}</td>
                  <td className="py-3 px-4 font-semibold text-amber-700">{formatINR(r.overdue)}</td>
                  <td className="py-3 px-4 font-bold text-emerald-700">{formatINR(r.recovered)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function UsersManagementPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: 'RecoverIQ@2026',
    role: 'LEVEL2_MANAGER',
  });

  const { data } = useQuery({
    queryKey: ['users-list'],
    queryFn: async () => (await api.get('/users')).data,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/users', form);
      toast.success('User account created!');
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ['users-list'] });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to create user');
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      await api.patch(`/users/${id}`, { isActive: !isActive });
      toast.success('User status updated.');
      queryClient.invalidateQueries({ queryKey: ['users-list'] });
    } catch {
      toast.error('Only Executive Admin can modify users');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User & Role-Based Access Management"
        description="Manage Executive, Level-1 Manager, Level-2 Manager, and Field Agent accounts."
        actions={
          user?.role === 'EXECUTIVE_ADMIN' && (
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus className="w-4 h-4" /> Create User
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">User</th>
                <th className="pb-3 pt-3 px-4">Role</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4">Last Login</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.users || []).map((u: { id: string; fullName: string; email: string; roleName: string; isActive: boolean; lastLoginAt?: string; branch?: { city: string } }) => (
                <tr key={u.id}>
                  <td className="py-3 px-4">
                    <p className="font-semibold">{u.fullName}</p>
                    <p className="text-[11px] text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-3 px-4"><Badge tone="indigo">{u.roleName}</Badge></td>
                  <td className="py-3 px-4 text-slate-600">{u.branch?.city || 'HQ'}</td>
                  <td className="py-3 px-4 text-slate-400">{formatDateTime(u.lastLoginAt)}</td>
                  <td className="py-3 px-4"><Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Inactive'}</Badge></td>
                  <td className="py-3 px-4 text-right">
                    {user?.role === 'EXECUTIVE_ADMIN' && (
                      <Button size="sm" variant="outline" onClick={() => handleToggleActive(u.id, u.isActive)}>
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Authorized RecoverIQ User">
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Full Name</label>
            <Input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Work Email</label>
            <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Role</label>
            <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="EXECUTIVE_ADMIN">Executive / Admin</option>
              <option value="LEVEL1_MANAGER">Level-1 Manager</option>
              <option value="LEVEL2_MANAGER">Level-2 Manager</option>
              <option value="FIELD_AGENT">Field Agent</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Create Account</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function SettingsPage() {
  const { user } = useAuthStore();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Profile, DPD Buckets & Configuration"
        description="Authorized session identity, configurable demo thresholds, and simulation provider disclosures."
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-[#172033] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#4F46E5]" /> Active Session Identity
          </h3>
          <p><strong>Name:</strong> {user?.fullName}</p>
          <p><strong>Email:</strong> {user?.email}</p>
          <p><strong>Role:</strong> {user?.roleName}</p>
          <p><strong>Organization:</strong> {user?.organizationName}</p>
        </Card>

        <Card className="p-5 space-y-3 text-xs">
          <h3 className="text-sm font-semibold text-[#172033] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#0D9488]" /> Demo DPD & Risk Threshold Disclosures
          </h3>
          <p><strong>Risk Categories (Demo):</strong> Low (0–30), Medium (31–60), High (61–80), Critical (81–100).</p>
          <p><strong>DPD Buckets (Demo):</strong> SMA-0 (1–30), SMA-1 (31–60), SMA-2 (61–89), SMA-3 Review (90+).</p>
          <p className="text-slate-500">
            Note: Thresholds are configurable demo parameters and do not constitute automated formal regulatory NPA classification.
          </p>
        </Card>
      </div>
    </div>
  );
}
