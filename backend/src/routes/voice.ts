import { Router } from 'express';
import { SentimentLabel } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { callSentimentAnalysis, callVoiceSimulation } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';
import { emitScopedEvent } from '../sockets';

const router = Router();
router.use(authenticate);

router.get('/history', async (req: AuthenticatedRequest, res, next) => {
  try {
    const calls = await prisma.voiceCall.findMany({
      where: { customer: { organizationId: req.user!.organizationId } },
      include: {
        customer: { select: { id: true, fullName: true, phone: true, city: true, state: true } },
        transcripts: { orderBy: { timestampMs: 'asc' } },
        sentiments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return res.json({ calls });
  } catch (err) {
    return next(err);
  }
});

router.post('/simulate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        customerId: z.string().uuid(),
        caseId: z.string().uuid().optional(),
        language: z.enum(['en', 'hi', 'mr']).default('en'),
        borrowerUtterance: z.string().min(3),
        autoCreatePendingPtp: z.boolean().default(true),
      })
      .parse(req.body);

    const customer = await prisma.customer.findUnique({
      where: { id: body.customerId },
      include: { loanAccounts: { take: 1, orderBy: { createdAt: 'desc' } } },
    });
    if (!customer || customer.organizationId !== req.user!.organizationId) {
      throw new AppError('Customer not found', 404);
    }

    const loan = customer.loanAccounts[0];
    const sim = await callVoiceSimulation({
      customer_id: customer.id,
      customer_name: customer.fullName,
      language: body.language,
      overdue_amount: loan ? Number(loan.overdueAmount) : 0,
      emi_amount: loan ? Number(loan.emiAmount) : 0,
      borrower_utterance: body.borrowerUtterance,
    });

    const voiceCall = await prisma.voiceCall.create({
      data: {
        customerId: customer.id,
        caseId: body.caseId || null,
        language: body.language,
        status: 'SIMULATED_COMPLETED',
        isSimulated: true,
        durationSeconds: 48,
        summary: sim.interaction_summary,
        extractedCommitment: sim.sentiment?.extracted_commitment || null,
        followUpStatus: 'SCHEDULED',
        aiDisclosureGiven: true,
        transcripts: {
          create: [
            {
              speaker: 'AI_ASSISTANT',
              text: `${sim.ai_disclosure} ${sim.ai_prompt}`,
              language: body.language,
              timestampMs: 0,
            },
            {
              speaker: 'BORROWER',
              text: body.borrowerUtterance,
              language: body.language,
              timestampMs: 6500,
            },
          ],
        },
        sentiments: {
          create: {
            customerId: customer.id,
            sourceType: 'VOICE_TRANSCRIPT',
            sourceText: body.borrowerUtterance,
            language: sim.detected_language || body.language,
            sentimentLabel: (sim.sentiment?.sentiment_label || 'NEUTRAL') as SentimentLabel,
            confidence: sim.sentiment?.confidence ?? 0.85,
            extractedCommitment: sim.sentiment?.extracted_commitment || null,
            recommendedAction: sim.sentiment?.recommended_action || 'Follow up',
            suggestedResponse: sim.sentiment?.suggested_response || null,
          },
        },
      },
      include: { transcripts: true, sentiments: true },
    });

    // Flag hardship or dispute if detected
    if (sim.sentiment?.hardship_detected) {
      await prisma.customer.update({ where: { id: customer.id }, data: { hardshipFlag: true } });
    }
    if (sim.sentiment?.dispute_detected) {
      await prisma.customer.update({ where: { id: customer.id }, data: { disputeFlag: true } });
    }

    let createdPromise = null;
    if (body.autoCreatePendingPtp && sim.should_create_ptp && loan) {
      const promisedDate = new Date(Date.now() + 4 * 86400000);
      createdPromise = await prisma.promiseToPay.create({
        data: {
          customerId: customer.id,
          loanAccountId: loan.id,
          caseId: body.caseId || null,
          recordedById: req.user!.userId,
          promisedAmount: Number(loan.emiAmount),
          promisedDate,
          promiseSource: 'AI_VOICE_SIMULATION',
          customerConfirmed: false,
          status: 'PENDING_CONFIRMATION',
          followUpDate: promisedDate,
          notes: `Extracted from simulated ${body.language.toUpperCase()} AI voice call: "${body.borrowerUtterance}"`,
        },
      });
      emitScopedEvent('promise.created', {
        organizationId: req.user!.organizationId,
        payload: { promiseId: createdPromise.id, customerName: customer.fullName, source: 'AI_VOICE_SIMULATION' },
      });
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'AI_VOICE_CALL_SIMULATED',
      entityType: 'VoiceCall',
      entityId: voiceCall.id,
      metadata: {
        language: body.language,
        sentiment: sim.sentiment?.sentiment_label,
        ptpCreated: Boolean(createdPromise),
      },
    });

    return res.status(201).json({
      voiceCall,
      simulation: sim,
      createdPromise,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/transcribe', async (req, res, next) => {
  try {
    const body = z
      .object({
        textHint: z.string().optional(),
        language: z.enum(['en', 'hi', 'mr']).default('en'),
      })
      .parse(req.body);
    return res.json({
      transcript: body.textHint || 'I am facing a temporary financial problem. I can pay next Monday.',
      language: body.language,
      isSimulated: true,
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/analyze', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        text: z.string().min(2),
        language: z.enum(['en', 'hi', 'mr']).optional(),
        customerId: z.string().uuid().optional(),
      })
      .parse(req.body);

    const sentiment = await callSentimentAnalysis(body.text, body.language);

    if (body.customerId) {
      await prisma.sentimentAnalysis.create({
        data: {
          customerId: body.customerId,
          sourceType: 'MANUAL_ANALYSIS',
          sourceText: body.text,
          language: sentiment.detected_language || body.language || 'en',
          sentimentLabel: sentiment.sentiment_label as SentimentLabel,
          confidence: sentiment.confidence,
          extractedCommitment: sentiment.extracted_commitment || null,
          recommendedAction: sentiment.recommended_action,
          suggestedResponse: sentiment.suggested_response || null,
        },
      });
    }

    return res.json({ sentiment });
  } catch (err) {
    return next(err);
  }
});

export default router;
