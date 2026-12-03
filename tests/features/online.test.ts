import { describe, expect, it } from 'vitest';
import { ApiError, messageOf, withWakeRetry } from '../../src/online/api';

describe('API', () => {
  it('traduz erros do FastAPI', () => {
    expect(messageOf(400, { detail: 'Nome inválido.' })).toBe('Nome inválido.');
    expect(messageOf(422, { detail: [{ msg: 'Value error, Dê um nome ao time.' }] })).toBe('Dê um nome ao time.');
    expect(messageOf(429, null)).toMatch(/Muitas tentativas/);
    expect(messageOf(500, null)).toBe('Erro 500 ao falar com o servidor.');
  });
});

describe('servidor dormindo (Render gratuito)', () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, wait: async (ms: number) => { t += ms; } };
  };

  it('tenta de novo enquanto o servidor acorda e devolve a resposta', async () => {
    const { now, wait } = clock();
    let n = 0;
    const r = await withWakeRetry(async () => {
      n++;
      if (n < 4) throw new ApiError('O servidor demorou demais para responder.', 0);
      return 'ok';
    }, 100_000, now, wait);
    expect(r).toBe('ok');
    expect(n).toBe(4);
  });

  it('repete 502/503 do proxy, mas não erros de verdade (404, 429)', async () => {
    const { now, wait } = clock();
    let n = 0;
    await expect(withWakeRetry(async () => { n++; throw new ApiError('Não encontrado.', 404); }, 100_000, now, wait)).rejects.toThrow('Não encontrado.');
    expect(n).toBe(1);
    let m = 0;
    const r = await withWakeRetry(async () => { if (++m === 1) throw new ApiError('x', 503); return 1; }, 100_000, now, wait);
    expect(r).toBe(1);
  });

  it('desiste depois do limite com mensagem clara', async () => {
    const { now, wait } = clock();
    await expect(withWakeRetry(async () => { throw new ApiError('timeout', 0); }, 30_000, now, wait)).rejects.toThrow(/não acordou a tempo/);
  });
});
