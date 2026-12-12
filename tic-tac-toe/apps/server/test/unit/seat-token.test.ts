import { createHash } from 'node:crypto';

import { PLAYER_TOKEN_PATTERN } from '@ttt/shared';
import { describe, expect, it } from 'vitest';

import { generateSeatToken, hashSeatToken, parseBearerToken } from '../../src/auth/seat-token';

describe('generateSeatToken', () => {
  it('produces 43-character base64url tokens that pass the shared schema', () => {
    const token = generateSeatToken();
    expect(token).toMatch(PLAYER_TOKEN_PATTERN);
  });

  it('never repeats across many generations', () => {
    const tokens = new Set(Array.from({ length: 1_000 }, generateSeatToken));
    expect(tokens.size).toBe(1_000);
  });
});

describe('hashSeatToken', () => {
  it('is the lowercase hex SHA-256 digest of the token', () => {
    const token = generateSeatToken();
    const digest = hashSeatToken(token);

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(createHash('sha256').update(token).digest('hex'));
    expect(digest).not.toContain(token);
  });

  it('is deterministic and distinguishes different tokens', () => {
    const [a, b] = [generateSeatToken(), generateSeatToken()];
    expect(hashSeatToken(a)).toBe(hashSeatToken(a));
    expect(hashSeatToken(a)).not.toBe(hashSeatToken(b));
  });
});

describe('parseBearerToken', () => {
  const token = generateSeatToken();

  it.each([
    ['standard casing', `Bearer ${token}`],
    ['lower-case scheme', `bearer ${token}`],
    ['extra whitespace', `  Bearer    ${token}  `],
  ])('extracts the token with %s', (_case, header) => {
    expect(parseBearerToken(header)).toBe(token);
  });

  it.each([
    ['a missing header', undefined],
    ['an empty header', ''],
    ['a different scheme', `Basic ${token}`],
    ['a scheme without a token', 'Bearer'],
    ['a malformed token', 'Bearer abc'],
    ['two tokens', `Bearer ${token} ${token}`],
  ])('returns null for %s', (_case, header) => {
    expect(parseBearerToken(header)).toBeNull();
  });
});
