import { prisma } from './config/prisma';
import { env } from './config/env';
import { BackgroundJobPayload, createRedisConnection, startBullMQWorker } from './config/queue';
import { callRiskAssessment } from './services/aiClient';
import { dispatchCommunication } from './services/communicationService';
import { evaluateCompliancePolicies } from './services/policyEngine';
import { Queue } from 'bullmq';
import { CommunicationChannel } from '@prisma/client';

async function processRecoveryJob(job: BackgroundJobPayload) {
  console.info(`[Worker] Processing job ${job.type}`);

  if (job.type === 'PTP_REMINDER_CHECK') {
    const now = new Date();
    // Flag overdue active promises as BROKEN only after promisedDate has passed
    const overduePromises = await prisma.promiseToPay.findMany({
      where: {
        status: 'ACTIVE',
        promisedDate: { lt: now },
      },
      take: 50,
    });

    for (const ptp of overduePromises) {
      await prisma.promiseToPay.update({
        where: { id: ptp.id },
        data: { status: 'BROKEN' },
      });
    }
    console.info(`[Worker] PTP check complete: ${overduePromises.length} expired promises marked BROKEN.`);
    return;
  }

  if (job.type === 'RISK_ASSESSMENT') {
    const customerId = String(job.data.customerId || '');
    if (!customerId) return;

    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: { loanAccounts: { take: 1 }, promises: true, recoveryCases: { take: 1 } },
    });
    const loan = customer?.loanAccounts[0];
    if (!customer || !loan) return;

    const risk = await callRiskAssessment({
      customer_id: customer.id,
      loan_account_id: loan.id,
      dpd: loan.dpd,
      missed_emi_count: loan.missedEmiCount,
      outstanding_amount: Number(loan.outstandingAmount),
      emi_amount: Number(loan.emiAmount),
      repayment_history_score: Number(loan.repaymentHistoryScore),
      broken_promises_count: customer.promises.filter((p) => p.status === 'BROKEN').length,
      total_promises_count: customer.promises.length,
      loan_type: loan.loanType,
      dispute_flag: customer.disputeFlag,
      hardship_flag: customer.hardshipFlag,
    });

    await prisma.riskAssessment.create({
      data: {
        customerId: customer.id,
        caseId: customer.recoveryCases[0]?.id || null,
        riskScore: risk.risk_score,
        riskCategory: risk.risk_category,
        repaymentProbability: risk.repayment_probability,
        factors: risk.factors,
        explanation: risk.explanation,
        recommendedAction: risk.recommended_action,
        modelVersion: risk.model_version,
        isBaselineRuleModel: risk.is_baseline_rule_model,
      },
    });
    return;
  }

  if (job.type === 'REMINDER_DISPATCH') {
    const customerId = String(job.data.customerId || '');
    const channel = (String(job.data.channel || 'SMS') as CommunicationChannel);
    const messageBody = String(job.data.messageBody || 'Polite EMI payment reminder from RecoverIQ.');
    if (!customerId) return;

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) return;

    const policy = await evaluateCompliancePolicies({
      organizationId: customer.organizationId,
      customerId: customer.id,
      caseId: job.data.caseId ? String(job.data.caseId) : null,
      action: 'AUTO_REMINDER',
      channel,
    });
    if (!policy.allowed) {
      console.info(`[Worker] Reminder skipped by compliance policy (${policy.policyCode}): ${policy.reason}`);
      return;
    }

    const recipient = channel === 'EMAIL' ? customer.email || customer.phone : customer.phone;
    const dispatch = await dispatchCommunication({ channel, recipient, body: messageBody });
    await prisma.communication.create({
      data: {
        customerId: customer.id,
        caseId: job.data.caseId ? String(job.data.caseId) : null,
        channel,
        language: customer.preferredLanguage,
        recipient,
        messageBody,
        status: dispatch.status,
        providerReference: dispatch.providerReference,
        isSimulated: dispatch.isSimulated,
        sentAt: new Date(),
      },
    });
  }
}

async function bootstrapWorker() {
  console.log('[RecoverIQ Worker] Starting dedicated background worker...');
  await prisma.$queryRaw`SELECT 1`;
  console.log('[RecoverIQ Worker] PostgreSQL connection verified.');

  if (!env.redisEnabled) {
    console.error('[RecoverIQ Worker] REDIS_URL is missing or REDIS_ENABLED=false. Worker requires Redis.');
    process.exit(1);
  }

  const worker = startBullMQWorker(processRecoveryJob);

  // Schedule recurring PTP check every 30 minutes via BullMQ repeatable job
  const schedulerConn = createRedisConnection('scheduler');
  const queue = new Queue<BackgroundJobPayload>('recoveriq-operations', { connection: schedulerConn });
  await queue.add(
    'PTP_REMINDER_CHECK',
    { type: 'PTP_REMINDER_CHECK', data: { source: 'repeatable-schedule' } },
    {
      repeat: { every: 30 * 60 * 1000 },
      jobId: 'ptp-reminder-check-cron',
    }
  );

  const shutdown = async () => {
    console.log('[RecoverIQ Worker] Graceful shutdown...');
    if (worker) await worker.close();
    await queue.close();
    await schedulerConn.quit();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrapWorker().catch((err) => {
  console.error('[RecoverIQ Worker] Fatal startup error:', err);
  process.exit(1);
});
