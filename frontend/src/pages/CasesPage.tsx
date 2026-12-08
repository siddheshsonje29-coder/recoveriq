import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Clock, GitBranch, UserPlus } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, Input, Modal, PageHeader, Select } from '../components/ui';
import { formatDateTime, formatEnumLabel, formatINR, getRiskBadgeTone, getStatusBadgeTone } from '../utils/format';

export default function CasesPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [search, setSearch] = useState('');
  const [timelineCaseId, setTimelineCaseId] = useState<string | null>(null);
  const [assignModal, setAssignModal] = useState<{ caseId: string; caseNumber: string } | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState('');

  const { data } = useQuery({
    queryKey: ['cases', statusFilter, riskFilter, search],
    queryFn: async () =>
      (await api.get('/cases', { params: { status: statusFilter, riskCategory: riskFilter, search } })).data,
  });

  const { data: agentsData } = useQuery({
    queryKey: ['agents-list'],
    queryFn: async () => (await api.get('/agents')).data,
  });

  const { data: timelineData } = useQuery({
    queryKey: ['case-timeline', timelineCaseId],
    enabled: !!timelineCaseId,
    queryFn: async () => (await api.get(`/cases/${timelineCaseId}/timeline`)).data,
  });

  const handleAssign = async (autoSelect = false) => {
    if (!assignModal) return;
    try {
      const { data: res } = await api.post(`/cases/${assignModal.caseId}/assign`, {
        agentId: autoSelect ? undefined : selectedAgentId || undefined,
        autoSelectByWorkloadAndPin: autoSelect,
      });
      toast.success(res.message);
      setAssignModal(null);
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    } catch {
      toast.error('Failed to assign case');
    }
  };

  const handleRunRouting = async (caseId: string) => {
    try {
      const { data: res } = await api.post('/routing/decide', { caseId });
      if (res.policyCheck?.allowed === false) {
        toast.warning(`Policy Blocked: ${res.policyCheck.reason}`);
      } else {
        toast.success(`Routed to ${res.recommendation.selectedChannel}`);
      }
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    } catch {
      toast.error('Routing decision failed');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unified Case Management & Escalation"
        description="Track every overdue account across its audited recovery lifecycle, workload-aware agent allocation, and policy-gated routing."
      />

      <Card className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input placeholder="Search case number, borrower, loan account..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Case Statuses</option>
          {['NEW_CASE', 'RECOVERY_CHANNEL_SELECTED', 'ACTION_ASSIGNED', 'BORROWER_CONTACTED', 'PROMISE_OR_FOLLOWUP', 'PAYMENT_VERIFIED', 'CASE_RESOLVED', 'DISPUTED', 'FINANCIAL_HARDSHIP_REVIEW', 'MANAGER_REVIEW', 'ESCALATED'].map((s) => (
            <option key={s} value={s}>{formatEnumLabel(s)}</option>
          ))}
        </Select>
        <Select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)}>
          <option value="">All Risk Levels</option>
          <option value="LOW">Low Risk</option>
          <option value="MEDIUM">Medium Risk</option>
          <option value="HIGH">High Risk</option>
          <option value="CRITICAL">Critical Risk</option>
        </Select>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">Case #</th>
                <th className="py-3 px-4">Borrower & City</th>
                <th className="py-3 px-4">Overdue / DPD</th>
                <th className="py-3 px-4">Risk</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Assigned Agent</th>
                <th className="py-3 px-4 text-right">Operations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.cases || []).map((c: {
                id: string;
                caseNumber: string;
                status: string;
                customer: { id: string; fullName: string; city: string };
                loanAccount: { overdueAmount: number; dpd: number };
                latestRisk?: { riskScore: number; riskCategory: string };
                assignedAgent?: { fullName: string };
              }) => (
                <tr key={c.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-bold text-[#4F46E5]">{c.caseNumber}</td>
                  <td className="py-3 px-4">
                    <Link to={`/customers/${c.customer.id}`} className="font-semibold text-[#172033] hover:underline">
                      {c.customer.fullName}
                    </Link>
                    <p className="text-[11px] text-slate-500">{c.customer.city}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold">{formatINR(c.loanAccount.overdueAmount)}</p>
                    <p className="text-[11px] text-slate-500">{c.loanAccount.dpd} DPD</p>
                  </td>
                  <td className="py-3 px-4">
                    <Badge tone={getRiskBadgeTone(c.latestRisk?.riskCategory)}>
                      {c.latestRisk?.riskScore ?? '—'} ({c.latestRisk?.riskCategory || 'N/A'})
                    </Badge>
                  </td>
                  <td className="py-3 px-4">
                    <Badge tone={getStatusBadgeTone(c.status)}>{formatEnumLabel(c.status)}</Badge>
                  </td>
                  <td className="py-3 px-4">{c.assignedAgent?.fullName || <span className="text-slate-400">Unassigned</span>}</td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => handleRunRouting(c.id)} title="Run Recovery Routing Engine">
                        <GitBranch className="w-3.5 h-3.5" /> Route
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setAssignModal({ caseId: c.id, caseNumber: c.caseNumber })}>
                        <UserPlus className="w-3.5 h-3.5" /> Assign
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setTimelineCaseId(c.id)}>
                        <Clock className="w-3.5 h-3.5" /> Trail
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!assignModal} onClose={() => setAssignModal(null)} title={`Allocate Case ${assignModal?.caseNumber || ''}`}>
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold mb-1">Select Field Agent</label>
            <Select value={selectedAgentId} onChange={(e) => setSelectedAgentId(e.target.value)}>
              <option value="">Choose an agent...</option>
              {(agentsData?.agents || []).map((a: { id: string; fullName: string; currentWorkload: number; assignedPinCodes: string[] }) => (
                <option key={a.id} value={a.id}>
                  {a.fullName} ({a.currentWorkload} cases • PINs: {a.assignedPinCodes.join(', ')})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-between gap-2 pt-2">
            <Button variant="teal" onClick={() => handleAssign(true)}>Auto-Assign by PIN & Workload</Button>
            <Button onClick={() => handleAssign(false)} disabled={!selectedAgentId}>Assign Selected</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!timelineCaseId} onClose={() => setTimelineCaseId(null)} title="Visual Case Audit Timeline" maxWidth="max-w-xl">
        <div className="space-y-3">
          {(timelineData?.timeline || []).map((ev: { timestamp: string; type: string; title: string; detail: string }, idx: number) => (
            <div key={idx} className="relative pl-5 pb-3 border-l-2 border-indigo-200 last:border-l-0 text-xs">
              <div className="w-2.5 h-2.5 rounded-full bg-[#4F46E5] absolute -left-[6px] top-1" />
              <div className="flex justify-between gap-2">
                <span className="font-semibold text-[#172033]">{ev.title}</span>
                <span className="text-[11px] text-slate-400">{formatDateTime(ev.timestamp)}</span>
              </div>
              <p className="text-slate-600 mt-0.5">{ev.detail}</p>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
