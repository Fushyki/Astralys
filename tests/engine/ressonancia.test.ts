/** Ressonância elemental só com o time de 4, como no jogo e no Genshin Optimizer. */
import { describe, expect, it } from 'vitest';
import { pyroResonanceAtkPct, resonanceEffects } from '../../src/engine/team';
import { resonanceOf } from '../../src/features/rotation/teamInfo';
import type { MemberInput } from '../../src/engine/stats';

const team = (...elements: string[]) => elements.map((element) => ({ character: { element } })) as unknown as MemberInput[];

describe('ressonância', () => {
  it('vale com 4 personagens', () => {
    expect(pyroResonanceAtkPct(team('Pyro', 'Pyro', 'Geo', 'Geo'))).toBe(0.25);
    expect(resonanceEffects(team('Pyro', 'Pyro', 'Geo', 'Geo')).map((r) => r.element)).toEqual(['Geo']);
  });

  it('não vale com time incompleto', () => {
    expect(pyroResonanceAtkPct(team('Pyro', 'Pyro', 'Geo'))).toBe(0);
    expect(resonanceEffects(team('Geo', 'Geo'))).toEqual([]);
    expect(resonanceOf(['Pyro', 'Pyro', 'Geo'])).toEqual([]);
  });
});
