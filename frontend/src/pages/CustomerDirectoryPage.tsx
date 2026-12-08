import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Download, Plus, Search } from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Skeleton } from '../components/ui';
import { CustomerSummary } from '../types';
import { formatEnumLabel, formatINR, getRiskBadgeTone, getStatusBadgeTone } from '../utils/format';

export default function CustomerDirectoryPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [riskCategory, setRiskCategory] = useState('');
  const [city, setCity] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    externalCustomerId: `CUST-${Date.now().toString().slice(-5)}`,
    fullName: '',
    phone: '+91-9820012345',
    email: '',
    address: '12 Linking Road, Bandra',
    pinCode: '400001',
    city: 'Mumbai',
    state: 'Maharashtra',
    preferredLanguage: 'en',
    loanAccountNumber: `LN-RIQ-${Date.now().toString().slice(-6)}`,
    loanType: 'Personal Loan',
    principalAmount: 180000,
    outstandingAmount: 64000,
    emiAmount: 8000,
    dueDate: new Date(Date.now() - 25 * 86400000).toISOString().slice(0, 10),
    missedEmiCount: 1,
    dpd: 25,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['customers', search, riskCategory, city, page],
    queryFn: async () =>
      (
        await api.get('/customers', {
          params: { page, pageSize: 15, search, riskCategory, city },
        })
      ).data,
  });

  const handleExportCsv = () => {
    const rows = (data?.customers || []) as CustomerSummary[];
    const header = 'CustomerID,Name,LoanAccount,City,Outstanding,DPD,RiskScore,RiskCategory,Status\n';
    const body = rows
      .map(
        (c) =>
          `${c.externalCustomerId},"${c.fullName}",${c.loanAccountNumber || ''},${c.city},${c.outstandingAmount},${c.dpd},${c.riskScore ?? ''},${c.riskCategory || ''},${c.recoveryStatus || ''}`
      )
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recoveriq_customers_export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/customers', {
        ...form,
        principalAmount: Number(form.principalAmount),
        outstandingAmount: Number(form.outstandingAmount),
        emiAmount: Number(form.emiAmount),
        missedEmiCount: Number(form.missedEmiCount),
        dpd: Number(form.dpd),
      });
      toast.success('Borrower, loan account, recovery case & risk assessment created!');
      setCreateOpen(false);
      queryClient.invalidateQueries({ queryKey: ['customers'] });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to create customer');
    }
  };

  const isManagerOrAdmin = user?.role !== 'FIELD_AGENT';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer & Loan Directory"
        description="Searchable borrower portfolio with DPD, explainable risk score, recovery status, and 9-tab dossier."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="w-4 h-4" /> Export CSV
            </Button>
            {isManagerOrAdmin && (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus className="w-4 h-4" /> Add Customer
              </Button>
            )}
          </>
        }
      />

      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <Input
              className="pl-9"
              placeholder="Search by name, Customer ID, Loan Account, phone..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select value={riskCategory} onChange={(e) => { setRiskCategory(e.target.value); setPage(1); }}>
            <option value="">All Risk Tiers</option>
            <option value="LOW">Low Risk</option>
            <option value="MEDIUM">Medium Risk</option>
            <option value="HIGH">High Risk</option>
            <option value="CRITICAL">Critical Risk</option>
          </Select>
          <Select value={city} onChange={(e) => { setCity(e.target.value); setPage(1); }}>
            <option value="">All Cities</option>
            {['Mumbai', 'Pune', 'Delhi', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Borrower</th>
                  <th className="py-3 px-4 font-semibold">Loan Account</th>
                  <th className="py-3 px-4 font-semibold">Outstanding</th>
                  <th className="py-3 px-4 font-semibold">DPD</th>
                  <th className="py-3 px-4 font-semibold">Risk Score</th>
                  <th className="py-3 px-4 font-semibold">Recovery Status</th>
                  <th className="py-3 px-4 font-semibold">Assigned Agent</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(data?.customers || []).map((c: CustomerSummary) => (
                  <tr key={c.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4">
                      <Link to={`/customers/${c.id}`} className="font-semibold text-[#172033] hover:text-[#4F46E5]">
                        {c.fullName}
                      </Link>
                      <p className="text-[11px] text-slate-500">{c.externalCustomerId} • {c.city}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium">{c.loanAccountNumber || '—'}</p>
                      <p className="text-[11px] text-slate-500">{c.loanType}</p>
                    </td>
                    <td className="py-3 px-4 font-semibold">{formatINR(c.outstandingAmount)}</td>
                    <td className="py-3 px-4 font-semibold">{c.dpd} days</td>
                    <td className="py-3 px-4">
                      <Badge tone={getRiskBadgeTone(c.riskCategory)}>
                        {c.riskScore ?? '—'}/100 ({c.riskCategory || 'N/A'})
                      </Badge>
                    </td>
                    <td className="py-3 px-4">
                      <Badge tone={getStatusBadgeTone(c.recoveryStatus)}>{formatEnumLabel(c.recoveryStatus)}</Badge>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{c.assignedAgent?.fullName || 'Unassigned'}</td>
                    <td className="py-3 px-4 text-right">
                      <Link to={`/customers/${c.id}`}>
                        <Button size="sm" variant="outline">Open Dossier</Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-slate-500">
          <span>Showing page {page} • Total {data?.total ?? 0} borrowers</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={(data?.customers?.length || 0) < 15} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Manual Borrower & Loan Entry" maxWidth="max-w-2xl">
        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Customer ID</label>
            <Input required value={form.externalCustomerId} onChange={(e) => setForm({ ...form, externalCustomerId: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Full Name</label>
            <Input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="e.g. Rajeshwari Nair" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Phone</label>
            <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">City</label>
            <Input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Loan Account Number</label>
            <Input required value={form.loanAccountNumber} onChange={(e) => setForm({ ...form, loanAccountNumber: e.target.value })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Outstanding Amount (INR)</label>
            <Input type="number" required value={form.outstandingAmount} onChange={(e) => setForm({ ...form, outstandingAmount: Number(e.target.value) })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">EMI Amount (INR)</label>
            <Input type="number" required value={form.emiAmount} onChange={(e) => setForm({ ...form, emiAmount: Number(e.target.value) })} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Days Past Due (DPD)</label>
            <Input type="number" required value={form.dpd} onChange={(e) => setForm({ ...form, dpd: Number(e.target.value) })} />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 mt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Save & Run Risk Assessment</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
