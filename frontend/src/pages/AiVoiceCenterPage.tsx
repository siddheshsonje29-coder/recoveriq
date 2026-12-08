import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bot, Mic, Play, Volume2 } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Button, Card, PageHeader, Select } from '../components/ui';
import { formatDateTime, formatEnumLabel } from '../utils/format';

export default function AiVoiceCenterPage() {
  const queryClient = useQueryClient();
  const [customerId, setCustomerId] = useState('');
  const [language, setLanguage] = useState<'en' | 'hi' | 'mr'>('en');
  const [utterance, setUtterance] = useState('I am facing a temporary financial problem. I can pay next Monday.');
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState<Record<string, unknown> | null>(null);

  const { data: custData } = useQuery({
    queryKey: ['customers-voice-dropdown'],
    queryFn: async () => (await api.get('/customers', { params: { pageSize: 25 } })).data,
  });

  const { data: historyData } = useQuery({
    queryKey: ['voice-history'],
    queryFn: async () => (await api.get('/voice/history')).data,
  });

  const speakText = (text: string, lang: 'en' | 'hi' | 'mr') => {
    if (!('speechSynthesis' in window)) {
      toast.info('Browser Speech Synthesis unavailable; displaying simulated audio text.');
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'hi' ? 'hi-IN' : lang === 'mr' ? 'mr-IN' : 'en-IN';
    window.speechSynthesis.speak(u);
  };

  const handleBrowserMic = () => {
    const SpeechRec = (window as unknown as { webkitSpeechRecognition?: new () => unknown; SpeechRecognition?: new () => unknown }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.info('Web Speech Recognition is not supported in this browser; type or pick a sample borrower response.');
      return;
    }
    const rec = new SpeechRec() as { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void };
    rec.lang = language === 'hi' ? 'hi-IN' : language === 'mr' ? 'mr-IN' : 'en-IN';
    rec.onresult = (event) => {
      const text = event.results[0][0].transcript;
      setUtterance(text);
      toast.success('Speech transcribed!');
    };
    rec.start();
  };

  const handleSimulate = async () => {
    const selectedCustomerId = customerId || custData?.customers?.[0]?.id;
    if (!selectedCustomerId) return;
    setRunning(true);
    try {
      const { data } = await api.post('/voice/simulate', {
        customerId: selectedCustomerId,
        language,
        borrowerUtterance: utterance,
        autoCreatePendingPtp: true,
      });
      setLastResult(data);
      toast.success(
        data.createdPromise
          ? 'Simulated AI call logged & Promise-to-Pay extracted (pending confirmation)!'
          : 'Simulated AI voice interaction completed & analyzed!'
      );
      queryClient.invalidateQueries({ queryKey: ['voice-history'] });
      queryClient.invalidateQueries({ queryKey: ['promises'] });
    } catch {
      toast.error('Voice simulation failed');
    } finally {
      setRunning(false);
    }
  };

  const sim = (lastResult?.simulation || null) as Record<string, unknown> | null;
  const simSentiment = (sim?.sentiment || null) as Record<string, unknown> | null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Voice Agent & Multilingual Interaction Simulator"
        description="Transparent browser-based AI voice reminder simulation in English, Hindi, and Marathi with live transcription, sentiment analysis & PTP extraction."
      />

      <Card className="p-5 bg-indigo-50/40 border-indigo-200 flex items-center justify-between gap-3 text-xs text-indigo-900">
        <div className="flex items-center gap-2.5">
          <Bot className="w-5 h-5 text-[#4F46E5] shrink-0" />
          <span>
            <strong>Compliance Disclosure:</strong> Simulated AI Voice Mode. No real PSTN calls are placed without consent & provider authorization, and the AI system always discloses its automated identity.
          </span>
        </div>
        <Badge tone="indigo">Simulation Mode</Badge>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#172033]">Run Simulated Borrower Voice Call</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Borrower Account</label>
              <Select
                value={customerId || custData?.customers?.[0]?.id || ''}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                {(custData?.customers || []).map((c: { id: string; fullName: string; loanAccountNumber: string }) => (
                  <option key={c.id} value={c.id}>{c.fullName} ({c.loanAccountNumber})</option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Language (TTS / STT / NLP)</label>
              <Select value={language} onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'mr')}>
                <option value="en">English (en-IN)</option>
                <option value="hi">Hindi (hi-IN)</option>
                <option value="mr">Marathi (mr-IN)</option>
              </Select>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Simulated Borrower Speech / Response</label>
              <button
                type="button"
                onClick={handleBrowserMic}
                className="inline-flex items-center gap-1 text-[#4F46E5] hover:underline cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" /> Use Browser Mic (STT)
              </button>
            </div>
            <textarea
              rows={3}
              className="w-full border border-[#E2E8F0] rounded-lg p-3 text-sm bg-white"
              value={utterance}
              onChange={(e) => setUtterance(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'EN Hardship + Monday', lang: 'en', text: 'I am facing a temporary financial problem. I can pay next Monday.' },
                { label: 'HI Positive Monday', lang: 'hi', text: 'मैं अगले सोमवार को अपनी किस्त का भुगतान कर दूंगा।' },
                { label: 'MR Positive Monday', lang: 'mr', text: 'पुढच्या सोमवारी मी माझा थकित हप्ता नक्की भरेन.' },
                { label: 'EN Dispute', lang: 'en', text: 'I already paid this EMI last week, please check.' },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setLanguage(preset.lang as 'en' | 'hi' | 'mr');
                    setUtterance(preset.text);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-indigo-50 text-slate-700 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <Button onClick={handleSimulate} disabled={running} className="w-full">
            <Play className="w-4 h-4" /> {running ? 'Running AI Pipeline...' : 'Simulate Voice Call, Transcribe & Extract PTP'}
          </Button>
        </Card>

        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172033]">AI Interaction Output</h2>
            {sim && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => speakText(`${sim.ai_disclosure} ${sim.ai_prompt}`, language)}
              >
                <Volume2 className="w-3.5 h-3.5" /> Play AI TTS
              </Button>
            )}
          </div>
          {!sim ? (
            <p className="text-xs text-slate-500 py-12 text-center">
              Trigger a simulation on the left to inspect AI disclosure, transcription, multilingual sentiment, and extracted Promise-to-Pay.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <p className="font-semibold text-[#4F46E5]">AI Assistant (Disclosed)</p>
                <p className="mt-1 text-slate-700">{String(sim.ai_disclosure)} {String(sim.ai_prompt)}</p>
              </div>
              <div className="p-3 rounded-lg bg-teal-50/50 border border-teal-200">
                <p className="font-semibold text-[#0D9488]">Borrower Transcript ({String(sim.detected_language).toUpperCase()})</p>
                <p className="mt-1 text-[#172033]">{String(sim.borrower_transcript)}</p>
              </div>
              {simSentiment && (
                <div className="p-3 rounded-lg bg-white border border-[#E2E8F0] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Sentiment Analysis</span>
                    <Badge tone="indigo">{formatEnumLabel(String(simSentiment.sentiment_label))}</Badge>
                  </div>
                  <p><strong>Commitment Extracted:</strong> {String(simSentiment.extracted_commitment || 'None')}</p>
                  <p><strong>Recommendation:</strong> {String(sim.follow_up_recommendation)}</p>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="text-sm font-semibold text-[#172033] mb-3">Simulated AI Call History</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-left text-slate-500">
                <th className="pb-2">Borrower</th>
                <th className="pb-2">Language</th>
                <th className="pb-2">Status</th>
                <th className="pb-2">Transcript Summary</th>
                <th className="pb-2">Sentiment</th>
                <th className="pb-2">Commitment</th>
                <th className="pb-2">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(historyData?.calls || []).map((call: {
                id: string;
                language: string;
                status: string;
                summary: string;
                extractedCommitment?: string;
                createdAt: string;
                customer: { fullName: string };
                sentiments: Array<{ sentimentLabel: string }>;
              }) => (
                <tr key={call.id}>
                  <td className="py-2.5 font-semibold">{call.customer?.fullName}</td>
                  <td className="py-2.5"><Badge tone="slate">{call.language.toUpperCase()}</Badge></td>
                  <td className="py-2.5"><Badge tone="teal">{formatEnumLabel(call.status)}</Badge></td>
                  <td className="py-2.5 max-w-xs text-slate-600">{call.summary}</td>
                  <td className="py-2.5">
                    <Badge tone="indigo">{formatEnumLabel(call.sentiments?.[0]?.sentimentLabel)}</Badge>
                  </td>
                  <td className="py-2.5">{call.extractedCommitment || '—'}</td>
                  <td className="py-2.5 text-slate-400">{formatDateTime(call.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
