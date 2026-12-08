import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('Dashboard API Metrics & Role-Scoped Access', () => {
  it('returns real organization-wide portfolio metrics for Executive Admin', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'exec@recoveriq.demo', password: 'RecoverIQ@2026' });
    expect(login.status).toBe(200);
    const token = login.body.accessToken;

    const execRes = await request(app)
      .get('/api/analytics/executive')
      .set('Authorization', `Bearer ${token}`);
    expect(execRes.status).toBe(200);
    expect(execRes.body.kpis.totalLoanAccounts).toBeGreaterThanOrEqual(132);
    expect(execRes.body.kpis.totalOutstandingAmount).toBeGreaterThan(0);
    expect(execRes.body.kpis.amountRecovered).toBeGreaterThan(0);
    expect(execRes.body.kpis.activeRecoveryAgents).toBeGreaterThanOrEqual(5);
    expect(Array.isArray(execRes.body.charts.riskDistribution)).toBe(true);

    const custRes = await request(app)
      .get('/api/customers')
      .set('Authorization', `Bearer ${token}`);
    expect(custRes.status).toBe(200);
    expect(custRes.body.total).toBeGreaterThanOrEqual(132);
  });

  it('returns assigned cases and performance metrics for Field Agent while enforcing RBAC', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'agent@recoveriq.demo', password: 'RecoverIQ@2026' });
    expect(login.status).toBe(200);
    const token = login.body.accessToken;
    const agentId = login.body.user.id;

    const casesRes = await request(app)
      .get('/api/cases')
      .query({ pageSize: 100 })
      .set('Authorization', `Bearer ${token}`);
    expect(casesRes.status).toBe(200);
    expect(casesRes.body.cases.length).toBeGreaterThan(0);
    for (const c of casesRes.body.cases) {
      expect(c.assignedAgentId).toBe(agentId);
    }

    const perfRes = await request(app)
      .get('/api/agents/me/performance')
      .set('Authorization', `Bearer ${token}`);
    expect(perfRes.status).toBe(200);
    expect(perfRes.body.performance.casesAssigned).toBe(casesRes.body.cases.length);
    expect(perfRes.body.performance.recoveredAmount).toBeGreaterThan(0);

    // RBAC check: agent cannot access manager or executive analytics
    const execDenied = await request(app)
      .get('/api/analytics/executive')
      .set('Authorization', `Bearer ${token}`);
    expect(execDenied.status).toBe(403);
  });
});
