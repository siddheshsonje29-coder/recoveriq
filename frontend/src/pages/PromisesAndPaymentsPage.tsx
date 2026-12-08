import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, CreditCard, Receipt } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, Modal, PageHeader } from '../components/ui';
import { formatDate, formatDateTime, formatEnumLabel, formatINR, getStatusBadgeTone } from '../utils/format';

export default function PromisesAndPaymentsPage({ mode }: { mode: 'promises' | 'payments' }) {
  const queryClient = useQueryClient();
  const [receipt, setReceipt] = useState<Record<string, unknown> | null>(null);
  const [checkoutOrder, setCheckoutOrder] = useState<{
    paymentId: string;
    gatewayOrderId: string;
    amount: number;
    customerName: string;
    testVerificationBundle: { gatewayPaymentId: string; gatewaySignature: string };
  } | null>(null);

  const { data: ptpData } = useQuery({
    queryKey: ['promises'],
    queryFn: async () => (await api.get('/promises')).data,
  });

  const { data: payData } = useQuery({
    queryKey: ['payments'],
    queryFn: async () => (await api.get('/payments')).data,
  });

  const { data: casesData } = useQuery({
    queryKey: ['cases-for-payment'],
    queryFn: async () => (await api.get('/cases', { params: { pageSize: 15 } })).data,
  });

  const handleConfirmPromise = async (id: string) => {
    try {
      await api.post(`/promises/${id}/confirm`);
      toast.success('Promise-to-Pay confirmed as Active.');
      queryClient.invalidateQueries({ queryKey: ['promises'] });
    } catch {
      toast.error('Failed to confirm promise');
    }
  };

  const handleInitiateTestOrder = async (c: {
    id: string;
    customer: { id: string; fullName: string };
    loanAccount: { id: string; emiAmount: number };
  }) => {
    try {
      const { data } = await api.post('/payments/create-order', {
        customerId: c.customer.id,
        loanAccountId: c.loanAccount.id,
        caseId: c.id,
        amount: c.loanAccount.emiAmount,
        paymentMethod: 'RAZORPAY_TEST',
      });
      setCheckoutOrder({
        paymentId: data.payment.id,
        gatewayOrderId: data.checkout.gatewayOrderId,
        amount: data.payment.amount,
        customerName: c.customer.fullName,
        testVerificationBundle: data.checkout.testVerificationBundle,
      });
    } catch {
      toast.error('Failed to create test payment order');
    }
  };

  const handleVerifyPayment = async (simulateFailure = false) => {
    if (!checkoutOrder) return;
    try {
      const { data } = await api.post('/payments/verify', {
        paymentId: checkoutOrder.paymentId,
        gatewayOrderId: checkoutOrder.gatewayOrderId,
        gatewayPaymentId: checkoutOrder.testVerificationBundle.gatewayPaymentId,
        gatewaySignature: checkoutOrder.testVerificationBundle.gatewaySignature,
        simulateFailure,
      });
      toast.success(`Test Payment Verified! Receipt ${data.payment.receiptNumber}. Loan outstanding updated to ${formatINR(data.newOutstanding)}`);
      setCheckoutOrder(null);
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['promises'] });
      queryClient.invalidateQueries({ queryKey: ['executive-analytics'] });
    } catch (err: unknown) {
      toast.error((err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Payment failed');
      setCheckoutOrder(null);
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    }
  };

  const handleOpenReceipt = async (paymentId: string) => {
    const { data } = await api.get(`/payments/${paymentId}/receipt`);
    setReceipt(data.receipt);
  };

  if (mode === 'promises') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Promise-to-Pay (PTP) Management"
          description="Track borrower commitments. Promises are marked Fulfilled ONLY after verified backend payment settlement."
        />
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
                <tr>
                  <th className="py-3 px-4">Borrower</th>
                  <th className="py-3 px-4">Loan Account</th>
                  <th className="py-3 px-4">Promised Amount</th>
                  <th className="py-3 px-4">Promised Date</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(ptpData?.promises || []).map((p: {
                  id: string;
                  promisedAmount: number;
                  promisedDate: string;
                  promiseSource: string;
                  status: string;
                  customer: { fullName: string };
                  loanAccount: { loanAccountNumber: string };
                }) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-semibold">{p.customer?.fullName}</td>
                    <td className="py-3 px-4">{p.loanAccount?.loanAccountNumber}</td>
                    <td className="py-3 px-4 font-bold">{formatINR(p.promisedAmount)}</td>
                    <td className="py-3 px-4">{formatDate(p.promisedDate)}</td>
                    <td className="py-3 px-4 text-slate-500">{p.promiseSource}</td>
                    <td className="py-3 px-4"><Badge tone={getStatusBadgeTone(p.status)}>{formatEnumLabel(p.status)}</Badge></td>
                    <td className="py-3 px-4 text-right">
                      {p.status === 'PENDING_CONFIRMATION' && (
                        <Button size="sm" variant="teal" onClick={() => handleConfirmPromise(p.id)}>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirm PTP
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Collection & Cryptographic Verification"
        description="Razorpay Test-Mode checkout, signed HMAC verification, atomic balance reconciliation, and digital receipts."
        actions={
          casesData?.cases?.[0] && (
            <Button onClick={() => handleInitiateTestOrder(casesData.cases[0])}>
              <CreditCard className="w-4 h-4" /> New Test Payment Checkout
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-left text-slate-500">
              <tr>
                <th className="py-3 px-4">Txn Ref</th>
                <th className="py-3 px-4">Borrower</th>
                <th className="py-3 px-4">Loan Account</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Verified At</th>
                <th className="py-3 px-4 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(payData?.payments || []).map((p: {
                id: string;
                transactionReference: string;
                amount: number;
                paymentMethod: string;
                isTestPayment: boolean;
                status: string;
                verifiedAt?: string;
                customer: { fullName: string };
                loanAccount: { loanAccountNumber: string };
              }) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-mono">{p.transactionReference}</td>
                  <td className="py-3 px-4 font-semibold">{p.customer?.fullName}</td>
                  <td className="py-3 px-4">{p.loanAccount?.loanAccountNumber}</td>
                  <td className="py-3 px-4 font-bold">{formatINR(p.amount)}</td>
                  <td className="py-3 px-4">{p.paymentMethod} {p.isTestPayment ? <Badge tone="amber">TEST</Badge> : null}</td>
                  <td className="py-3 px-4"><Badge tone={getStatusBadgeTone(p.status)}>{p.status}</Badge></td>
                  <td className="py-3 px-4 text-slate-500">{formatDateTime(p.verifiedAt)}</td>
                  <td className="py-3 px-4 text-right">
                    {p.status === 'SUCCESSFUL' && (
                      <Button size="sm" variant="outline" onClick={() => handleOpenReceipt(p.id)}>
                        <Receipt className="w-3.5 h-3.5" /> Receipt
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!checkoutOrder} onClose={() => setCheckoutOrder(null)} title="Razorpay Test-Mode Payment Verification">
        {checkoutOrder && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
              <p><strong>Borrower:</strong> {checkoutOrder.customerName}</p>
              <p><strong>Amount:</strong> {formatINR(checkoutOrder.amount)}</p>
              <p><strong>Gateway Order ID:</strong> <span className="font-mono">{checkoutOrder.gatewayOrderId}</span></p>
              <p className="text-amber-700 font-medium pt-1">Clearly labeled Test Payment — no real funds moved.</p>
            </div>
            <div className="flex justify-between gap-2">
              <Button variant="danger" onClick={() => handleVerifyPayment(true)}>Simulate Failure</Button>
              <Button variant="teal" onClick={() => handleVerifyPayment(false)}>Verify Signature & Settle</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!receipt} onClose={() => setReceipt(null)} title="Official RecoverIQ Digital Receipt (Test Mode)">
        {receipt && (
          <div className="space-y-3 text-xs border border-[#E2E8F0] rounded-xl p-4 bg-[#F8FAFC]">
            <div className="flex justify-between items-center border-b border-[#E2E8F0] pb-2">
              <span className="font-bold text-sm text-[#4F46E5]">RecoverIQ</span>
              <Badge tone="amber">TEST RECEIPT</Badge>
            </div>
            <p><strong>Receipt Number:</strong> {String(receipt.receiptNumber)}</p>
            <p><strong>Transaction Ref:</strong> {String(receipt.transactionReference)}</p>
            <p><strong>Borrower:</strong> {String(receipt.customerName)} ({String(receipt.customerId)})</p>
            <p><strong>Loan Account:</strong> {String(receipt.loanAccountNumber)}</p>
            <p><strong>Paid Amount:</strong> {formatINR(Number(receipt.amount))}</p>
            <p><strong>Remaining Outstanding:</strong> {formatINR(Number(receipt.remainingOutstanding))}</p>
            <p><strong>Verified At:</strong> {formatDateTime(String(receipt.verifiedAt))}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
