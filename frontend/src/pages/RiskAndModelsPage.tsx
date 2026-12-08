import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { Badge, Button, Card, PageHeader } from '../components/ui';
import { formatDateTime } from '../utils/format';

export default function RiskAndModelsPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['risk-models-overview'],
    queryFn: async () => (await api.get('/risk/models/overview')).data,
  });

  const handleBulkAssess = async () => {
    try {
      const { data: res } = await api.post('/risk/bulk-assess');
      toast.success(`Re-scored ${res.count} borrower accounts using active baseline model.`);
      queryClient.invalidateQueries({ queryKey: ['risk-models-overview'] });
      queryClient.invalidateQueries({ queryKey: ['executive-analytics'] });
    } catch {
      toast.error('Bulk risk assessment failed');
    }
  };

  const handleActivate = async (id: string) => {
    try {
      const { data: res } = await api.post(`/risk/models/${id}/activate`);
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ['risk-models-overview'] });
    } catch {
      toast.error('Only Executive Admin can switch active model versions');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Risk Engine & Model Governance"
        description="Transparent configurable baseline risk scoring, evaluation metrics, human override logs, and version rollback."
        actions={
          <Button onClick={handleBulkAssess}>
            <RefreshCw className="w-4 h-4" /> Run Bulk Risk Assessment
          </Button>
        }
      />

      <Card className="p-5 bg-teal-50/50 border-teal-200 text-xs text-teal-900 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#0D9488] shrink-0" />
        <div>
          <p className="font-semibold">Responsible & Explainable AI Guarantee</p>
          <p className="mt-1">
            RecoverIQ uses a clearly labeled configurable rule-based baseline scoring model (0–30 Low, 31–60 Medium, 61–80 High, 81–100 Critical). Protected characteristics (caste, religion, ethnicity, gender) are never used, and unreviewed feedback never auto-deploys models.
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {(data?.models || []).map((m: {
          id: string;
          modelName: string;
          version: string;
          modelType: string;
          description: string;
          isActive: boolean;
          deployedAt: string;
          evaluations: Array<{ sampleSize: number; accuracy: number; driftScore: number; overrideRate: number; notes: string }>;
        }) => {
          const ev = m.evaluations?.[0];
          return (
            <Card key={m.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#172033]">{m.modelName} v{m.version}</h3>
                  <p className="text-[11px] text-slate-500">{m.modelType}</p>
                </div>
                <Badge tone={m.isActive ? 'green' : 'slate'}>{m.isActive ? 'Active' : 'Archived'}</Badge>
              </div>
              <p className="text-xs text-slate-600">{m.description}</p>
              {ev && (
                <div className="grid grid-cols-4 gap-2 p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
                  <div><p className="text-slate-500">Samples</p><p className="font-bold">{ev.sampleSize}</p></div>
                  <div><p className="text-slate-500">Accuracy</p><p className="font-bold">{(Number(ev.accuracy) * 100).toFixed(1)}%</p></div>
                  <div><p className="text-slate-500">Drift</p><p className="font-bold">{Number(ev.driftScore).toFixed(3)}</p></div>
                  <div><p className="text-slate-500">Overrides</p><p className="font-bold">{(Number(ev.overrideRate) * 100).toFixed(1)}%</p></div>
                </div>
              )}
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-400">Deployed {formatDateTime(m.deployedAt)}</span>
                {!m.isActive && user?.role === 'EXECUTIVE_ADMIN' && (
                  <Button size="sm" variant="outline" onClick={() => handleActivate(m.id)}>
                    <RotateCcw className="w-3.5 h-3.5" /> Rollback / Activate
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
