import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trophy, UserCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { Badge, Button, Card, Input, Modal, PageHeader } from '../components/ui';
import { formatINR } from '../utils/format';

export default function AgentsAndLeaderboardPage({ leaderboardOnly = false }: { leaderboardOnly?: boolean }) {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '+91-9822000000', pinCodes: '411001, 400001' });

  const { data } = useQuery({
    queryKey: ['agents-directory'],
    queryFn: async () => (await api.get('/agents')).data,
  });

  const handleToggleAvailable = async (id: string, current: boolean) => {
    try {
      await api.patch(`/agents/${id}`, { isAvailable: !current });
      toast.success('Agent availability updated.');
      queryClient.invalidateQueries({ queryKey: ['agents-directory'] });
    } catch {
      toast.error('Failed to update agent status');
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/agents', {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        assignedPinCodes: form.pinCodes.split(',').map((s) => s.trim()).filter(Boolean),
      });
      toast.success('Field recovery agent created!');
      setCreateOpen(false);
      queryClient.invalidateQueries({ queryKey: ['agents-directory'] });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to create agent');
    }
  };

  const canManage = user?.role !== 'FIELD_AGENT' && !leaderboardOnly;

  return (
    <div className="space-y-6">
      <PageHeader
        title={leaderboardOnly ? 'Agent Leaderboard & Quality Metrics' : 'Field Agent Management & Performance'}
        description="Performance rankings prioritize verified recovery outcomes, PTP fulfillment & interaction quality—never aggressive visits."
        actions={
          canManage && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="w-4 h-4" /> Add Field Agent
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">Rank</th>
                <th className="py-3 px-4">Agent</th>
                <th className="py-3 px-4">Territory PINs</th>
                <th className="py-3 px-4">Workload</th>
                <th className="py-3 px-4">Completed Visits</th>
                <th className="py-3 px-4">Verified Recovery</th>
                <th className="py-3 px-4">PTP Rate</th>
                <th className="py-3 px-4">Quality Score</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.agents || []).map((a: {
                id: string;
                agentCode: string;
                fullName: string;
                email: string;
                assignedPinCodes: string[];
                currentWorkload: number;
                maxCaseCapacity: number;
                completedVisits: number;
                recoveredAmount: number;
                ptpFulfillmentRate: number;
                interactionQuality: number;
                complianceIncidents: number;
                isAvailable: boolean;
              }, idx: number) => (
                <tr key={a.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-bold text-[#4F46E5]">
                    {idx === 0 ? <span className="inline-flex items-center gap-1"><Trophy className="w-3.5 h-3.5 text-amber-500" /> #1</span> : `#${idx + 1}`}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#172033]">{a.fullName}</p>
                    <p className="text-[11px] text-slate-500">{a.agentCode} • {a.email}</p>
                  </td>
                  <td className="py-3 px-4">{a.assignedPinCodes.join(', ')}</td>
                  <td className="py-3 px-4">{a.currentWorkload}/{a.maxCaseCapacity}</td>
                  <td className="py-3 px-4">{a.completedVisits}</td>
                  <td className="py-3 px-4 font-bold text-emerald-700">{formatINR(a.recoveredAmount)}</td>
                  <td className="py-3 px-4">{a.ptpFulfillmentRate}%</td>
                  <td className="py-3 px-4">
                    <Badge tone="teal">{a.interactionQuality}% ({a.complianceIncidents} incidents)</Badge>
                  </td>
                  <td className="py-3 px-4">
                    {canManage ? (
                      <button
                        onClick={() => handleToggleAvailable(a.id, a.isAvailable)}
                        className="cursor-pointer"
                      >
                        <Badge tone={a.isAvailable ? 'green' : 'slate'}>
                          <UserCheck className="w-3 h-3" /> {a.isAvailable ? 'Available' : 'Paused'}
                        </Badge>
                      </button>
                    ) : (
                      <Badge tone={a.isAvailable ? 'green' : 'slate'}>{a.isAvailable ? 'Available' : 'Paused'}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Field Recovery Agent">
        <form onSubmit={handleCreateAgent} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Full Name</label>
            <Input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Work Email</label>
            <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Phone</label>
            <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Authorized PIN Codes (comma separated)</label>
            <Input required value={form.pinCodes} onChange={(e) => setForm({ ...form, pinCodes: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Agent</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
