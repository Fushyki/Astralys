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

describe("golpes que o jogo conta em outra categoria (#99)", () => {
  it("tipos de golpe como no Genshin Optimizer", () => {
    const type = (c: string, label: string) => game.moves.find((m) => m.character === c && m.label === label)!.hitType;
    expect(type("Gaming", "Plunging Attack: Charmed Cloudstrider DMG")).toBe("plunge");
    expect(type("Xianyun", "Driftcloud Wave DMG")).toBe("plunge");
    expect(type("Varesa", "Volcano Kablam DMG")).toBe("plunge");
    expect(type("Chasca", "Multitarget Fire Tap DMG")).toBe("normal");
    expect(type("Chasca", "Shadowhunt Shell DMG")).toBe("charged");
    expect(type("Chasca", "Shining Shadowhunt Shell DMG")).toBe("charged");
  });
  it("Gaming C6: crítico só no Charmed Cloudstrider, não no Imersivo comum", () => {
    const skill = "Plunging Attack: Charmed Cloudstrider DMG";
    expect(hit("Gaming", 6, "skill", skill).critRate - hit("Gaming", 5, "skill", skill).critRate).toBeCloseTo(0.2, 5);
    expect(hit("Gaming", 6, "normal", "Low/High Plunge DMG").critRate).toBeCloseTo(hit("Gaming", 5, "normal", "Low/High Plunge DMG").critRate, 9);
  });
  it("Xianyun A1: a Taxa Crítica de Imersivo chega no Driftcloud Wave", () => {
    const wave = (tags: string[]) => hit("Xianyun", 0, "skill", "Driftcloud Wave DMG", tags).critRate;
    expect(wave(["label:Xianyun A1"]) - wave([])).toBeGreaterThan(0.039);
  });
  it("Varesa C4: +100% no Flying Kick e no Volcano Kablam, nunca no Imersivo comum", () => {
    const gain = (talent: Act["talent"], label: string) => hit("Varesa", 4, talent, label, ["label:Varesa C4 (Supremo +100%)"]).breakdown.dmgMultiplier - hit("Varesa", 4, talent, label).breakdown.dmgMultiplier;
    expect(gain("burst", "Volcano Kablam DMG")).toBeCloseTo(1, 5);
    expect(gain("burst", "Flying Kick DMG")).toBeCloseTo(1, 5);
    expect(gain("normal", "Low/High Plunge DMG")).toBeCloseTo(0, 9);
  });
});

describe('Varka: Azure Devour e Four Winds (#102)', () => {
  const mult = (label: string, talent: Act['talent'], tags: string[]) => solo('Varka', 0, { talent, label, tags });
  it('o Azure Devour é Carregado', () => {
    expect(game.moves.find((m) => m.character === 'Varka' && m.label === 'Azure Devour DMG')!.hitType).toBe('charged');
  });
  it('A1 multiplica os golpes do Sturm und Drang e o Four Winds, não o Normal comum', () => {
    const gain = (label: string, talent: Act['talent']) => mult(label, talent, ['label:Varka A1 (1,4x)']).avg / mult(label, talent, []).avg;
    expect(gain('Azure Devour DMG', 'skill')).toBeCloseTo(1.4, 5);
    expect(gain("Four Winds' Ascension DMG", 'skill')).toBeCloseTo(1.4, 5);
    expect(gain('1-Hit DMG', 'normal')).toBeCloseTo(1, 9);
    expect(gain('Skill DMG', 'skill')).toBeCloseTo(1, 9);
  });
  it('A4: chega no Four Winds e no Normal, não no Skill DMG', () => {
    const gain = (label: string, talent: Act['talent']) => mult(label, talent, ['label:Varka A4']).breakdown.dmgMultiplier - mult(label, talent, []).breakdown.dmgMultiplier;
    expect(gain("Four Winds' Ascension DMG", 'skill')).toBeCloseTo(0.3, 5);
    expect(gain('Azure Devour DMG', 'skill')).toBeCloseTo(0.3, 5);
    expect(gain('1-Hit DMG', 'normal')).toBeCloseTo(0.3, 5);
    expect(gain('Skill DMG', 'skill')).toBeCloseTo(0, 9);
  });
});
