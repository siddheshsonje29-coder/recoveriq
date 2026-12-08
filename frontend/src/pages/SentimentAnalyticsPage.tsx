import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, PageHeader, Select } from '../components/ui';
import { formatEnumLabel } from '../utils/format';

const COLORS = ['#4F46E5', '#0D9488', '#F59E0B', '#EF4444', '#6366F1', '#14B8A6'];

export default function SentimentAnalyticsPage() {
  const [text, setText] = useState('I lost my job and cannot pay right now.');
  const [language, setLanguage] = useState<'en' | 'hi' | 'mr'>('en');
  const [liveResult, setLiveResult] = useState<Record<string, unknown> | null>(null);

  const { data } = useQuery({
    queryKey: ['sentiment-analytics'],
    queryFn: async () => (await api.get('/analytics/sentiment')).data,
  });

  const handleAnalyze = async () => {
    const res = await api.post('/voice/analyze', { text, language });
    setLiveResult(res.data.sentiment);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Multilingual Borrower Sentiment Analytics"
        description="Aggregated English, Hindi & Marathi transcript sentiment trends. Hardship & language are never used as individual credit scores."
      />

      {/* Live Analyzer */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="w-4 h-4 text-[#4F46E5]" />
          <h2 className="text-sm font-semibold text-[#172033]">Interactive Multilingual Sentiment & Commitment Analyzer</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          <div className="lg:col-span-2">
            <input
              className="w-full bg-white border border-[#E2E8F0] rounded-lg px-3 py-2 text-sm"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Enter English, Hindi, or Marathi borrower reply..."
            />
          </div>
          <Select value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'mr')}>
            <option value="en">English (EN)</option>
            <option value="hi">Hindi (HI)</option>
            <option value="mr">Marathi (MR)</option>
          </Select>
          <Button onClick={handleAnalyze}>Analyze Sentiment</Button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { label: 'EN Positive', lang: 'en', txt: 'I will clear my EMI next Monday.' },
            { label: 'EN Hardship', lang: 'en', txt: 'I lost my job and cannot pay right now.' },
            { label: 'HI Positive', lang: 'hi', txt: 'मैं अगले सोमवार को भुगतान कर दूंगा।' },
            { label: 'MR Hardship', lang: 'mr', txt: 'माझी नोकरी गेली आहे आणि सध्या आर्थिक अडचण आहे.' },
          ].map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setText(ex.txt);
                setLanguage(ex.lang as 'en' | 'hi' | 'mr');
              }}
              className="text-xs px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-700 cursor-pointer"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {liveResult && (
          <div className="mt-4 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-slate-500">Classified Sentiment</p>
              <Badge tone="indigo" className="mt-1">{formatEnumLabel(String(liveResult.sentiment_label))}</Badge>
            </div>
            <div>
              <p className="text-slate-500">Extracted Commitment</p>
              <p className="font-semibold text-[#172033] mt-1">{String(liveResult.extracted_commitment || 'None detected')}</p>
            </div>
            <div>
              <p className="text-slate-500">Recommended Next Action</p>
              <p className="font-medium text-[#0D9488] mt-1">{String(liveResult.recommended_action)}</p>
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">Overall Sentiment Distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.sentimentDistribution || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#4F46E5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-semibold text-[#172033] mb-4">Language Distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data?.languageDistribution || []} dataKey="count" nameKey="language" cx="50%" cy="50%" outerRadius={85} label>
                  {(data?.languageDistribution || []).map((_: unknown, i: number) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-[#172033] mb-3">Recent Analyzed Borrower Interactions</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">Language</th>
                <th className="pb-2">Region</th>
                <th className="pb-2">Statement</th>
                <th className="pb-2">Sentiment</th>
                <th className="pb-2">Recommended Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.recentAnalyses || []).map((a: { id: string; language: string; city: string; state: string; sourceText: string; sentimentLabel: string; recommendedAction: string }) => (
                <tr key={a.id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5"><Badge tone="slate">{a.language.toUpperCase()}</Badge></td>
                  <td className="py-2.5 text-slate-600">{a.city}, {a.state}</td>
                  <td className="py-2.5 font-medium text-[#172033] max-w-xs">{a.sourceText}</td>
                  <td className="py-2.5"><Badge tone="indigo">{formatEnumLabel(a.sentimentLabel)}</Badge></td>
                  <td className="py-2.5 text-slate-600">{a.recommendedAction}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
