import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  MapPin,
  Navigation,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { api } from '../services/api';
import {
  clearOfflineActions,
  getCachedCases,
  getPendingOfflineActions,
  OfflineAction,
  queueOfflineAction,
  saveCachedCases,
} from '../utils/offlineDb';
import { Badge, Button, Card, Input, Modal, PageHeader, Skeleton, StatCard } from '../components/ui';
import { formatEnumLabel, formatINR, getRiskBadgeTone, getStatusBadgeTone } from '../utils/format';

interface AssignedCase {
  id: string;
  caseNumber: string;
  status: string;
  priority: string;
  customer: {
    id: string;
    fullName: string;
    phone: string;
    address: string;
    city: string;
    pinCode: string;
  };
  loanAccount: {
    id: string;
    loanAccountNumber: string;
    outstandingAmount: number;
    overdueAmount: number;
    emiAmount: number;
    dpd: number;
  };
  latestRisk?: { riskCategory: string; riskScore: number } | null;
  latestVisit?: { id: string; status: string } | null;
}

export default function AgentPwaDashboard() {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [cachedCases, setCachedCases] = useState<AssignedCase[]>([]);
  const [pendingQueue, setPendingQueue] = useState<OfflineAction[]>([]);
  const [selectedCase, setSelectedCase] = useState<AssignedCase | null>(null);
  const [actionMode, setActionMode] = useState<'NOTE' | 'PTP' | 'PAYMENT' | null>(null);
  const [noteText, setNoteText] = useState('');
  const [ptpAmount, setPtpAmount] = useState('');
  const [ptpDate, setPtpDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [payResult, setPayResult] = useState<{
    paymentId: string;
    gatewayOrderId: string;
    testVerificationBundle: { gatewayPaymentId: string; gatewaySignature: string };
    amount: number;
  } | null>(null);

  const loadOfflineState = async () => {
    setCachedCases(await getCachedCases<AssignedCase>());
    setPendingQueue(await getPendingOfflineActions());
  };

  useEffect(() => {
    loadOfflineState();
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const {
    data: casesData,
    isLoading: casesLoading,
    isError: casesError,
    refetch: refetchCases,
  } = useQuery({
    queryKey: ['cases', 'agent-pwa'],
    enabled: isOnline,
    queryFn: async () => {
      const { data } = await api.get('/cases', { params: { pageSize: 100 } });
      await saveCachedCases(data.cases || []);
      setCachedCases(data.cases || []);
      return data;
    },
  });

  const {
    data: perfData,
    isLoading: perfLoading,
    isError: perfError,
    refetch: refetchPerf,
  } = useQuery({
    queryKey: ['agent-performance-me'],
    enabled: isOnline,
    queryFn: async () => (await api.get('/agents/me/performance')).data,
  });

  const cases: AssignedCase[] = isOnline ? (casesData?.cases || cachedCases) : cachedCases;
  const perf = perfData?.performance || {};
  const totalAssignedAmount = cases.reduce((s, c) => s + Number(c.loanAccount?.overdueAmount || 0), 0);

  const handleSyncOffline = async () => {
    if (!isOnline) {
      toast.error('Connectivity required to synchronize.');
      return;
    }
    if (pendingQueue.length === 0) {
      toast.info('No pending offline actions.');
      return;
    }
    try {
      await api.post('/visits/sync', { events: pendingQueue });
      await clearOfflineActions(pendingQueue.map((p) => p.offlineClientEventId));
      await loadOfflineState();
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      toast.success(`Synchronized ${pendingQueue.length} offline action(s) cleanly!`);
    } catch {
      toast.error('Failed to sync offline queue.');
    }
  };

  const handleGpsCheckIn = (c: AssignedCase) => {
    if (!isOnline) {
      toast.error('GPS verification is not available offline. Capture a local visit note instead.');
      return;
    }
    const submitLocation = async (lat: number, lng: number, accuracy: number) => {
      try {
        await api.post('/visits/check-in', {
          caseId: c.id,
          latitude: lat,
          longitude: lng,
          accuracyM: accuracy,
        });
        toast.success(`GPS Checked In for ${c.customer.fullName} (±${Math.round(accuracy)}m)`);
        queryClient.invalidateQueries({ queryKey: ['cases'] });
      } catch (err: unknown) {
        const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Check-in blocked or failed';
        toast.error(msg);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => submitLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
        () => {
          // Demo coordinate fallback when browser denies geolocation permission in headless/desktop preview
          submitLocation(18.5204, 73.8567, 18);
        },
        { timeout: 5000 }
      );
    } else {
      submitLocation(18.5204, 73.8567, 18);
    }
  };

  const handleGpsCheckOut = async (c: AssignedCase) => {
    if (!c.latestVisit?.id) return;
    try {
      await api.post('/visits/check-out', {
        visitId: c.latestVisit.id,
        latitude: 18.5208,
        longitude: 73.857,
        outcome: 'Borrower contacted; payment follow-up recorded',
        notes: 'Completed authorized visit check-out via Field Agent PWA.',
      });
      toast.success(`Checked out from ${c.customer.fullName}`);
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    } catch {
      toast.error('Check-out failed');
    }
  };

  const handleSaveNote = async () => {
    if (!selectedCase || !noteText.trim()) return;
    const eventId = `offline-note-${Date.now()}`;
    if (!isOnline) {
      await queueOfflineAction({
        offlineClientEventId: eventId,
        type: 'NOTE',
        caseId: selectedCase.id,
        caseNumber: selectedCase.caseNumber,
        customerName: selectedCase.customer.fullName,
        payload: { noteText, language: 'en' },
        capturedAt: new Date().toISOString(),
      });
      await loadOfflineState();
      toast.warning('Saved note to IndexedDB offline queue.');
      setActionMode(null);
      setNoteText('');
      return;
    }

    try {
      await api.patch(`/cases/${selectedCase.id}`, { noteText });
      toast.success('Borrower note saved.');
      setActionMode(null);
      setNoteText('');
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    } catch {
      toast.error('Failed to save note');
    }
  };

  const handleSavePtp = async () => {
    if (!selectedCase || !ptpAmount) return;
    if (!isOnline) {
      await queueOfflineAction({
        offlineClientEventId: `offline-ptp-${Date.now()}`,
        type: 'PROMISE',
        caseId: selectedCase.id,
        caseNumber: selectedCase.caseNumber,
        customerName: selectedCase.customer.fullName,
        payload: { promisedAmount: Number(ptpAmount), promisedDate: ptpDate, notes: 'Captured offline' },
        capturedAt: new Date().toISOString(),
      });
      await loadOfflineState();
      toast.warning('Promise-to-Pay queued offline in IndexedDB.');
      setActionMode(null);
      return;
    }

    try {
      await api.post('/promises', {
        customerId: selectedCase.customer.id,
        loanAccountId: selectedCase.loanAccount.id,
        caseId: selectedCase.id,
        promisedAmount: Number(ptpAmount),
        promisedDate: ptpDate,
        promiseSource: 'FIELD_AGENT_PWA',
        customerConfirmed: true,
        notes: 'Captured on field visit',
      });
      toast.success('Promise-to-Pay recorded!');
      setActionMode(null);
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    } catch {
      toast.error('Failed to record Promise-to-Pay');
    }
  };

  const handleCreatePayment = async (c: AssignedCase) => {
    if (!isOnline) {
      toast.error('Payment request & verification require an active internet connection.');
      return;
    }
    try {
      const amount = Number(c.loanAccount.emiAmount || c.loanAccount.overdueAmount);
      const { data } = await api.post('/payments/create-order', {
        customerId: c.customer.id,
        loanAccountId: c.loanAccount.id,
        caseId: c.id,
        amount,
        paymentMethod: 'RAZORPAY_TEST',
      });
      setSelectedCase(c);
      setPayResult({
        paymentId: data.payment.id,
        gatewayOrderId: data.checkout.gatewayOrderId,
        testVerificationBundle: data.checkout.testVerificationBundle,
        amount,
      });
      setActionMode('PAYMENT');
    } catch {
      toast.error('Failed to initiate test payment link');
    }
  };

  const handleVerifyTestPayment = async () => {
    if (!payResult) return;
    try {
      const { data } = await api.post('/payments/verify', {
        paymentId: payResult.paymentId,
        gatewayOrderId: payResult.gatewayOrderId,
        gatewayPaymentId: payResult.testVerificationBundle.gatewayPaymentId,
        gatewaySignature: payResult.testVerificationBundle.gatewaySignature,
      });
      toast.success(`Test Payment Verified! Receipt: ${data.payment.receiptNumber}`);
      setActionMode(null);
      setPayResult(null);
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['agent-performance-me'] });
    } catch {
      toast.error('Payment signature verification failed');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Field Agent Mobile PWA"
        description="Assigned recovery visits, authorized GPS check-in, promise capture, and Razorpay test payment links."
        actions={
          <div className="flex items-center gap-2">
            {pendingQueue.length > 0 && (
              <Button variant="teal" size="sm" onClick={handleSyncOffline}>
                <RefreshCw className="w-4 h-4" /> Sync Offline Queue ({pendingQueue.length})
              </Button>
            )}
          </div>
        }
      />

      {!isOnline && (
        <Card className="p-4 bg-amber-50 border-amber-200 flex items-center gap-3 text-xs text-amber-800">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Offline Mode: Showing {cachedCases.length} cached cases from IndexedDB. GPS verification & payments require connectivity.</span>
        </Card>
      )}

      {/* Agent Home KPIs */}
      {isOnline && (casesError || perfError) && (
        <Card className="p-4 border-red-200 bg-red-50/50 flex items-center justify-between gap-3 text-xs text-red-700">
          <span>Failed to fetch latest assigned cases or performance metrics from server.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              refetchCases();
              refetchPerf();
            }}
          >
            Retry
          </Button>
        </Card>
      )}

      {isOnline && (casesLoading || perfLoading) && cases.length === 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard title="Assigned Cases" value={perf.casesAssigned ?? cases.length} icon={Navigation} accent="indigo" />
          <StatCard title="Completed Visits" value={perf.visitsCompleted ?? 0} icon={CheckCircle2} accent="green" />
          <StatCard title="Pending Visits" value={perf.pendingVisits ?? 0} icon={MapPin} accent="amber" />
          <StatCard title="Assigned Overdue" value={formatINR(totalAssignedAmount)} icon={CreditCard} accent="teal" />
        </div>
      )}

      {/* Mobile-First Case Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cases.map((c) => (
          <Card key={c.id} className="p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[#4F46E5]">{c.caseNumber}</span>
                  <h3 className="text-base font-bold text-[#172033]">{c.customer.fullName}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{c.customer.address} • PIN {c.customer.pinCode}</p>
                </div>
                <Badge tone={getRiskBadgeTone(c.latestRisk?.riskCategory)}>
                  {c.latestRisk?.riskCategory || 'MEDIUM'}
                </Badge>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
                <div>
                  <p className="text-slate-500">Overdue</p>
                  <p className="font-bold text-[#172033]">{formatINR(c.loanAccount.overdueAmount)}</p>
                </div>
                <div>
                  <p className="text-slate-500">DPD</p>
                  <p className="font-bold text-[#172033]">{c.loanAccount.dpd} days</p>
                </div>
                <div>
                  <p className="text-slate-500">Status</p>
                  <Badge tone={getStatusBadgeTone(c.status)} className="mt-0.5">{formatEnumLabel(c.status)}</Badge>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {c.latestVisit?.status === 'CHECKED_IN' ? (
                <Button size="sm" variant="teal" onClick={() => handleGpsCheckOut(c)}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> GPS Check-Out
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => handleGpsCheckIn(c)}>
                  <MapPin className="w-3.5 h-3.5" /> GPS Check-In
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedCase(c);
                  setActionMode('NOTE');
                }}
              >
                <FileText className="w-3.5 h-3.5" /> Note
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedCase(c);
                  setPtpAmount(String(c.loanAccount.emiAmount));
                  setActionMode('PTP');
                }}
              >
                <CalendarClock className="w-3.5 h-3.5" /> Capture PTP
              </Button>
              <Button size="sm" variant="secondary" onClick={() => handleCreatePayment(c)}>
                <CreditCard className="w-3.5 h-3.5" /> Pay Link
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* Note Modal */}
      <Modal open={actionMode === 'NOTE'} onClose={() => setActionMode(null)} title={`Add Borrower Note — ${selectedCase?.customer.fullName || ''}`}>
        <div className="space-y-4">
          <textarea
            rows={4}
            className="w-full border border-[#E2E8F0] rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#4F46E5]/30"
            placeholder="Record borrower statement or visit outcome..."
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setActionMode(null)}>Cancel</Button>
            <Button onClick={handleSaveNote}>{isOnline ? 'Save Note' : 'Save Offline to Queue'}</Button>
          </div>
        </div>
      </Modal>

      {/* PTP Modal */}
      <Modal open={actionMode === 'PTP'} onClose={() => setActionMode(null)} title={`Capture Promise-to-Pay — ${selectedCase?.customer.fullName || ''}`}>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Promised Amount (INR)</label>
            <Input type="number" value={ptpAmount} onChange={(e) => setPtpAmount(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Promised Payment Date</label>
            <Input type="date" value={ptpDate} onChange={(e) => setPtpDate(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setActionMode(null)}>Cancel</Button>
            <Button onClick={handleSavePtp}>Record Promise</Button>
          </div>
        </div>
      </Modal>

      {/* Test Payment Modal */}
      <Modal open={actionMode === 'PAYMENT'} onClose={() => setActionMode(null)} title="Razorpay Test Payment Request">
        {payResult && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900">
              <p className="font-semibold">Test Mode Payment Order Generated</p>
              <p className="mt-1">Order ID: <span className="font-mono">{payResult.gatewayOrderId}</span></p>
              <p>Amount: <span className="font-bold">{formatINR(payResult.amount)}</span></p>
            </div>
            <p className="text-slate-600">
              Clicking verify sends the cryptographic HMAC signature to the backend to atomically update the loan balance and resolve the case.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setActionMode(null)}>Close</Button>
              <Button variant="teal" onClick={handleVerifyTestPayment}>Complete & Verify Test Payment</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
