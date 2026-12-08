import { describe, expect, it } from 'vitest';
import { formatEnumLabel, formatINR, getRiskBadgeTone } from '../src/utils/format';

describe('RecoverIQ Frontend Utilities', () => {
  it('formats INR currency accurately', () => {
    expect(formatINR(150000)).toContain('1,50,000');
  });

  it('maps risk categories to accessible light-theme badge tones', () => {
    expect(getRiskBadgeTone('LOW')).toBe('green');
    expect(getRiskBadgeTone('MEDIUM')).toBe('amber');
    expect(getRiskBadgeTone('HIGH')).toBe('orange');
    expect(getRiskBadgeTone('CRITICAL')).toBe('red');
  });

  it('formats enum labels cleanly', () => {
    expect(formatEnumLabel('CASE_RESOLVED')).toBe('Case Resolved');
  });
});
