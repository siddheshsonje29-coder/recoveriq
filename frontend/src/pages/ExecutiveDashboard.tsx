import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Banknote,
  Briefcase,
  CheckCircle2,
  IndianRupee,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import { api } from '../services/api';
import {
  Badge,
  Button,
  Card,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
} from '../components/ui';
import { formatDateTime, formatEnumLabel, formatINR, getRiskBadgeTone } from '../utils/format';

const RISK_COLORS: Record<string, string> = {
  LOW: '#10B981',
  MEDIUM: '#F59E0B',
  HIGH: '#F97316',
  CRITICAL: '#EF4444',
};

const PIE_COLORS = ['#4F46E5', '#0D9488', '#F59E0B', '#EF4444'];

export default function ExecutiveDashboard() {
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [loanType, setLoanType] = useState('');
  const [riskCategory, setRiskCategory] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['executive-analytics', region, city, loanType, riskCategory],
    queryFn: async () => {
      const { data } = await api.get('/analytics/executive', {
        params: {
          ...(region ? { region } : {}),
          ...(city ? { city } : {}),
          ...(loanType ? { loanType } : {}),
          ...(riskCategory ? { riskCategory } : {}),
        },
      });
      return data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  if (isError) {
    const errMsg =
      (error as { response?: { data?: { error?: string } } })?.response?.data?.error ||
      'Unable to load executive portfolio analytics.';
    return (
      <Card className="p-6 border-red-200 bg-red-50/50 space-y-3">
        <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
          <AlertTriangle className="w-4 h-4" /> Failed to load Executive Dashboard
        </div>
        <p className="text-xs text-red-600">{errMsg}</p>
        <Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button>
      </Card>
    );
  }

  const kpis = data?.kpis || {};
  const charts = data?.charts || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Portfolio Intelligence"
        description="Real-time recovery performance, risk distribution, regional analytics, and compliance posture across database records."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/imports">
              <Button variant="outline" size="sm">Import Loan Data</Button>
            </Link>
            <Button size="sm" onClick={() => refetch()}>Refresh Live Data</Button>
          </div>
        }
      />

      {/* Portfolio Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Region</label>
            <Select value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">All Regions</option>
              <option value="WEST">West Zone</option>
              <option value="NORTH">North Zone</option>
              <option value="SOUTH">South Zone</option>
              <option value="EAST">East Zone</option>
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">City</label>
            <Select value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">All Cities</option>
              {['Mumbai', 'Pune', 'Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Ahmedabad', 'Kolkata', 'Jaipur'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Loan Type</label>
            <Select value={loanType} onChange={(e) => setLoanType(e.target.value)}>
              <option value="">All Loan Types</option>
              {['Personal Loan', 'MSME Business Loan', 'Auto Loan', 'Home Loan', 'Two-Wheeler Loan', 'Consumer Durable Loan'].map((lt) => (
                <option key={lt} value={lt}>{lt}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Risk Category</label>
            <Select value={riskCategory} onChange={(e) => setRiskCategory(e.target.value)}>
              <option value="">All Risk Tiers</option>
              <option value="LOW">Low Risk (0–30)</option>
              <option value="MEDIUM">Medium Risk (31–60)</option>
              <option value="HIGH">High Risk (61–80)</option>
              <option value="CRITICAL">Critical Risk (81–100)</option>
            </Select>
          </div>
          <div>
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setRegion('');
                setCity('');
                setLoanType('');
                setRiskCategory('');
              }}
            >
              Reset Filters
            </Button>
          </div>
        </div>
      </Card>

      {/* 8 Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Loan Accounts" value={kpis.totalLoanAccounts ?? 0} icon={Briefcase} accent="indigo" />
        <StatCard title="Total Outstanding" value={formatINR(kpis.totalOutstandingAmount)} icon={IndianRupee} accent="indigo" />
        <StatCard title="Total Overdue" value={formatINR(kpis.totalOverdueAmount)} icon={AlertTriangle} accent="amber" />
        <StatCard title="Amount Recovered" value={formatINR(kpis.amountRecovered)} icon={Banknote} accent="green" />
        <StatCard title="Recovery Rate" value={`${kpis.recoveryRate ?? 0}%`} subtitle={`PTP Success: ${kpis.ptpSuccessRate ?? 0}%`} icon={TrendingUp} accent="teal" />
        <StatCard title="Active Field Agents" value={kpis.activeRecoveryAgents ?? 0} icon={UserCheck} accent="teal" />
        <StatCard title="High-Risk Borrowers" value={kpis.highRiskBorrowers ?? 0} subtitle="High + Critical tiers" icon={ShieldAlert} accent="red" />
        <StatCard title="Pending Recovery Cases" value={kpis.pendingRecoveryCases ?? 0} icon={Activity} accent="amber" />
      </div>

      {/* AI Operational Insights & Compliance Alerts Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-[#4F46E5]" />
            <h2 className="text-sm font-semibold text-[#172033]">AI Operational Insights</h2>
          </div>
          <ul className="space-y-2">
            {(data?.aiInsights || []).map((insight: string, idx: number) => (
              <li key={idx} className="text-xs text-slate-600 flex items-start gap-2 bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0 mt-0.5" />
                <span>{insight}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <h2 className="text-sm font-semibold text-[#172033]">Compliance Guardrail Alerts</h2>
            </div>
            <Link to="/compliance" className="text-xs font-medium text-[#4F46E5] hover:underline">
              Open Compliance Center
            </Link>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {(data?.complianceAlerts || []).slice(0, 4).map((v: { id: string; reason: string; policy?: { code: string }; resolved: boolean }) => (
              <div key={v.id} className="text-xs p-2.5 rounded-lg bg-red-50/60 border border-red-100 flex items-start justify-between gap-2">
                <div>
                  <span className="font-semibold text-red-800">{v.policy?.code}: </span>
                  <span className="text-red-700">{v.reason}</span>
                </div>
                <Badge tone={v.resolved ? 'green' : 'red'}>{v.resolved ? 'Resolved' : 'Blocked'}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* 8 Required Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Recovery trends over time */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">1. Recovery Trends Over Time</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={charts.recoveryTrends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Line type="monotone" dataKey="recovered" name="Recovered (INR)" stroke="#4F46E5" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 2. Outstanding vs Recovered */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">2. Outstanding vs. Overdue vs. Recovered</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.outstandingVsRecovered || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Bar dataKey="amount" fill="#0D9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 3. Risk Distribution */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">3. Portfolio Risk Distribution (Explainable Baseline)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={charts.riskDistribution || []} dataKey="count" nameKey="category" cx="50%" cy="50%" outerRadius={85} label>
                  {(charts.riskDistribution || []).map((entry: { category: string }, index: number) => (
                    <Cell key={index} fill={RISK_COLORS[entry.category] || '#4F46E5'} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 4. Regional Performance */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">4. Overdue Exposure by State</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.regionalPerformance || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="region" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Bar dataKey="overdue" name="Overdue (INR)" fill="#4F46E5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 5. Recovery Performance by Agent */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">5. Recovery Performance by Agent</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.agentPerformance || []} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11, fill: '#172033' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Bar dataKey="recoveredAmount" name="Recovered" fill="#0D9488" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 6. Digital vs Field Recovery */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">6. Digital vs. Field Assisted Recovery</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={charts.digitalVsField || []} dataKey="amount" nameKey="channel" cx="50%" cy="50%" innerRadius={48} outerRadius={85} label>
                  {(charts.digitalVsField || []).map((_: unknown, idx: number) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 7. Monthly Collection Cost */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">7. Estimated Monthly Collection Cost Breakdown</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.collectionCostBreakdown || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val: number) => formatINR(val)} />
                <Bar dataKey="cost" name="Operational Cost (INR)" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 8. Promise-to-Pay Success Rate */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">8. Promise-to-Pay Outcomes ({kpis.ptpSuccessRate ?? 0}% Fulfilled)</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.ptpOutcomes || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" name="Promises" fill="#4F46E5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* High Priority Cases & Recent Audit Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#172033]">High-Priority Cases</h3>
            <Link to="/cases" className="text-xs font-medium text-[#4F46E5] hover:underline">View All</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                  <th className="pb-2 font-medium">Case</th>
                  <th className="pb-2 font-medium">Borrower</th>
                  <th className="pb-2 font-medium">Overdue</th>
                  <th className="pb-2 font-medium">DPD</th>
                  <th className="pb-2 font-medium">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(data?.highPriorityCases || []).map((c: { id: string; caseNumber: string; customerName: string; city: string; overdueAmount: number; dpd: number; riskCategory: string }) => (
                  <tr key={c.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 font-medium text-[#4F46E5]">{c.caseNumber}</td>
                    <td className="py-2.5">
                      <p className="font-medium text-[#172033]">{c.customerName}</p>
                      <p className="text-[11px] text-slate-500">{c.city}</p>
                    </td>
                    <td className="py-2.5 font-semibold">{formatINR(c.overdueAmount)}</td>
                    <td className="py-2.5">{c.dpd}d</td>
                    <td className="py-2.5">
                      <Badge tone={getRiskBadgeTone(c.riskCategory)}>{c.riskCategory}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#172033]">Recent Recovery Audit Trail</h3>
            <Link to="/compliance" className="text-xs font-medium text-[#4F46E5] hover:underline">Full Audit Log</Link>
          </div>
          <div className="space-y-2.5 max-h-72 overflow-y-auto">
            {(data?.recentActivities || []).map((a: { id: string; action: string; actorEmail?: string; entityType: string; createdAt: string }) => (
              <div key={a.id} className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-[#172033]">{formatEnumLabel(a.action)}</p>
                  <p className="text-[11px] text-slate-500">{a.actorEmail || 'System'} • {a.entityType}</p>
                </div>
                <span className="text-[11px] text-slate-400 whitespace-nowrap">{formatDateTime(a.createdAt)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
