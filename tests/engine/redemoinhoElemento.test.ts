import { describe, expect, it } from 'vitest';
import { reactionTable } from '../../src/engine/reactionTable';

describe('bônus de Redemoinho por elemento (#105)', () => {
  const rows = (reactionBonus: Record<string, number>) => reactionTable({ characterLevel: 90, em: 0, enemy: { level: 90, res: Object.fromEntries(['Pyro', 'Hydro', 'Electro', 'Cryo', 'Anemo', 'Geo', 'Dendro', 'Physical'].map((e) => [e, 0.1])) }, reactionBonus } as never);
  it('swirlCryo aumenta só o Redemoinho Cryo, somado ao bônus geral', () => {
    const base = rows({});
    const buffed = rows({ swirl: 0.1, swirlCryo: 0.4 });
    const ratio = (id: string) => buffed.find((r) => r.id === id)!.total / base.find((r) => r.id === id)!.total;
    expect(ratio('swirl-Cryo')).toBeCloseTo(1.5, 6);
    expect(ratio('swirl-Pyro')).toBeCloseTo(1.1, 6);
  });
});
