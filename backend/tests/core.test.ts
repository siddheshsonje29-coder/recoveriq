import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { calculateDpd, classifyDelinquency } from '../src/services/dpdService';
import { computeRoutingDecision } from '../src/services/routingEngine';

const app = createApp();

describe('RecoverIQ Core Business Logic & API Integration', () => {
  it('computes DPD and demo delinquency buckets accurately', () => {
    const due = new Date(Date.now() - 45 * 86400000);
    const dpd = calculateDpd(due, 25000);
    expect(dpd).toBeGreaterThanOrEqual(44);
    const classification = classifyDelinquency(dpd, 2);
    expect(classification.contractualDelinquencyStatus).toBe('SMA_1_DEMO');
    expect(classification.regulatoryDisclaimer).toContain('demo');
  });

  it('routes low-risk accounts digitally and pauses automated routing on dispute', () => {
    const low = computeRoutingDecision({
      riskCategory: 'LOW',
      dpd: 10,
      preferredLanguage: 'hi',
      disputeFlag: false,
      hardshipFlag: false,
      optOutDigital: false,
      hasActivePromise: false,
      brokenPromisesCount: 0,
    });
    expect(low.selectedChannel).toBe('WHATSAPP');
    expect(low.priority).toBe('LOW');

    const disputed = computeRoutingDecision({
      riskCategory: 'CRITICAL',
      dpd: 110,
      preferredLanguage: 'en',
      disputeFlag: true,
      hardshipFlag: false,
      optOutDigital: false,
      hasActivePromise: false,
      brokenPromisesCount: 2,
    });
    expect(disputed.selectedChannel).toBe('EMAIL');
    expect(disputed.assignedTeam).toContain('Dispute');
  });

  it('responds healthy on /api/health and enforces RBAC on protected endpoints', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const unauth = await request(app).get('/api/customers');
    expect(unauth.status).toBe(401);

    // Login as Field Agent and verify executive analytics is blocked (403) while /api/cases works
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'agent@recoveriq.demo', password: 'RecoverIQ@2026' });
    expect(loginRes.status).toBe(200);
    const agentToken = loginRes.body.accessToken;
    expect(loginRes.body.user.role).toBe('FIELD_AGENT');

    const execDenied = await request(app)
      .get('/api/analytics/executive')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(execDenied.status).toBe(403);

    const agentCases = await request(app)
      .get('/api/cases')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(agentCases.status).toBe(200);
    expect(Array.isArray(agentCases.body.cases)).toBe(true);
  });
});
