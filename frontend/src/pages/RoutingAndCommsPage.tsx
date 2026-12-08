import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { GitBranch, Send } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, PageHeader, Select } from '../components/ui';
import { formatDateTime, formatEnumLabel } from '../utils/format';

export default function RoutingAndCommsPage() {
  const queryClient = useQueryClient();
  const [customerId, setCustomerId] = useState('');
  const [channel, setChannel] = useState<'SMS' | 'WHATSAPP' | 'EMAIL'>('WHATSAPP');
  const [language, setLanguage] = useState<'en' | 'hi' | 'mr'>('en');
  const [messageBody, setMessageBody] = useState(
    'Dear Customer, this is a reminder that your EMI payment is pending. Please use the official payment link or contact the authorized support team for assistance.'
  );

  const { data: rulesData } = useQuery({
    queryKey: ['routing-rules'],
    queryFn: async () => (await api.get('/routing/rules')).data,
  });

  const { data: commsData } = useQuery({
    queryKey: ['communications-list'],
    queryFn: async () => (await api.get('/communications')).data,
  });

  const { data: templatesData } = useQuery({
    queryKey: ['comm-templates'],
    queryFn: async () => (await api.get('/communications/templates')).data,
  });

  const { data: custData } = useQuery({
    queryKey: ['customers-comms'],
    queryFn: async () => (await api.get('/customers', { params: { pageSize: 25 } })).data,
  });

  const handleSend = async (bypassQuiet = true) => {
    const cid = customerId || custData?.customers?.[0]?.id;
    if (!cid) return;
    try {
      const { data } = await api.post('/communications/send', {
        customerId: cid,
        channel,
        language,
        messageBody,
        bypassQuietHoursDemo: bypassQuiet,
      });
      toast.success(`Communication dispatched via ${data.dispatch.provider} (${data.communication.status})`);
      queryClient.invalidateQueries({ queryKey: ['communications-list'] });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Blocked or failed';
      toast.error(msg);
      queryClient.invalidateQueries({ queryKey: ['communications-list'] });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recovery Routing & Digital Communication Center"
        description="Channel decision matrix and multilingual SMS / WhatsApp / Email simulation with live compliance policy gating."
      />

      {/* Routing Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {(rulesData?.routingMatrix || []).map((r: { riskCategory: string; channels: string[]; description: string }) => (
          <Card key={r.riskCategory} className="p-4 space-y-2">
            <div className="flex items-center justify-between">
              <Badge tone={r.riskCategory === 'LOW' ? 'green' : r.riskCategory === 'MEDIUM' ? 'amber' : 'red'}>
                {r.riskCategory} RISK
              </Badge>
              <GitBranch className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-xs font-semibold text-[#172033]">{r.channels.join(' • ')}</p>
            <p className="text-xs text-slate-500">{r.description}</p>
          </Card>
        ))}
      </div>

      {/* Send Multilingual Simulated Communication */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#172033]">Dispatch Policy-Checked Reminder (Simulation Adapter)</h2>
          <Badge tone="teal">EN • HI • MR Templates</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <Select value={customerId || custData?.customers?.[0]?.id || ''} onChange={(e) => setCustomerId(e.target.value)}>
            {(custData?.customers || []).map((c: { id: string; fullName: string; disputeFlag: boolean }) => (
              <option key={c.id} value={c.id}>
                {c.fullName} {c.disputeFlag ? '[Dispute Flagged]' : ''}
              </option>
            ))}
          </Select>
          <Select value={channel} onChange={(e) => setChannel(e.target.value as 'SMS' | 'WHATSAPP' | 'EMAIL')}>
            <option value="WHATSAPP">WhatsApp Business (Simulation)</option>
            <option value="SMS">SMS Gateway (Simulation)</option>
            <option value="EMAIL">Email (Nodemailer)</option>
          </Select>
          <Select
            value={language}
            onChange={(e) => {
              const lang = e.target.value as 'en' | 'hi' | 'mr';
              setLanguage(lang);
              const tpl = (templatesData?.templates || []).find((t: { language: string; body: string }) => t.language === lang);
              if (tpl) setMessageBody(tpl.body);
            }}
          >
            <option value="en">English</option>
            <option value="hi">Hindi (हिन्दी)</option>
            <option value="mr">Marathi (मराठी)</option>
          </Select>
        </div>

        <textarea
          rows={3}
          className="w-full border border-[#E2E8F0] rounded-lg p-3 text-sm bg-white"
          value={messageBody}
          onChange={(e) => setMessageBody(e.target.value)}
        />

        <div className="flex flex-wrap gap-2">
          <Button onClick={() => handleSend(true)}>
            <Send className="w-4 h-4" /> Send Reminder (Permitted Window)
          </Button>
          <Button variant="outline" onClick={() => handleSend(false)}>
            Test Live IST Clock Policy Check
          </Button>
        </div>
      </Card>

      {/* Communication History */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold text-[#172033] mb-3">Communication & Delivery Logs</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">Borrower</th>
                <th className="pb-2">Channel</th>
                <th className="pb-2">Lang</th>
                <th className="pb-2">Status</th>
                <th className="pb-2">Message</th>
                <th className="pb-2">Sent At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(commsData?.communications || []).slice(0, 25).map((cm: {
                id: string;
                channel: string;
                language: string;
                status: string;
                messageBody: string;
                createdAt: string;
                customer?: { fullName: string };
              }) => (
                <tr key={cm.id}>
                  <td className="py-2.5 font-semibold">{cm.customer?.fullName}</td>
                  <td className="py-2.5"><Badge tone="indigo">{cm.channel}</Badge></td>
                  <td className="py-2.5">{cm.language.toUpperCase()}</td>
                  <td className="py-2.5">
                    <Badge tone={cm.status === 'BLOCKED_BY_POLICY' ? 'red' : 'teal'}>{formatEnumLabel(cm.status)}</Badge>
                  </td>
                  <td className="py-2.5 max-w-md text-slate-600">{cm.messageBody}</td>
                  <td className="py-2.5 text-slate-400">{formatDateTime(cm.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
