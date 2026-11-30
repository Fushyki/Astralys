import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assembleTeam, evaluateRotation, resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { minimumRolls } from '../../src/engine/stats';
import { sampleProject } from '../../src/features/rotation/persistence';
import { defaultMember } from '../../src/features/rotation/teamOps';
import { semAuto } from '../helpers/semAuto';

const root = path.resolve(__dirname, '../..');
const json = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') };
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') };
const effectOf = (name: string) => (effects.characters as { character: string; buffs: any[]; procs: any[]; infos: any[] }[]).find((c) => c.character === name)!;

type Act = { talent: 'normal' | 'skill' | 'burst' | 'proc'; label: string; tags?: string[] };
function solo(character: string, constellation: number, a: Act, stacks?: Record<string, number>) {
  const p = {
    ...sampleProject(), compat: 'none', elementMode: 'personagem',
    members: [{ ...defaultMember(character, game), constellation, ...(stacks ? { stacks } : {}) }],
    actions: [{ id: 'a0', member: 0, move: { character, talent: a.talent, label: a.label, variant: 0 }, executions: 1, reaction: 'none', activeTags: a.tags ?? [], tagSource: 'manual', dmgAdjust: 0, time: 0 }],
    buffWindows: [], disabled: [],
  };
  const r = resolveProject(semAuto(p as never, game, effects), game, effects);
  const asm = assembleTeam(r.team);
  return evaluateRotation({ members: r.team.members, assembly: asm, config: r.team.config, rolls: r.team.members.map(() => minimumRolls(2)), flatEffects: r.flatEffects }, r.actions).actions[0];
}

const hit = (character: string, c: number, talent: Act["talent"], label: string, tags: string[] = []) => solo(character, c, { talent, label, tags });

describe("bônus de um golpe só (#104)", () => {
  it("Xinyan C2: +100% de Taxa Crítica só no golpe Físico do Supremo", () => {
    expect(hit("Xinyan", 2, "burst", "Skill DMG").critRate - hit("Xinyan", 1, "burst", "Skill DMG").critRate).toBeCloseTo(1, 5);
    expect(hit("Xinyan", 2, "burst", "Pyro DoT").critRate).toBeCloseTo(hit("Xinyan", 1, "burst", "Pyro DoT").critRate, 9);
  });
  it("Xinyan C6: ATK = 50% da DEF a mais só nos Carregados", () => {
    const c6 = hit("Xinyan", 6, "normal", "Charged Attack Final DMG");
    const c5 = hit("Xinyan", 5, "normal", "Charged Attack Final DMG");
    expect(c6.stats.atk - c5.stats.atk).toBeCloseTo(c6.stats.def * 0.5, 0);
    expect(hit("Xinyan", 6, "normal", "1-Hit DMG").stats.atk).toBeCloseTo(hit("Xinyan", 5, "normal", "1-Hit DMG").stats.atk, 6);
  });
  it("Sethos C1 e Freminet C1: sempre, e só no golpe citado", () => {
    const gain = (c: string, t: Act["talent"], label: string) => hit(c, 1, t, label).critRate - hit(c, 0, t, label).critRate;
    expect(gain("Sethos", "normal", "Shadowpiercing Shot DMG")).toBeCloseTo(0.15, 5);
    expect(gain("Sethos", "normal", "Aimed Shot")).toBeCloseTo(0, 9);
    expect(gain("Freminet", "skill", "Level 4 Shattering Pressure DMG")).toBeCloseTo(0.15, 5);
    expect(gain("Freminet", "skill", "Upward Thrust DMG")).toBeCloseTo(0, 9);
  });
  it("Kinich C1 só no Scalespiker Cannon; Neuvillette C2 só no Equitable Judgment", () => {
    const crit = (c: string, n: number, t: Act["talent"], label: string, tags: string[] = []) => hit(c, n, t, label, tags).critDmg;
    expect(crit("Kinich", 1, "skill", "Scalespiker Cannon DMG") - crit("Kinich", 0, "skill", "Scalespiker Cannon DMG")).toBeCloseTo(1, 5);
    expect(crit("Kinich", 1, "skill", "Loop Shot DMG")).toBeCloseTo(crit("Kinich", 0, "skill", "Loop Shot DMG"), 9);
    const tag = ["label:Neuvillette C2"];
    expect(crit("Neuvillette", 2, "normal", "Charged Attack: Equitable Judgment", tag) - crit("Neuvillette", 2, "normal", "Charged Attack: Equitable Judgment")).toBeCloseTo(0.42, 5);
    expect(crit("Neuvillette", 2, "normal", "Charged Attack DMG", tag)).toBeCloseTo(crit("Neuvillette", 2, "normal", "Charged Attack DMG"), 9);
  });
});

describe('Redemoinho por elemento na rotação (#105)', () => {
  const swirl = (element: string, tags: string[]) => {
    const p = {
      ...sampleProject(), compat: 'none', elementMode: 'personagem', members: [{ ...defaultMember('Qiqi', game), constellation: 0 }],
      actions: [{ id: 'a0', member: 0, move: { character: 'Qiqi', talent: 'reaction', label: `swirl:${element}`, variant: 0 }, executions: 1, reaction: 'none', activeTags: tags, tagSource: 'manual', dmgAdjust: 0, time: 0 }],
      buffWindows: [], disabled: [],
    };
    const r = resolveProject(semAuto(p as never, game, effects), game, effects);
    return evaluateRotation({ members: r.team.members, assembly: assembleTeam(r.team), config: r.team.config, rolls: r.team.members.map(() => minimumRolls(2)), flatEffects: r.flatEffects }, r.actions).actions[0].avg;
  };
  it('Qiqi A4: Redemoinho Cryo sobe, Pyro não', () => {
    const tag = ['label:Qiqi A4 (Radiance)'];
    expect(swirl('Cryo', tag)).toBeGreaterThan(swirl('Cryo', []));
    expect(swirl('Pyro', tag)).toBeCloseTo(swirl('Pyro', []), 6);
  });
});
