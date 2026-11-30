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

const flat = (effects.flatDamage as { source: string; reaction?: string; field?: string; perPoint: number; threshold: number; capPerHit?: number; stacks?: number }[]).filter((e) => e.source === "Vodyanitsa" && e.reaction === "stellarswirl");

describe("Vodyanitsa A4 no Redemoinho Estelar (#101)", () => {
  it("0,26 do HP acima de 40.000, até 6.500; 25 acúmulos em campo e 10 fora", () => {
    expect(flat.map((e) => [e.field, e.perPoint, e.threshold, e.capPerHit, e.stacks])).toEqual([["on", 0.26, 40000, 6500, 25], ["off", 0.26, 40000, 6500, 10]]);
  });
  it("soma na base do golpe Redemoinho Estelar do personagem em campo, só com a faixa ligada", () => {
    const team: Mem[] = [{ character: "Vesna" }, { character: "Vodyanitsa" }];
    const hit: Act = { member: 0, talent: "burst", label: "Spirit Blade Stellar Swirl DMG" };
    const tag = "flat:Vodyanitsa|Lead Vocal (Vodyanitsa, Redemoinho Estelar)";
    // O time de teste não chega a 40.000 de HP: zera o limiar só aqui, para ver o dano fixo entrar.
    for (const e of effects.flatDamage as { source: string; threshold: number }[]) if (e.source === "Vodyanitsa") e.threshold = 0;
    const [off] = run(team, [hit]);
    const [on] = run(team, [{ ...hit, tags: [tag] }]);
    const use = on.flatUse?.find((u) => u.name.includes("Redemoinho Estelar"));
    expect(use?.hits).toBe(1);
    expect(on.avg).toBeGreaterThan(off.avg);
  });
});
