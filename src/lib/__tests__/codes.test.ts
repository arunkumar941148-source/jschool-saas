import { describe, it, expect } from 'vitest';
import {
  formatLoginCode,
  generateRandomPin,
  getHomeRouteForRole,
  normalizeLoginCode,
  normalizeParentPhone,
} from '../codes';

describe('unified code helpers', () => {
  it('normalizes login codes by trimming and uppercasing', () => {
    expect(normalizeLoginCode('  gsat01  ')).toBe('GSAT01');
    expect(normalizeLoginCode('gsap102')).toBe('GSAP102');
  });

  it('formats unified codes with 2-digit minimum zero-padding and natural growth', () => {
    expect(formatLoginCode('GSA', 'SCHOOL_OWNER', 1)).toBe('GSAO01');
    expect(formatLoginCode('GSA', 'ADMIN_CLERK', 1)).toBe('GSAC01');
    expect(formatLoginCode('GSA', 'TEACHER', 1)).toBe('GSAT01');
    expect(formatLoginCode('GSA', 'PARENT', 1)).toBe('GSAP01');
    expect(formatLoginCode('GSA', 'STUDENT', 102)).toBe('GSAS102');
    expect(formatLoginCode('SYS', 'SUPER_ADMIN', 1)).toBe('SYSA01');
  });

  it('maps every role to its exact home route', () => {
    expect(getHomeRouteForRole('SUPER_ADMIN')).toBe('/dashboard');
    expect(getHomeRouteForRole('SCHOOL_OWNER')).toBe('/dashboard');
    expect(getHomeRouteForRole('ADMIN_CLERK')).toBe('/clerk');
    expect(getHomeRouteForRole('TEACHER')).toBe('/attendance');
    expect(getHomeRouteForRole('PARENT')).toBe('/parent');
    expect(getHomeRouteForRole('STUDENT')).toBe('/student');
  });

  it('normalizes parent phone numbers for sibling deduplication', () => {
    expect(normalizeParentPhone('+91 98100-00101')).toBe('9810000101');
    expect(normalizeParentPhone('09810000101')).toBe('9810000101');
  });

  it('generates 6-digit numeric random PINs', () => {
    for (let i = 0; i < 20; i++) {
      const pin = generateRandomPin();
      expect(pin).toMatch(/^\d{6}$/);
    }
  });
});
