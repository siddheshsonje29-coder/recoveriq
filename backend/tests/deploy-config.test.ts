import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, isOriginAllowed } from '../src/app';
import { env } from '../src/config/env';

const app = createApp();

describe('Deployment Readiness: CORS, Health & Config', () => {
  it('validates CORS origin allowlist helper', () => {
    expect(isOriginAllowed(undefined)).toBe(true);
    expect(isOriginAllowed(env.frontendUrl)).toBe(true);
    expect(isOriginAllowed('https://unauthorized-evil-site.example')).toBe(false);
  });

  it('reports live database and queue status on /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
    expect(res.body.queue).toBeDefined();
  });

  it('reports deep connectivity diagnostics on /api/health/deep', async () => {
    const res = await request(app).get('/api/health/deep');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('connected');
    expect(['connected', 'unreachable']).toContain(res.body.aiService);
  });
});
