import { CommunicationChannel, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { emitScopedEvent } from '../sockets';

export interface PolicyCheckInput {
  organizationId: string;
  userId?: string | null;
  customerId: string;
  caseId?: string | null;
  action: 'SEND_COMMUNICATION' | 'ESCALATE_CASE' | 'FIELD_VISIT' | 'AUTO_REMINDER';
  channel?: CommunicationChannel;
  userRole?: string;
  currentHourLocal?: number;
}

export interface PolicyCheckResult {
  allowed: boolean;
  reason?: string;
  policyCode?: string;
}

async function logViolation(
  organizationId: string,
  policyCode: string,
  defaultPolicyName: string,
  input: PolicyCheckInput,
  reason: string
) {
  let policy = await prisma.compliancePolicy.findUnique({
    where: { organizationId_code: { organizationId, code: policyCode } },
  });

  if (!policy) {
    policy = await prisma.compliancePolicy.create({
      data: {
        organizationId,
        code: policyCode,
        name: defaultPolicyName,
        description: reason,
        isEnabled: true,
        config: {} as Prisma.InputJsonValue,
      },
    });
  }

  const violation = await prisma.complianceViolation.create({
    data: {
      policyId: policy.id,
      userId: input.userId || null,
      customerId: input.customerId,
      caseId: input.caseId || null,
      attemptedAction: input.action,
      reason,
      blocked: true,
    },
  });

  emitScopedEvent('compliance.alert', {
    organizationId,
    payload: {
      violationId: violation.id,
      policyCode,
      attemptedAction: input.action,
      reason,
      customerId: input.customerId,
      caseId: input.caseId,
      createdAt: violation.createdAt,
    },
  });
}

export async function evaluateCompliancePolicies(input: PolicyCheckInput): Promise<PolicyCheckResult> {
  const customer = await prisma.customer.findUnique({
    where: { id: input.customerId },
    include: { consentRecords: true },
  });

  if (!customer) {
    return { allowed: false, reason: 'Customer record not found', policyCode: 'RECORD_NOT_FOUND' };
  }

  const policies = await prisma.compliancePolicy.findMany({
    where: { organizationId: input.organizationId, isEnabled: true },
  });
  const policyMap = new Map(policies.map((p) => [p.code, p]));

  // 1. Dispute freeze rule
  if (customer.disputeFlag && input.action !== 'ESCALATE_CASE') {
    const p = policyMap.get('DISPUTE_FREEZE');
    if (!p || p.isEnabled) {
      const reason = 'Action blocked: Borrower has an active dispute flag. Automated or field collection is paused pending manager verification.';
      await logViolation(input.organizationId, 'DISPUTE_FREEZE', 'Active Dispute Freeze Policy', input, reason);
      return { allowed: false, reason, policyCode: 'DISPUTE_FREEZE' };
    }
  }

  // 2. Hardship protection rule (blocks automated coercive channels/visits without manager review)
  if (customer.hardshipFlag && (input.action === 'FIELD_VISIT' || input.action === 'AUTO_REMINDER')) {
    const p = policyMap.get('HARDSHIP_PROTECTION');
    if (!p || p.isEnabled) {
      const reason = 'Action blocked: Account is under Financial Hardship Review. Manager approval is required before field visits or automated reminders.';
      await logViolation(input.organizationId, 'HARDSHIP_PROTECTION', 'Financial Hardship Protection', input, reason);
      return { allowed: false, reason, policyCode: 'HARDSHIP_PROTECTION' };
    }
  }

  // 3. Opt-out / Consent check for digital communications
  if ((input.action === 'SEND_COMMUNICATION' || input.action === 'AUTO_REMINDER') && input.channel) {
    if (customer.optOutDigital && input.channel !== 'IN_PERSON') {
      const reason = `Action blocked: Borrower opted out of digital communications (${input.channel}).`;
      await logViolation(input.organizationId, 'CONSENT_OPT_OUT', 'Borrower Consent & Opt-Out Policy', input, reason);
      return { allowed: false, reason, policyCode: 'CONSENT_OPT_OUT' };
    }

    const consent = customer.consentRecords.find((c) => c.channel === input.channel);
    if (consent && !consent.consented) {
      const reason = `Action blocked: Explicit consent revoked for channel ${input.channel}.`;
      await logViolation(input.organizationId, 'CONSENT_OPT_OUT', 'Borrower Consent & Opt-Out Policy', input, reason);
      return { allowed: false, reason, policyCode: 'CONSENT_OPT_OUT' };
    }
  }

  // 4. Quiet hours check (RBI/fair-practice aligned demo window: 08:00 to 19:00 IST)
  const quietPolicy = policyMap.get('QUIET_HOURS');
  if (quietPolicy && quietPolicy.isEnabled && (input.action === 'SEND_COMMUNICATION' || input.action === 'AUTO_REMINDER' || input.action === 'FIELD_VISIT')) {
    const cfg = (quietPolicy.config || {}) as { startHour?: number; endHour?: number };
    const startHour = cfg.startHour ?? 8;
    const endHour = cfg.endHour ?? 19;
    // Compute IST hour (UTC + 5:30)
    const nowUtc = new Date();
    const istMinutes = nowUtc.getUTCHours() * 60 + nowUtc.getUTCMinutes() + 330;
    const istHour = input.currentHourLocal ?? Math.floor((istMinutes % 1440) / 60);

    if (istHour < startHour || istHour >= endHour) {
      const reason = `Action blocked: Current IST hour (${istHour}:00) is outside permitted contact window (${startHour}:00–${endHour}:00).`;
      await logViolation(input.organizationId, 'QUIET_HOURS', 'Permitted Contact Window (Quiet Hours)', input, reason);
      return { allowed: false, reason, policyCode: 'QUIET_HOURS' };
    }
  }

  // 5. Daily contact frequency cap
  const freqPolicy = policyMap.get('CONTACT_FREQUENCY_CAP');
  if (freqPolicy && freqPolicy.isEnabled && (input.action === 'SEND_COMMUNICATION' || input.action === 'AUTO_REMINDER')) {
    const cfg = (freqPolicy.config || {}) as { maxPerDay?: number };
    const maxPerDay = cfg.maxPerDay ?? 3;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentCount = await prisma.communication.count({
      where: {
        customerId: input.customerId,
        createdAt: { gte: since },
        status: { not: 'BLOCKED_BY_POLICY' },
      },
    });
    if (recentCount >= maxPerDay) {
      const reason = `Action blocked: Contact frequency limit reached (${recentCount}/${maxPerDay} contacts in last 24h).`;
      await logViolation(input.organizationId, 'CONTACT_FREQUENCY_CAP', 'Daily Contact Frequency Cap', input, reason);
      return { allowed: false, reason, policyCode: 'CONTACT_FREQUENCY_CAP' };
    }
  }

  // 6. Escalation authorization check
  if (input.action === 'ESCALATE_CASE' && input.userRole === 'FIELD_AGENT') {
    // Field agents may request manager review/escalation, which enters OPEN state for manager approval
    return { allowed: true };
  }

  return { allowed: true };
}
