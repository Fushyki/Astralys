import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminToken, setAdminToken } from '../../src/features/community/published';

const fake = (inicial: Record<string, string> = {}) => {
  const m = new Map(Object.entries(inicial));
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('código de admin', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('fica só na sessão e apaga a chave antiga sem migrar', () => {
    const local = fake({ 'astralys.admin': 'codigo-antigo', outra: '1' });
    const session = fake();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', session);
    expect(adminToken()).toBe('');
    expect([...local.m.keys()]).toEqual(['outra']);
    setAdminToken('novo');
    expect(adminToken()).toBe('novo');
    expect(session.m.get('astralys.admin')).toBe('novo');
    expect(local.m.has('astralys.admin')).toBe(false);
    setAdminToken('');
    expect(session.m.size).toBe(0);
  });
});
