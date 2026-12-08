import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { Badge, Button, Card, Input, PageHeader } from '../components/ui';
import { formatDateTime, formatEnumLabel } from '../utils/format';

export default function ComplianceCenterPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [actionFilter, setActionFilter] = useState('');

  const { data: policiesData } = useQuery({
    queryKey: ['compliance-policies'],
    queryFn: async () => (await api.get('/compliance/policies')).data,
  });

  const { data: violationsData } = useQuery({
    queryKey: ['compliance-violations'],
    queryFn: async () => (await api.get('/compliance/violations')).data,
  });

  const { data: auditData } = useQuery({
    queryKey: ['audit-logs', actionFilter],
    queryFn: async () => (await api.get('/compliance/audit-logs', { params: { action: actionFilter } })).data,
  });

  const canConfigure = user?.role === 'EXECUTIVE_ADMIN' || user?.role === 'LEVEL1_MANAGER';

  const handleTogglePolicy = async (id: string, isEnabled: boolean) => {
    try {
      await api.patch(`/compliance/policies/${id}`, { isEnabled: !isEnabled });
      toast.success('Compliance policy updated.');
      queryClient.invalidateQueries({ queryKey: ['compliance-policies'] });
    } catch {
      toast.error('Only Executive Admin or Level-1 Manager can modify policies');
    }
  };

  const handleResolveViolation = async (id: string) => {
    try {
      await api.patch(`/compliance/violations/${id}/resolve`);
      toast.success('Violation alert marked resolved.');
      queryClient.invalidateQueries({ queryKey: ['compliance-violations'] });
    } catch {
      toast.error('Failed to resolve alert');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance, Policy Engine & Audit Center"
        description="Real-time policy enforcement blocking prohibited contact windows, frequency breaches, disputes, and unapproved actions."
      />

      {/* Active Policy Engine Rules */}
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-[#172033] mb-3 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0D9488]" /> Configured Compliance Guardrails
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {(policiesData?.policies || []).map((p: { id: string; code: string; name: string; description: string; isEnabled: boolean }) => (
            <div key={p.id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col justify-between gap-2 text-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#172033]">{p.name}</span>
                  <Badge tone={p.isEnabled ? 'green' : 'slate'}>{p.isEnabled ? 'Enforced' : 'Disabled'}</Badge>
                </div>
                <p className="text-slate-600 mt-1">{p.description}</p>
              </div>
              {canConfigure && (
                <Button size="sm" variant="outline" onClick={() => handleTogglePolicy(p.id, p.isEnabled)}>
                  {p.isEnabled ? 'Disable Rule' : 'Enable Rule'}
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Blocked Attempts / Violations */}
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-[#172033] mb-3 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-red-600" /> Policy Violation & Blocked Action Log
        </h2>
        <div className="space-y-2.5">
          {(violationsData?.violations || []).map((v: {
            id: string;
            attemptedAction: string;
            reason: string;
            resolved: boolean;
            createdAt: string;
            policy?: { code: string };
          }) => (
            <div key={v.id} className="p-3 rounded-lg bg-red-50/50 border border-red-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-red-900">
                  [{v.policy?.code}] {v.attemptedAction} — {formatDateTime(v.createdAt)}
                </p>
                <p className="text-red-700 mt-0.5">{v.reason}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={v.resolved ? 'green' : 'red'}>{v.resolved ? 'Resolved' : 'Blocked'}</Badge>
                {!v.resolved && canConfigure && (
                  <Button size="sm" variant="outline" onClick={() => handleResolveViolation(v.id)}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Immutable Audit Log */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#172033]">System Audit Trail</h2>
          <div className="w-full sm:w-64">
            <Input placeholder="Filter by action (e.g. PAYMENT, AUTH)..." value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">Timestamp</th>
                <th className="pb-2">Action</th>
                <th className="pb-2">Actor</th>
                <th className="pb-2">Role</th>
                <th className="pb-2">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(auditData?.logs || []).map((l: { id: string; createdAt: string; action: string; actorEmail?: string; actorRole?: string; entityType: string }) => (
                <tr key={l.id}>
                  <td className="py-2 text-slate-400 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                  <td className="py-2 font-semibold text-[#172033]">{formatEnumLabel(l.action)}</td>
                  <td className="py-2">{l.actorEmail || 'System'}</td>
                  <td className="py-2"><Badge tone="slate">{l.actorRole || 'SYSTEM'}</Badge></td>
                  <td className="py-2 text-slate-600">{l.entityType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
