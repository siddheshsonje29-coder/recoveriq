export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getRiskBadgeTone(cat?: string | null): 'green' | 'amber' | 'orange' | 'red' | 'slate' {
  switch (cat) {
    case 'LOW':
      return 'green';
    case 'MEDIUM':
      return 'amber';
    case 'HIGH':
      return 'orange';
    case 'CRITICAL':
      return 'red';
    default:
      return 'slate';
  }
}

export function getStatusBadgeTone(status?: string | null): 'green' | 'amber' | 'indigo' | 'red' | 'teal' | 'slate' {
  if (!status) return 'slate';
  if (['CASE_RESOLVED', 'SUCCESSFUL', 'FULFILLED', 'CHECKED_OUT', 'APPROVED'].includes(status)) return 'green';
  if (['FAILED', 'BROKEN', 'BLOCKED_BY_POLICY', 'ESCALATED', 'DISPUTED', 'REJECTED'].includes(status)) return 'red';
  if (['FINANCIAL_HARDSHIP_REVIEW', 'MANAGER_REVIEW', 'PENDING_CONFIRMATION', 'RECONCILIATION_REQUIRED'].includes(status)) return 'amber';
  if (['PAYMENT_VERIFIED', 'ACTIVE', 'CHECKED_IN', 'SIMULATED'].includes(status)) return 'teal';
  return 'indigo';
}

export function formatEnumLabel(val?: string | null): string {
  if (!val) return '—';
  return val.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()).replace(/\B\w+/g, (l) => l.toLowerCase());
}
