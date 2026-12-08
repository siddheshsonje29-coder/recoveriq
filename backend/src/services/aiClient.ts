import { RiskCategory } from '@prisma/client';
import { env } from '../config/env';

export interface RiskAssessPayload {
  customer_id: string;
  loan_account_id?: string;
  dpd: number;
  missed_emi_count: number;
  outstanding_amount: number;
  emi_amount: number;
  repayment_history_score: number;
  broken_promises_count: number;
  total_promises_count: number;
  loan_type: string;
  dispute_flag: boolean;
  hardship_flag: boolean;
}

export interface RiskAssessResult {
  customer_id: string;
  risk_score: number;
  risk_category: RiskCategory;
  repayment_probability: number;
  prediction_window_days: number;
  factors: Array<{ factor: string; impact: string; weight: number; detail: string }>;
  explanation: string;
  recommended_action: string;
  model_version: string;
  is_baseline_rule_model: boolean;
  requires_human_review: boolean;
  assessed_at: string;
}

export async function callRiskAssessment(payload: RiskAssessPayload): Promise<RiskAssessResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${env.aiServiceUrl}/api/ai/risk/assess`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (res.ok) {
      return (await res.json()) as RiskAssessResult;
    }
  } catch {
    // Fallback to identical transparent baseline logic if Python AI service isn't started yet
  }

  return localBaselineFallback(payload);
}

function localBaselineFallback(req: RiskAssessPayload): RiskAssessResult {
  const dpdPts =
    req.dpd === 0 ? 2 : req.dpd <= 15 ? 8 + (req.dpd / 15) * 6 : req.dpd <= 45 ? 15 + ((req.dpd - 15) / 30) * 10 : req.dpd <= 90 ? 26 + ((req.dpd - 45) / 45) * 8 : 38;
  const missedPts = Math.min(22, req.missed_emi_count * 5.5);
  const brokenPts = Math.min(18, req.broken_promises_count * 7.5);
  const repayPts = ((100 - req.repayment_history_score) / 100) * 15;
  const ratio = req.emi_amount > 0 ? req.outstanding_amount / req.emi_amount : 1;
  const exposurePts = Math.min(7, Math.log1p(Math.max(0, ratio)) * 2);
  const score = Math.max(0, Math.min(100, Math.round(dpdPts + missedPts + brokenPts + repayPts + exposurePts)));

  const risk_category: RiskCategory =
    score <= 30 ? 'LOW' : score <= 60 ? 'MEDIUM' : score <= 80 ? 'HIGH' : 'CRITICAL';
  const z = 2.1 - score / 22;
  const repayment_probability = Number((1 / (1 + Math.exp(-z))).toFixed(4));

  return {
    customer_id: req.customer_id,
    risk_score: score,
    risk_category,
    repayment_probability,
    prediction_window_days: 30,
    factors: [
      { factor: 'Days Past Due (DPD)', impact: req.dpd > 60 ? 'HIGH' : 'MEDIUM', weight: Number(dpdPts.toFixed(1)), detail: `${req.dpd} days past due.` },
      { factor: 'Missed EMI Count', impact: req.missed_emi_count >= 3 ? 'HIGH' : 'LOW', weight: Number(missedPts.toFixed(1)), detail: `${req.missed_emi_count} missed EMI(s).` },
      { factor: 'Broken Commitments', impact: req.broken_promises_count > 0 ? 'HIGH' : 'POSITIVE', weight: Number(brokenPts.toFixed(1)), detail: `${req.broken_promises_count} broken promise(s).` },
    ],
    explanation: `${req.dpd} DPD with ${req.missed_emi_count} missed EMI(s) and ${req.broken_promises_count} broken promise(s).`,
    recommended_action:
      risk_category === 'LOW'
        ? 'Send polite digital payment reminder.'
        : risk_category === 'MEDIUM'
        ? 'Digital reminder and scheduled assisted call.'
        : 'Manager review and authorized field follow-up.',
    model_version: 'baseline-risk-rules-v1.2.0-fallback',
    is_baseline_rule_model: true,
    requires_human_review: risk_category === 'HIGH' || risk_category === 'CRITICAL' || req.dispute_flag || req.hardship_flag,
    assessed_at: new Date().toISOString(),
  };
}

export async function callVoiceSimulation(payload: {
  customer_id: string;
  customer_name: string;
  language: 'en' | 'hi' | 'mr';
  overdue_amount: number;
  emi_amount: number;
  borrower_utterance: string;
}) {
  try {
    const res = await fetch(`${env.aiServiceUrl}/api/ai/voice/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return await res.json();
  } catch {
    // Fallback
  }

  const lower = payload.borrower_utterance.toLowerCase();
  const hardship = /job|problem|hardship|hospital|नौकरी|समस्या|अडचण/.test(lower);
  const dispute = /already paid|wrong|dispute|गलत|चुकीची/.test(lower);
  const hasDate = /monday|tomorrow|friday|week|सोमवार|सोमवारी|उद्या|कल/.test(lower);

  return {
    ai_disclosure: 'Hello, this is RecoverIQ automated AI payment assistant calling on behalf of your financial institution.',
    ai_prompt: `Your EMI payment of INR ${payload.emi_amount} is overdue. Would you like assistance?`,
    borrower_transcript: payload.borrower_utterance,
    detected_language: payload.language,
    sentiment: {
      sentiment_label: dispute
        ? 'DISPUTE_OR_DISAGREEMENT'
        : hardship
        ? 'FINANCIAL_HARDSHIP'
        : hasDate
        ? 'POSITIVE_REPAYMENT_INTENT'
        : 'NEUTRAL',
      confidence: 0.85,
      detected_language: payload.language,
      extracted_commitment: hasDate ? 'Proposed repayment date detected' : null,
      extracted_date_hint: hasDate ? 'Next Monday' : null,
      hardship_detected: hardship,
      dispute_detected: dispute,
      recommended_action: dispute
        ? 'Pause automated reminders and escalate to Manager Review.'
        : hasDate
        ? 'Create Promise-to-Pay (pending confirmation).'
        : 'Schedule polite follow-up.',
      suggested_response: 'Thank you for sharing an update. We have logged your response.',
    },
    interaction_summary: `[Simulated AI Call] Response recorded for ${payload.customer_name}.`,
    follow_up_recommendation: hasDate ? 'Create Promise-to-Pay (pending confirmation).' : 'Manager review.',
    should_create_ptp: hasDate,
    ptp_pending_confirmation: true,
    is_simulated: true,
    timestamp: new Date().toISOString(),
  };
}

export async function callSentimentAnalysis(text: string, language?: string) {
  try {
    const res = await fetch(`${env.aiServiceUrl}/api/ai/sentiment/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language }),
    });
    if (res.ok) return await res.json();
  } catch {
    // Fallback
  }
  const sim = await callVoiceSimulation({
    customer_id: 'inline',
    customer_name: 'Borrower',
    language: (language as 'en' | 'hi' | 'mr') || 'en',
    overdue_amount: 0,
    emi_amount: 0,
    borrower_utterance: text,
  });
  return sim.sentiment;
}
