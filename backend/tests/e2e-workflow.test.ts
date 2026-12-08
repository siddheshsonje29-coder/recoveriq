import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

describe('RecoverIQ End-to-End 20-Step Demonstration Workflow', () => {
  beforeAll(() => {
    // Run daytime field-visit workflow at 11:00 IST (05:30 UTC) within permitted 08:00-19:00 IST window
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T05:30:00Z'));
  });

  afterAll(() => {
    vi.useRealTimers();
  });
  it('executes intake -> risk -> routing -> voice PTP -> GPS visit -> signed test payment -> executive audit', async () => {
    // 1. Level-2 Manager logs in
    const mgrLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'l2manager@recoveriq.demo', password: 'RecoverIQ@2026' });
    expect(mgrLogin.status).toBe(200);
    const mgrToken = mgrLogin.body.accessToken;

    // 2. Upload & validate CSV record
    const uniqueSuffix = Date.now().toString().slice(-6);
    const csvText = [
      'customer_id,full_name,phone,email,address,pin_code,city,state,preferred_language,loan_account_number,loan_type,loan_amount,outstanding_amount,emi_amount,due_date,last_payment_date,missed_emi_count,dpd,repayment_history_score',
      `CUST-E2E-${uniqueSuffix},Kiran Sawant,+91-9890011223,kiran.e2e@demo-mail.in,"10 JM Road",411001,Pune,Maharashtra,mr,LN-E2E-${uniqueSuffix},Personal Loan,120000,50000,10000,2026-09-01,2026-08-01,3,78,45`,
    ].join('\n');

    const uploadRes = await request(app)
      .post('/api/imports/upload')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ fileName: 'e2e_demo.csv', csvText });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.batch.validRows).toBe(1);

    // 3. Confirm import -> saves to PostgreSQL, generates recovery case & AI risk assessment
    const confirmRes = await request(app)
      .post(`/api/imports/${uploadRes.body.batch.id}/confirm`)
      .set('Authorization', `Bearer ${mgrToken}`);
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.importedCount).toBe(1);

    // Find the imported case & customer
    const custSearch = await request(app)
      .get('/api/customers')
      .set('Authorization', `Bearer ${mgrToken}`)
      .query({ search: `CUST-E2E-${uniqueSuffix}` });
    expect(custSearch.status).toBe(200);
    const cust = custSearch.body.customers[0];
    expect(cust).toBeDefined();
    expect(cust.riskScore).toBeGreaterThan(50);

    // 4. Simulate multilingual AI Voice interaction -> auto-creates pending PTP
    const voiceRes = await request(app)
      .post('/api/voice/simulate')
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({
        customerId: cust.id,
        caseId: cust.caseId,
        language: 'mr',
        borrowerUtterance: 'पुढच्या सोमवारी मी माझा थकित हप्ता नक्की भरेन.',
        autoCreatePendingPtp: true,
      });
    expect(voiceRes.status).toBe(201);
    expect(voiceRes.body.createdPromise).not.toBeNull();
    expect(voiceRes.body.createdPromise.status).toBe('PENDING_CONFIRMATION');

    // 5. Assign case to Vikram Desai (agent@recoveriq.demo)
    const agentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'agent@recoveriq.demo', password: 'RecoverIQ@2026' });
    expect(agentLogin.status).toBe(200);
    const agentToken = agentLogin.body.accessToken;
    const agentId = agentLogin.body.user.id;

    const assignRes = await request(app)
      .post(`/api/cases/${cust.caseId}/assign`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .send({ agentId, reason: 'E2E PIN 411001 assignment' });
    expect(assignRes.status).toBe(200);

    // 6. Field Agent performs GPS check-in & adds note
    const checkInRes = await request(app)
      .post('/api/visits/check-in')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        caseId: cust.caseId,
        latitude: 18.5204,
        longitude: 73.8567,
        accuracyM: 12,
      });
    expect(checkInRes.status).toBe(201);
    expect(checkInRes.body.visit.locationVerified).toBe(true);

    // 7. Field Agent creates test payment order -> rejects bad signature -> verifies valid signature
    const custDetail = await request(app)
      .get(`/api/customers/${cust.id}`)
      .set('Authorization', `Bearer ${agentToken}`);
    const loanId = custDetail.body.customer.loanAccounts[0].id;

    const orderRes = await request(app)
      .post('/api/payments/create-order')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        customerId: cust.id,
        loanAccountId: loanId,
        caseId: cust.caseId,
        amount: 30000,
        paymentMethod: 'RAZORPAY_TEST',
      });
    expect(orderRes.status).toBe(201);

    const badVerify = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        paymentId: orderRes.body.payment.id,
        gatewayOrderId: orderRes.body.checkout.gatewayOrderId,
        gatewayPaymentId: orderRes.body.checkout.testVerificationBundle.gatewayPaymentId,
        gatewaySignature: 'tampered_invalid_signature',
      });
    expect(badVerify.status).toBe(400);

    const goodVerify = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${agentToken}`)
      .send({
        paymentId: orderRes.body.payment.id,
        gatewayOrderId: orderRes.body.checkout.gatewayOrderId,
        gatewayPaymentId: orderRes.body.checkout.testVerificationBundle.gatewayPaymentId,
        gatewaySignature: orderRes.body.checkout.testVerificationBundle.gatewaySignature,
      });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.verified).toBe(true);
    expect(goodVerify.body.newOutstanding).toBe(20000); // 50000 - 30000

    // 8. Executive checks live analytics & audit logs
    const execLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'exec@recoveriq.demo', password: 'RecoverIQ@2026' });
    expect(execLogin.status).toBe(200);
    const execToken = execLogin.body.accessToken;

    const execAnalytics = await request(app)
      .get('/api/analytics/executive')
      .set('Authorization', `Bearer ${execToken}`);
    expect(execAnalytics.status).toBe(200);
    expect(execAnalytics.body.kpis.totalLoanAccounts).toBeGreaterThanOrEqual(133);

    const auditLogs = await request(app)
      .get('/api/compliance/audit-logs')
      .set('Authorization', `Bearer ${execToken}`);
    expect(auditLogs.status).toBe(200);
    expect(auditLogs.body.logs.some((l: { action: string }) => l.action === 'PAYMENT_VERIFIED')).toBe(true);
  });
});
