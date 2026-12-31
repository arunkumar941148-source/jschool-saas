import { describe, it, expect } from 'vitest';
import { SignJWT } from 'jose';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  verifySessionToken,
  type SessionPayload,
} from '../auth';

describe('auth helpers', () => {
  describe('password hashing', () => {
    it('hashes a password and verifies the matching plaintext', async () => {
      const password = 'Demo@1234';
      const hash = await hashPassword(password);

      expect(hash).not.toBe(password);
      expect(hash.startsWith('$2')).toBe(true);
      await expect(verifyPassword(password, hash)).resolves.toBe(true);
    });

    it('rejects an incorrect password against a valid hash', async () => {
      const hash = await hashPassword('CorrectPassword123');
      await expect(verifyPassword('WrongPassword123', hash)).resolves.toBe(
        false
      );
    });
  });

  describe('JWT session tokens', () => {
    const samplePayload: SessionPayload = {
      userId: '11111111-1111-4111-8111-111111111111',
      schoolId: '22222222-2222-4222-8222-222222222222',
      role: 'SCHOOL_OWNER',
      loginCode: 'GSAO01',
      email: 'owner@gsa.edu',
      fullName: 'GSA School Owner',
      tokenVersion: 1,
    };

    it('signs and verifies a valid session token', async () => {
      const token = await signSessionToken(samplePayload);
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3);

      const decoded = await verifySessionToken(token);
      expect(decoded).toEqual(samplePayload);
    });

    it('accepts nullable email for PARENT and STUDENT accounts', async () => {
      const parentPayload: SessionPayload = {
        ...samplePayload,
        role: 'PARENT',
        loginCode: 'GSAP01',
        email: null,
        fullName: 'Demo Parent',
      };
      const token = await signSessionToken(parentPayload);
      const decoded = await verifySessionToken(token);
      expect(decoded).toEqual(parentPayload);
    });

    it('returns null for malformed or tampered tokens', async () => {
      expect(await verifySessionToken('not.a.valid.jwt')).toBeNull();
      expect(await verifySessionToken('')).toBeNull();

      const token = await signSessionToken(samplePayload);
      const parts = token.split('.');
      const tampered = `${parts[0]}.${parts[1]}.invalidsignature`;
      expect(await verifySessionToken(tampered)).toBeNull();
    });

    it('returns null for a token signed with a different secret', async () => {
      const wrongSecret = new TextEncoder().encode(
        'completely-different-secret-key-32chars'
      );
      const foreignToken = await new SignJWT({ ...samplePayload })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(wrongSecret);

      expect(await verifySessionToken(foreignToken)).toBeNull();
    });

    it('returns null when required session fields are missing or role invalid', async () => {
      const secret = new TextEncoder().encode(
        process.env.JWT_SECRET ||
          'dev-jschool-secret-change-in-production-32chars'
      );
      const incompleteToken = await new SignJWT({
        userId: '11111111-1111-4111-8111-111111111111',
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(secret);

      expect(await verifySessionToken(incompleteToken)).toBeNull();

      const badRoleToken = await new SignJWT({
        ...samplePayload,
        role: 'UNKNOWN_ROLE',
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(secret);

      expect(await verifySessionToken(badRoleToken)).toBeNull();
    });
  });
});
