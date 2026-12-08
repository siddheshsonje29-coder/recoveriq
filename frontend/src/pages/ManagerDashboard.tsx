import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertCircle,
  Bot,
  Briefcase,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSpreadsheet,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, Input, Modal, PageHeader, Skeleton, StatCard } from '../components/ui';
import { formatDate, formatINR, getStatusBadgeTone } from '../utils/format';

export default function ManagerDashboard() {
  const queryClient = useQueryClient();
  const [reviewModal, setReviewModal] = useState<{ caseId: string; escId: string; reason: string } | null>(null);
  const [resolutionNote, setResolutionNote] = useState('Reviewed by manager; approved controlled outreach plan.');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['manager-analytics'],
    queryFn: async () => (await api.get('/analytics/manager')).data,
  });

  const handleReconcile = async (paymentId: string) => {
    try {
      await api.post(`/payments/${paymentId}/reconcile`, {
        referenceNote: 'Verified by Manager operational queue',
      });
      toast.success('Payment verified and loan balance updated!');
      queryClient.invalidateQueries({ queryKey: ['manager-analytics'] });
    } catch {
      toast.error('Failed to reconcile payment.');
    }
  };

  const handleEscalationReview = async (decision: 'APPROVED' | 'RESOLVED') => {
    if (!reviewModal) return;
    try {
      await api.post(`/cases/${reviewModal.caseId}/escalations/${reviewModal.escId}/review`, {
        decision,
        resolutionNote,
      });
      toast.success(`Escalation marked ${decision}`);
      setReviewModal(null);
      queryClient.invalidateQueries({ queryKey: ['manager-analytics'] });
    } catch {
      toast.error('Failed to review escalation');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
      </div>
    );
  }

  if (isError) {
    const errMsg =
      (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
      'Unable to load manager operations data.';
    return (
      <Card className="p-6 border-red-200 bg-red-50/50 space-y-3">
        <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
          <AlertCircle className="w-4 h-4" /> Failed to load Manager Dashboard
        </div>
        <p className="text-xs text-red-600">{errMsg}</p>
        <Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button>
      </Card>
    );
  }

  const kpis = data?.kpis || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recovery Operations Manager Workspace"
        description="Supervise active recovery cases, agent capacity, broken commitments, escalations, and payment verification."
        actions={
          <>
            <Link to="/imports">
              <Button variant="outline" size="sm">
                <FileSpreadsheet className="w-4 h-4" /> Upload Overdue CSV
              </Button>
            </Link>
            <Link to="/voice">
              <Button variant="teal" size="sm">
                <Bot className="w-4 h-4" /> Launch AI Voice Agent
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Active Portfolio Cases" value={kpis.totalCases ?? 0} subtitle={`${kpis.pendingCases ?? 0} pending`} icon={Briefcase} accent="indigo" />
        <StatCard title="High & Critical Cases" value={kpis.highRiskCases ?? 0} icon={ShieldAlert} accent="red" />
        <StatCard title="Broken Promises" value={kpis.brokenPromisesCount ?? 0} icon={Clock} accent="amber" />
        <StatCard title="Resolved Cases" value={kpis.completedCases ?? 0} icon={CheckCircle2} accent="green" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Agent Workload */}
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#4F46E5]" /> Agent Workload & Territory Availability
            </h2>
            <Link to="/agents" className="text-xs text-[#4F46E5] hover:underline font-medium">Manage Agents</Link>
          </div>
          <div className="space-y-3">
            {(data?.agentWorkload || []).map((a: { id: string; fullName: string; currentWorkload: number; maxCaseCapacity: number; isAvailable: boolean; pins: string[] }) => {
              const pct = Math.min(100, Math.round((a.currentWorkload / Math.max(1, a.maxCaseCapacity)) * 100));
              return (
                <div key={a.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#172033]">{a.fullName}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">PINs: {a.pins.join(', ')}</span>
                      <Badge tone={a.isAvailable ? 'green' : 'slate'}>{a.currentWorkload}/{a.maxCaseCapacity} cases</Badge>
                    </div>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-1.5">
                    <div className="bg-[#4F46E5] h-1.5 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Escalation Queue */}
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600" /> Open Escalations ({kpis.openEscalationsCount ?? 0})
            </h2>
            <Link to="/cases" className="text-xs text-[#4F46E5] hover:underline font-medium">Case Queue</Link>
          </div>
          {(data?.escalations || []).length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No open escalations pending manager approval.</p>
          ) : (
            <div className="space-y-3">
              {(data?.escalations || []).map((esc: { id: string; caseId: string; reason: string; severity: string; recoveryCase: { caseNumber: string; customer: { fullName: string } } }) => (
                <div key={esc.id} className="p-3 rounded-lg bg-red-50/50 border border-red-100 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#172033]">{esc.recoveryCase?.caseNumber}</span>
                      <Badge tone="red">{esc.severity}</Badge>
                    </div>
                    <p className="text-xs text-slate-700 mt-1">{esc.recoveryCase?.customer?.fullName}: {esc.reason}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setReviewModal({ caseId: esc.caseId, escId: esc.id, reason: esc.reason })}
                  >
                    Review
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Payment Verification Queue & Broken Promises */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033] flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#0D9488]" /> Payment Verification Queue
            </h2>
            <Link to="/payments" className="text-xs text-[#4F46E5] hover:underline font-medium">All Payments</Link>
          </div>
          {(data?.paymentQueue || []).length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">All initiated payments are verified or reconciled.</p>
          ) : (
            <div className="space-y-2.5">
              {(data?.paymentQueue || []).map((p: { id: string; transactionReference: string; amount: number; status: string; customer: { fullName: string }; loanAccount: { loanAccountNumber: string } }) => (
                <div key={p.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-[#172033]">{p.customer?.fullName} • {formatINR(p.amount)}</p>
                    <p className="text-slate-500">{p.transactionReference} • {p.loanAccount?.loanAccountNumber}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={getStatusBadgeTone(p.status)}>{p.status}</Badge>
                    <Button size="sm" variant="teal" onClick={() => handleReconcile(p.id)}>Verify</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#172033]">Broken Promises Requiring Follow-up</h2>
            <Link to="/promises" className="text-xs text-[#4F46E5] hover:underline font-medium">PTP Tracker</Link>
          </div>
          <div className="space-y-2.5">
            {(data?.brokenPromises || []).slice(0, 6).map((ptp: { id: string; promisedAmount: number; promisedDate: string; customer: { fullName: string }; loanAccount: { loanAccountNumber: string } }) => (
              <div key={ptp.id} className="p-3 rounded-lg bg-amber-50/60 border border-amber-100 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-[#172033]">{ptp.customer?.fullName}</p>
                  <p className="text-slate-500">{ptp.loanAccount?.loanAccountNumber} • Promised {formatDate(ptp.promisedDate)}</p>
                </div>
                <span className="font-bold text-amber-800">{formatINR(ptp.promisedAmount)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Modal open={!!reviewModal} onClose={() => setReviewModal(null)} title="Review Case Escalation">
        <div className="space-y-4">
          <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">{reviewModal?.reason}</p>
          <div>
            <label className="block text-xs font-semibold text-[#172033] mb-1">Manager Resolution Note</label>
            <Input value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => handleEscalationReview('APPROVED')}>Approve Escalation</Button>
            <Button variant="teal" onClick={() => handleEscalationReview('RESOLVED')}>Mark Resolved</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
