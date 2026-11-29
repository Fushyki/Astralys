/** Ressonância elemental só com o time de 4, como no jogo e no Genshin Optimizer. */
import { describe, expect, it } from 'vitest';
import { pyroResonanceAtkPct, resonanceBuffs, resonanceEffects } from '../../src/engine/team';
import { resonanceOf } from '../../src/features/rotation/teamInfo';
import type { MemberInput } from '../../src/engine/stats';

const team = (...elements: string[]) => elements.map((element) => ({ character: { element } })) as unknown as MemberInput[];

describe('ressonância', () => {
  it('vale com 4 personagens', () => {
    expect(pyroResonanceAtkPct(team('Pyro', 'Pyro', 'Geo', 'Geo'))).toBe(0.25);
    expect(resonanceEffects(team('Pyro', 'Pyro', 'Geo', 'Geo')).map((r) => r.element)).toEqual(['Geo']);
  });

  it('as partes com condição (Geo com escudo, Dendro depois de reação) são faixas ligadas à mão', () => {
    const buffs = resonanceBuffs(team('Geo', 'Geo', 'Dendro', 'Dendro'));
    expect(buffs.map((b) => [b.id, b.delta])).toEqual([['resonance-geo-shield', { dmgBonus: 0.15 }], ['resonance-dendro-30', { em: 30 }], ['resonance-dendro-20', { em: 20 }]]);
    expect(buffs.every((b) => b.manual)).toBe(true);
    expect(resonanceBuffs(team('Geo', 'Geo', 'Dendro'))).toEqual([]);
  });

  it('não vale com time incompleto', () => {
    expect(pyroResonanceAtkPct(team('Pyro', 'Pyro', 'Geo'))).toBe(0);
    expect(resonanceEffects(team('Geo', 'Geo'))).toEqual([]);
    expect(resonanceOf(['Pyro', 'Pyro', 'Geo'])).toEqual([]);
  });
});
