import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, PageHeader } from '../components/ui';
import { formatDateTime, formatINR } from '../utils/format';

export default function ImportDataPage() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [activeBatch, setActiveBatch] = useState<{
    batch: { id: string; fileName: string; totalRows: number; validRows: number; duplicateRows: number; errorRows: number; status: string };
    preview: Array<Record<string, unknown>>;
    errors: Array<{ rowNumber: number; customer_id: string; loan_account_number: string; reason: string }>;
  } | null>(null);

  const { data: history } = useQuery({
    queryKey: ['import-history'],
    queryFn: async () => (await api.get('/imports')).data,
  });

  const handleDownloadTemplate = async () => {
    const res = await api.get('/imports/template', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recoveriq_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadErrors = async (batchId: string) => {
    try {
      const res = await api.get(`/imports/${batchId}/errors`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `import_errors_${batchId.slice(0, 8)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download error report');
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post('/imports/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setActiveBatch(data);
      toast.success(`Validated ${data.batch.totalRows} rows (${data.batch.validRows} valid, ${data.batch.errorRows} errors)`);
      queryClient.invalidateQueries({ queryKey: ['import-history'] });
    } catch {
      toast.error('Failed to upload and validate file');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!activeBatch) return;
    setConfirming(true);
    try {
      const { data } = await api.post(`/imports/${activeBatch.batch.id}/confirm`);
      toast.success(`Imported ${data.importedCount} accounts, generated cases & ran AI Risk Scoring!`);
      setActiveBatch(null);
      setFile(null);
      queryClient.invalidateQueries({ queryKey: ['import-history'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    } catch {
      toast.error('Failed to confirm import batch');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer & Loan Data Intake"
        description="Upload CSV/Excel overdue portfolios, validate duplicates and missing fields, preview records, and auto-trigger AI risk scoring."
        actions={
          <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
            <Download className="w-4 h-4" /> Download Sample CSV Template
          </Button>
        }
      />

      <Card className="p-6">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-2 border-dashed border-[#E2E8F0] rounded-xl p-6 bg-[#F8FAFC]">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 text-[#4F46E5] flex items-center justify-center">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#172033]">Select CSV or Excel (.xlsx) Borrower Portfolio</p>
              <p className="text-xs text-slate-500">Silent overwrites of existing loans are strictly prevented; duplicates are flagged automatically.</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-[#E2E8F0] file:bg-white file:text-xs file:font-semibold"
            />
            <Button onClick={handleUpload} disabled={!file || uploading}>
              <Upload className="w-4 h-4" /> {uploading ? 'Validating...' : 'Validate & Preview'}
            </Button>
          </div>
        </div>
      </Card>

      {activeBatch && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#172033]">Import Preview: {activeBatch.batch.fileName}</h2>
              <Badge tone="green">{activeBatch.batch.validRows} Valid</Badge>
              <Badge tone="red">{activeBatch.batch.errorRows} Errors / Duplicates</Badge>
            </div>
            <div className="flex gap-2">
              {activeBatch.errors.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => handleDownloadErrors(activeBatch.batch.id)}>
                  <Download className="w-3.5 h-3.5" /> Error Report CSV
                </Button>
              )}
              <Button variant="teal" disabled={activeBatch.batch.validRows === 0 || confirming} onClick={handleConfirmImport}>
                <CheckCircle2 className="w-4 h-4" /> {confirming ? 'Importing...' : 'Confirm Import & Run AI Risk'}
              </Button>
            </div>
          </div>

          {activeBatch.preview.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                    <th className="pb-2">Customer ID</th>
                    <th className="pb-2">Name</th>
                    <th className="pb-2">Loan Account</th>
                    <th className="pb-2">City</th>
                    <th className="pb-2">Outstanding</th>
                    <th className="pb-2">DPD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {activeBatch.preview.map((r, i) => (
                    <tr key={i}>
                      <td className="py-2 font-mono">{String(r.customer_id)}</td>
                      <td className="py-2 font-semibold">{String(r.full_name)}</td>
                      <td className="py-2">{String(r.loan_account_number)}</td>
                      <td className="py-2">{String(r.city)}</td>
                      <td className="py-2">{formatINR(Number(r.outstanding_amount))}</td>
                      <td className="py-2">{String(r.dpd)}d</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeBatch.errors.length > 0 && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 space-y-1">
              <p className="font-semibold">Detected Validation & Duplicate Issues:</p>
              {activeBatch.errors.map((err, i) => (
                <p key={i}>Row {err.rowNumber} ({err.loan_account_number || err.customer_id}): {err.reason}</p>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-[#172033] mb-3">Import Batch History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">File Name</th>
                <th className="pb-2">Uploaded By</th>
                <th className="pb-2">Total</th>
                <th className="pb-2">Imported</th>
                <th className="pb-2">Errors</th>
                <th className="pb-2">Status</th>
                <th className="pb-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(history?.batches || []).map((b: { id: string; fileName: string; totalRows: number; importedRows: number; errorRows: number; status: string; createdAt: string; uploadedBy?: { fullName: string } }) => (
                <tr key={b.id}>
                  <td className="py-2.5 font-medium">{b.fileName}</td>
                  <td className="py-2.5 text-slate-600">{b.uploadedBy?.fullName || '—'}</td>
                  <td className="py-2.5">{b.totalRows}</td>
                  <td className="py-2.5 font-semibold text-emerald-700">{b.importedRows}</td>
                  <td className="py-2.5 text-red-600">{b.errorRows}</td>
                  <td className="py-2.5"><Badge tone={b.status === 'COMPLETED' ? 'green' : 'indigo'}>{b.status}</Badge></td>
                  <td className="py-2.5 text-slate-400">{formatDateTime(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
