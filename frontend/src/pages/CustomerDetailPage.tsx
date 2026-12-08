import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, PageHeader, Skeleton, cn } from '../components/ui';
import { formatDate, formatDateTime, formatEnumLabel, formatINR, getRiskBadgeTone, getStatusBadgeTone } from '../utils/format';

const TABS = [
  'Overview',
  'Loan Details',
  'Payment History',
  'Recovery History',
  'Communication History',
  'Promise-to-Pay History',
  'Borrower Notes',
  'Risk Assessment',
  'Audit Timeline',
] as const;

export default function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>('Overview');

  const { data, isLoading } = useQuery({
    queryKey: ['customer-detail', id],
    queryFn: async () => (await api.get(`/customers/${id}`)).data,
  });

  const handleRunRisk = async () => {
    try {
      await api.post('/risk/assess', {
        customerId: id,
        caseId: data?.customer?.recoveryCases?.[0]?.id,
      });
      toast.success('Fresh AI risk assessment generated!');
      queryClient.invalidateQueries({ queryKey: ['customer-detail', id] });
    } catch {
      toast.error('Failed to trigger risk assessment');
    }
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  const customer = data?.customer;
  if (!customer) return <Card className="p-8 text-center text-sm text-slate-500">Customer not found.</Card>;

  const loan = customer.loanAccounts?.[0];
  const latestRisk = customer.riskAssessments?.[0];
  const latestCase = customer.recoveryCases?.[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${customer.fullName} (${customer.externalCustomerId})`}
        description={`${customer.address} • ${customer.city}, ${customer.state} ${customer.pinCode} • Preferred: ${customer.preferredLanguage.toUpperCase()}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {customer.disputeFlag && <Badge tone="red">Dispute Freeze Active</Badge>}
            {customer.hardshipFlag && <Badge tone="amber">Hardship Review</Badge>}
            <Button size="sm" variant="outline" onClick={handleRunRisk}>
              <RefreshCw className="w-4 h-4" /> Re-run Risk Engine
            </Button>
          </div>
        }
      />

      {/* Horizontal 9-Tab Bar */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 border-b border-[#E2E8F0]">
        {TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={cn(
              'px-3.5 py-2 text-xs font-medium rounded-t-lg whitespace-nowrap transition-colors cursor-pointer',
              activeTab === tab
                ? 'bg-white border border-b-0 border-[#E2E8F0] text-[#4F46E5]'
                : 'text-slate-500 hover:text-[#172033]'
            )}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === 'Overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-5 space-y-2 text-xs">
            <h3 className="font-semibold text-sm text-[#172033]">Borrower Profile</h3>
            <p><span className="text-slate-500">Phone:</span> {customer.phone}</p>
            <p><span className="text-slate-500">Email:</span> {customer.email || '—'}</p>
            <p><span className="text-slate-500">City / State:</span> {customer.city}, {customer.state}</p>
            <p><span className="text-slate-500">Digital Opt-Out:</span> {customer.optOutDigital ? 'Yes' : 'No'}</p>
          </Card>
          <Card className="p-5 space-y-2 text-xs">
            <h3 className="font-semibold text-sm text-[#172033]">Active Loan Summary</h3>
            <p><span className="text-slate-500">Account:</span> {loan?.loanAccountNumber || '—'}</p>
            <p><span className="text-slate-500">Outstanding:</span> <strong className="text-[#172033]">{formatINR(loan?.outstandingAmount)}</strong></p>
            <p><span className="text-slate-500">Overdue:</span> <strong className="text-red-600">{formatINR(loan?.overdueAmount)}</strong></p>
            <p><span className="text-slate-500">Days Past Due:</span> {loan?.dpd ?? 0} days</p>
          </Card>
          <Card className="p-5 space-y-2 text-xs">
            <h3 className="font-semibold text-sm text-[#172033]">Risk & Case Status</h3>
            <div className="flex items-center gap-2">
              <Badge tone={getRiskBadgeTone(latestRisk?.riskCategory)}>
                {latestRisk?.riskScore ?? '—'}/100 ({latestRisk?.riskCategory || 'N/A'})
              </Badge>
            </div>
            <p className="text-slate-600 mt-1">{latestRisk?.explanation}</p>
            <p><span className="text-slate-500">Case:</span> {latestCase?.caseNumber} ({formatEnumLabel(latestCase?.status)})</p>
          </Card>
        </div>
      )}

      {activeTab === 'Loan Details' && loan && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div><p className="text-slate-500">Loan Type</p><p className="font-semibold">{loan.loanType}</p></div>
            <div><p className="text-slate-500">Principal</p><p className="font-semibold">{formatINR(loan.principalAmount)}</p></div>
            <div><p className="text-slate-500">EMI Amount</p><p className="font-semibold">{formatINR(loan.emiAmount)}</p></div>
            <div><p className="text-slate-500">Contractual Status (Demo)</p><Badge tone="amber">{loan.contractualStatus}</Badge></div>
          </div>
          <h4 className="text-xs font-semibold uppercase text-slate-500 pt-2">EMI Installment Schedule</h4>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">#</th>
                <th className="pb-2">Due Date</th>
                <th className="pb-2">Amount Due</th>
                <th className="pb-2">Paid</th>
                <th className="pb-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(loan.installments || []).map((inst: { id: string; installmentNo: number; dueDate: string; amountDue: number; amountPaid: number; status: string }) => (
                <tr key={inst.id}>
                  <td className="py-2">{inst.installmentNo}</td>
                  <td className="py-2">{formatDate(inst.dueDate)}</td>
                  <td className="py-2">{formatINR(inst.amountDue)}</td>
                  <td className="py-2">{formatINR(inst.amountPaid)}</td>
                  <td className="py-2"><Badge tone={getStatusBadgeTone(inst.status)}>{inst.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {activeTab === 'Payment History' && (
        <Card className="p-5">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">Reference</th>
                <th className="pb-2">Method</th>
                <th className="pb-2">Amount</th>
                <th className="pb-2">Status</th>
                <th className="pb-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(customer.payments || []).map((p: { id: string; transactionReference: string; paymentMethod: string; amount: number; status: string; initiatedAt: string; isTestPayment: boolean }) => (
                <tr key={p.id}>
                  <td className="py-2.5 font-mono">{p.transactionReference}</td>
                  <td className="py-2.5">{p.paymentMethod} {p.isTestPayment ? '(Test)' : ''}</td>
                  <td className="py-2.5 font-semibold">{formatINR(p.amount)}</td>
                  <td className="py-2.5"><Badge tone={getStatusBadgeTone(p.status)}>{p.status}</Badge></td>
                  <td className="py-2.5 text-slate-500">{formatDateTime(p.initiatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {activeTab === 'Recovery History' && (
        <Card className="p-5 space-y-3 text-xs">
          {(customer.recoveryCases || []).map((c: { id: string; caseNumber: string; status: string; selectedChannel: string; nextAction: string; assignedAgent?: { fullName: string } }) => (
            <div key={c.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#4F46E5]">{c.caseNumber}</span>
                <Badge tone={getStatusBadgeTone(c.status)}>{formatEnumLabel(c.status)}</Badge>
              </div>
              <p className="mt-1">Channel: {c.selectedChannel || '—'} • Agent: {c.assignedAgent?.fullName || 'Unassigned'}</p>
              <p className="text-slate-600 mt-0.5">Next Action: {c.nextAction}</p>
            </div>
          ))}
        </Card>
      )}

      {activeTab === 'Communication History' && (
        <Card className="p-5 space-y-2.5 text-xs">
          {(customer.communications || []).map((cm: { id: string; channel: string; status: string; language: string; messageBody: string; createdAt: string }) => (
            <div key={cm.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center justify-between mb-1">
                <Badge tone="indigo">{cm.channel} ({cm.language.toUpperCase()})</Badge>
                <span className="text-slate-400">{formatDateTime(cm.createdAt)}</span>
              </div>
              <p className="text-[#172033]">{cm.messageBody}</p>
            </div>
          ))}
        </Card>
      )}

      {activeTab === 'Promise-to-Pay History' && (
        <Card className="p-5 space-y-2.5 text-xs">
          {(customer.promises || []).map((ptp: { id: string; promisedAmount: number; promisedDate: string; status: string; promiseSource: string }) => (
            <div key={ptp.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between">
              <div>
                <p className="font-semibold">{formatINR(ptp.promisedAmount)} by {formatDate(ptp.promisedDate)}</p>
                <p className="text-slate-500">Source: {ptp.promiseSource}</p>
              </div>
              <Badge tone={getStatusBadgeTone(ptp.status)}>{formatEnumLabel(ptp.status)}</Badge>
            </div>
          ))}
        </Card>
      )}

      {activeTab === 'Borrower Notes' && (
        <Card className="p-5 space-y-2.5 text-xs">
          {(customer.notes || []).length === 0 ? (
            <p className="text-slate-500">No borrower notes recorded yet.</p>
          ) : (
            (customer.notes || []).map((n: { id: string; noteText: string; source: string; createdAt: string; author?: { fullName: string } }) => (
              <div key={n.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <p className="font-semibold">{n.author?.fullName || n.source} <span className="text-slate-400 font-normal">• {formatDateTime(n.createdAt)}</span></p>
                <p className="mt-1 text-slate-700">{n.noteText}</p>
              </div>
            ))
          )}
        </Card>
      )}

      {activeTab === 'Risk Assessment' && (
        <Card className="p-5 space-y-4">
          {latestRisk && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                <div>
                  <p className="text-xs text-slate-500">Explainable Baseline Risk Score ({latestRisk.modelVersion})</p>
                  <p className="text-2xl font-bold text-[#172033]">{latestRisk.riskScore}/100</p>
                </div>
                <Badge tone={getRiskBadgeTone(latestRisk.riskCategory)}>{latestRisk.riskCategory} RISK</Badge>
              </div>
              <p className="text-xs text-slate-700"><strong>Explanation:</strong> {latestRisk.explanation}</p>
              <p className="text-xs text-[#0D9488]"><strong>Recommended Next Action:</strong> {latestRisk.recommendedAction}</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(latestRisk.factors || []).map((f: { factor: string; weight: number; detail: string }, idx: number) => (
                  <div key={idx} className="p-3 rounded-lg border border-[#E2E8F0] text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{f.factor}</span>
                      <span className="text-[#4F46E5]">+{f.weight} pts</span>
                    </div>
                    <p className="text-slate-500 mt-1">{f.detail}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <ShieldAlert className="w-4 h-4 text-slate-400 shrink-0" />
                Configurable baseline demo scoring model. Protected attributes are never used, and human review governs escalations.
              </div>
            </div>
          )}
        </Card>
      )}

      {activeTab === 'Audit Timeline' && (
        <Card className="p-5 space-y-2.5 text-xs">
          {(data?.auditLogs || []).map((a: { id: string; action: string; actorEmail?: string; createdAt: string }) => (
            <div key={a.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex justify-between">
              <div>
                <p className="font-semibold">{formatEnumLabel(a.action)}</p>
                <p className="text-slate-500">Actor: {a.actorEmail || 'System'}</p>
              </div>
              <span className="text-slate-400">{formatDateTime(a.createdAt)}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
