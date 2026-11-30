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

type Act = { member: number; talent: 'normal' | 'skill' | 'burst' | 'proc'; label: string; tags?: string[] };
type Mem = { character: string; constellation?: number; factions?: ('hexerei' | 'moonsign')[] };
function run(members: Mem[], actions: Act[]) {
  const p = {
    ...sampleProject(), compat: 'none', elementMode: 'personagem',
    members: members.map((m) => ({ ...defaultMember(m.character, game), ...m })),
    actions: actions.map((a, i) => ({
      id: `a${i}`, member: a.member, move: { character: members[a.member].character, talent: a.talent, label: a.label, variant: 0 },
      executions: 1, reaction: 'none', activeTags: a.tags ?? [], tagSource: 'manual', dmgAdjust: 0, time: i,
    })),
    buffWindows: [], disabled: [],
  };
  const r = resolveProject(semAuto(p as never, game, effects), game, effects);
  const asm = assembleTeam(r.team);
  const out = evaluateRotation({ members: r.team.members, assembly: asm, config: r.team.config, rolls: r.team.members.map(() => minimumRolls(2)), flatEffects: r.flatEffects }, r.actions).actions;
  return Object.assign(out, { tags: [...new Set(asm.buffs.map((b) => b.tag))] });
}
const tagsOf = (members: Mem[]) => run(members, [{ member: 0, talent: 'normal', label: '1-Hit DMG' }]).tags;

describe("notas parciais que o GO calcula (#100)", () => {
  const burst: Act = { member: 0, talent: "burst", label: "Skill DMG" };
  it("Yae C6: +200% de Dano Crítico de Condução Estelar, sempre", () => {
    const rb = (c: number) => (run([{ character: "Yae Miko", constellation: c }], [burst])[0].stats.reactionBonus as Record<string, number>).stellarconductCritDmg ?? 0;
    expect(rb(6) - rb(5)).toBeCloseTo(2, 9);
  });
  it("Ifa A1 e C2: Lunar-Carregado 0,2% por ponto", () => {
    const ifa: Mem[] = [{ character: "Ifa", constellation: 2 }];
    const [on] = run(ifa, [{ member: 0, talent: "normal", label: "1-Hit DMG", tags: ["label:Ifa A1 (Rescue Essentials)", "label:Ifa C2 (limite +50)"] }]);
    const rb = on.stats.reactionBonus as Record<string, number>;
    expect(rb.lunarcharged).toBeCloseTo(0.4, 9);
    expect(rb.stellarswirl).toBeCloseTo(0.48, 6);
  });
  it("Durin: faixas só dos elementos presentes no time, com 35% no Hexerei", () => {
    const solo = tagsOf([{ character: "Durin", constellation: 2 }]);
    expect(solo.some((t) => t.includes("Durin A1 (RES Electro"))).toBe(false);
    const team: Mem[] = [{ character: "Durin", constellation: 2 }, { character: "Fischl" }];
    const tags = tagsOf(team);
    expect(tags).toContain("label:Durin A1 (RES Electro)");
    expect(tags).toContain("label:Durin C2 (DMG Electro)");
    expect(tags.some((t) => t.includes("Durin C2 (DMG Hydro"))).toBe(false);
    const hit: Act = { member: 1, talent: "skill", label: "Oz's ATK DMG" };
    const [on] = run(team, [{ ...hit, tags: ["label:Durin A1 (RES Electro)", "label:Durin C2 (DMG Electro)"] }]);
    const [off] = run(team, [hit]);
    expect((on.stats.resShred.Electro ?? 0) - (off.stats.resShred.Electro ?? 0)).toBeCloseTo(0.2, 9);
    expect(on.breakdown.dmgMultiplier - off.breakdown.dmgMultiplier).toBeCloseTo(0.5, 6);
  });
  it("Nicole A4: +300 de ATK nela, só na janela", () => {
    const [off] = run([{ character: "Nicole" }], [{ member: 0, talent: "normal", label: "1-Hit DMG" }]);
    const [on] = run([{ character: "Nicole" }], [{ member: 0, talent: "normal", label: "1-Hit DMG", tags: ["label:Nicole A4 (Guidance própria)"] }]);
    expect(on.stats.atk - off.stats.atk).toBeCloseTo(300, 6);
  });
});
