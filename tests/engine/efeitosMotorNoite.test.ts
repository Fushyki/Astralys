/** Dano fixo com limiar (Sigewinne), Derreter em buff (Durin) e Taxa Crítica convertida (Rosaria). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeProject, resolveProject, type EffectsData, type GameData, type MemberRef, type RotationProject } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

type Hit = { member: number; talent: 'normal' | 'skill' | 'burst'; label: string; element?: string; reaction?: string };
function run(team: [string, number][], hits: Hit[], windows: string[] = []) {
  const base = sampleProject();
  const project = {
    ...base, compat: undefined, elementMode: 'kit', extras: [],
    members: team.map(([character, constellation]) => ({ character, constellation, weapon: 'Sem arma', refinement: 1, artifacts: base.members[0].artifacts, talents: { normal: 10, skill: 10, burst: 10 } }) as unknown as MemberRef),
    buffWindows: windows.map((tag, i) => ({ id: `w${i}`, tag: `label:${tag}`, start: 0, end: 100, whole: true })),
    actions: hits.map((h, i) => ({ id: `a${i}`, member: h.member, move: { character: team[h.member][0], talent: h.talent, label: h.label, variant: 0 }, element: h.element, executions: 1, reaction: h.reaction ?? 'none', activeTags: [], tagSource: 'windows', dmgAdjust: 0, time: i })),
  } as unknown as RotationProject;
  const r = resolveProject(project, game, effects);
  return { actions: analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.actions, r };
}
const SKILL = (member: number, label = 'Skill DMG'): Hit => ({ member, talent: 'skill', label });

describe('Sigewinne: Convalescence', () => {
  const flatOf = (c: number) => {
    const { actions, r } = run([['Bennett', 0], ['Sigewinne', c], ['Rosaria', 0]], [SKILL(1, 'Bolstering Bubblebalm DMG'), SKILL(2), { member: 2, talent: 'normal', label: '1-Hit DMG' }, SKILL(0, 'Press DMG')]);
    return { actions, flat: r.flatEffects.filter((e) => e.source === 'Sigewinne' && e.name.includes('Convalescence')) };
  };

  it('só a habilidade de aliado fora de campo, com o limiar de HP e o teto', () => {
    const { actions, flat } = flatOf(0);
    expect(flat).toHaveLength(1);
    expect(flat[0]).toMatchObject({ threshold: 30000, perPoint: 0.08, capPerHit: 2800, stacks: 10, field: 'off' });
    expect(actions[0].flatDamage).toBe(0);
    expect(actions[2].flatDamage).toBe(0);
    expect(actions[3].flatDamage).toBe(0);
    const hp = actions[0].stats.hp;
    expect(actions[1].flatDamage).toBeCloseTo(Math.min(2800, Math.max(0, hp - 30000) * 0.08) * Math.max(1, actions[1].action.move.hits), 0);
  });

  it('C1 troca pelos números maiores', () => {
    expect(flatOf(1).flat.map((f) => [f.perPoint, f.capPerHit])).toEqual([[0.1, 3500]]);
  });
});

describe('Durin e Rosaria', () => {
  it('Durin: Derreter +40% na janela da forma sombria (+30% com Hexerei)', () => {
    const hit: Hit = { member: 0, talent: 'burst', label: 'Principle of Darkness: As the Stars Smolder DMG', reaction: 'melt' };
    const off = run([['Durin', 0]], [hit]).actions[0];
    const on = run([['Durin', 0]], [hit], ['Durin A1: Dragão da Decadência Sombria']).actions[0];
    expect(on.stats.meltBonus - off.stats.meltBonus).toBeCloseTo(0.4);
    expect(on.avg).toBeGreaterThan(off.avg);
  });

  it('Rosaria A4: os outros ganham 15% da Taxa Crítica dela (teto 15%), ela não', () => {
    const team: [string, number][] = [['Bennett', 0], ['Rosaria', 0]];
    const hits = [SKILL(0, 'Press DMG'), SKILL(1)];
    const off = run(team, hits).actions;
    const on = run(team, hits, ['Rosaria A4']).actions;
    const expected = Math.min(0.15, off[1].stats.critRate * 0.15);
    expect(on[0].critRate - off[0].critRate).toBeCloseTo(expected, 2);
    expect(on[1].critRate - off[1].critRate).toBeCloseTo(0);
  });
});
