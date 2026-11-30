/** Reações como no Genshin Optimizer: Redemoinho com reação, Supercondutor e Campo da Estrela Polar. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { activeTeamDelta, analyzeProject, assembleTeam, resolveProject, type EffectsData, type GameData, type RotationProject } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

type Action = { talent?: string; label: string; reaction?: string; element?: string };
function build(actions: Action[], opts: { tags?: string[]; stacks?: number; compat?: 'planilha' } = {}) {
  const base = sampleProject();
  const project = {
    ...base,
    compat: opts.compat,
    elementMode: 'kit',
    polestarStacks: opts.stacks,
    buffWindows: (opts.tags ?? []).map((t, i) => ({ id: `w${i}`, tag: `label:${t}`, start: 0, end: 100, whole: true })),
    actions: actions.map((c, i) => ({ id: `a${i}`, member: 0, move: { character: base.members[0].character, talent: c.talent ?? 'reaction', label: c.label, variant: 0 }, executions: 1, reaction: c.reaction ?? 'none', element: c.element, activeTags: [], tagSource: 'windows', dmgAdjust: 0, time: i })),
  } as unknown as RotationProject;
  return resolveProject(project, game, effects);
}
function run(...args: Parameters<typeof build>) {
  const r = build(...args);
  return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.actions;
}

describe('Redemoinho com reação', () => {
  it('Pyro derrete (×2) ou vaporiza (×1,5), como o multiplicador das amplificadoras', () => {
    const [none, melt, vape] = run([{ label: 'swirl:Pyro' }, { label: 'swirl:Pyro', reaction: 'melt' }, { label: 'swirl:Pyro', reaction: 'vaporize' }]);
    const em = none.stats.em;
    const amp = 1 + (25 / 9) * (em / (em + 1400));
    expect(melt.avg / none.avg).toBeCloseTo(2 * (amp + melt.stats.meltBonus), 5);
    expect(vape.avg / none.avg).toBeCloseTo(1.5 * (amp + vape.stats.vaporizeBonus), 5);
  });

  it('Electro propaga: soma o termo aditivo antes da RES', () => {
    const [none, agg] = run([{ label: 'swirl:Electro' }, { label: 'swirl:Electro', reaction: 'aggravate' }]);
    expect(agg.breakdown.additive).toBeGreaterThan(0);
    expect(agg.avg / none.avg).toBeCloseTo((none.breakdown.base + agg.breakdown.additive) / none.breakdown.base, 5);
  });

  it('reação que não serve ao elemento não muda o dano', () => {
    const [none, wrong, other] = run([{ label: 'swirl:Hydro' }, { label: 'swirl:Hydro', reaction: 'melt' }, { label: 'overloaded', reaction: 'vaporize' }]);
    expect(wrong.avg).toBeCloseTo(none.avg);
    expect(other.breakdown.amp).toBe(1);
  });
});

describe('reações de time', () => {
  const physical: Action[] = [{ talent: 'normal', label: '1-Hit DMG', element: 'Physical' }];

  it('Supercondutor: -40% de RES Física só com a janela', () => {
    const [off] = run(physical);
    const [on] = run(physical, { tags: ['Supercondutor'] });
    // RES 10% → -30%: multiplicador 0,9 → 1,15.
    expect(on.breakdown.res / off.breakdown.res).toBeCloseTo(1.15 / 0.9, 5);
  });

  it('Campo da Estrela Polar: DMG Cryo/Electro e multiplicador da Condução Estelar pelos acúmulos', () => {
    const cryo: Action[] = [{ talent: 'normal', label: '1-Hit DMG', element: 'Cryo' }];
    const [off] = run(cryo, { stacks: 3 });
    const [zero] = run(cryo, { tags: ['Campo da Estrela Polar'] });
    const [three] = run(cryo, { tags: ['Campo da Estrela Polar'], stacks: 3 });
    expect(zero.breakdown.dmgMultiplier - off.breakdown.dmgMultiplier).toBeCloseTo(0.2);
    expect(three.breakdown.dmgMultiplier - off.breakdown.dmgMultiplier).toBeCloseTo(0.31);
    expect((three.stats.reactionBonus as Record<string, number>).stellarconductMult).toBeCloseTo(0.55);
  });

  it('fica fora da ficha com tudo ligado, do modo planilha e de time sem Cryo nem Electro', () => {
    const r = build([], { stacks: 12 });
    const assembly = assembleTeam(r.team);
    expect(assembly.buffs.filter((b) => b.manual)).toHaveLength(2);
    expect(activeTeamDelta(assembly.buffs, r.team.members[0].character.name, 'all').resShred.Physical ?? 0).toBe(0);
    expect(assembleTeam(build([], { compat: 'planilha' }).team).buffs.some((b) => b.manual)).toBe(false);
    const pyro = { ...r.team, members: [r.team.members[0], r.team.members[3]] };
    expect(assembleTeam(pyro).buffs.some((b) => b.manual)).toBe(false);
  });
});
