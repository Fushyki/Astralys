/** Cura e escudo na aba Talentos: números do Genshin Optimizer com o Bônus de Cura e a Força do Escudo da build. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import support from '../../src/effects/support.json';
import { resolveProject, type EffectsData, type GameData, type MemberRef, type RotationProject } from '../../src/engine';
import { SUPPORT_SETS, SUPPORT_WEAPONS, supportOf } from '../../src/features/character/support';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

const STATS = { atk: 2000, hp: 30000, def: 1000, em: 100 };
function of(character: string, patch: Partial<MemberRef> = {}, weapon = 'Dull Blade') {
  const base = sampleProject();
  const ref = { character, weapon, refinement: 1, artifacts: { ...base.members[0].artifacts, circlet: 'CR' }, talents: { normal: 10, skill: 10, burst: 10 }, ...patch } as MemberRef;
  const resolved = resolveProject({ ...base, compat: undefined, members: [ref], actions: [], buffWindows: [] } as unknown as RotationProject, game, effects);
  const member = resolved.team.members[0];
  return { ...supportOf({ member, ref, team: resolved.team.members, stats: STATS }), member };
}

describe('cura e escudo', () => {
  it('Jean: cura do Supremo = % do ATK + fixo, com o stat de ascensão (Bônus de Cura)', () => {
    const r = of('Jean');
    const bonus = r.member.character.ascension!.value;
    const regen = r.rows.find((x) => x.id === 'burst.regen')!;
    // Nível 10: 452,16% do ATK + 3389.
    expect(regen.value).toBeCloseTo((4.5216 * 2000 + 3388.9717) * (1 + bonus), 2);
    expect(r.heal.map((h) => h.name)).toEqual(['Ascensão']);
  });

  it('a tiara de Bônus de Cura soma', () => {
    const base = of('Bennett').rows.find((x) => x.id === 'burst.regen')!.value;
    const circlet = of('Bennett', { artifacts: { ...sampleProject().members[0].artifacts, circlet: 'Healing' } }).rows.find((x) => x.id === 'burst.regen')!.value;
    expect(circlet / base).toBeCloseTo(1.359);
  });

  it('constelação libera linhas e reforça outras (Diona C2: escudo +15%)', () => {
    const c0 = of('Diona', {}, 'Favonius Warbow').rows;
    const c2 = of('Diona', { constellation: 2 }, 'Favonius Warbow').rows;
    const shield = (rows: typeof c0, id: string) => rows.find((x) => x.id === id)?.value;
    expect(shield(c2, 'skill.pressShield')! / shield(c0, 'skill.pressShield')!).toBeCloseTo(1.15);
    expect(shield(c0, 'constellation2.pressShield')).toBeUndefined();
    expect(shield(c2, 'constellation2.pressShield')).toBeGreaterThan(0);
  });

  it('passiva só depois da ascensão dela', () => {
    expect(of('Jean', { level: 19 }).rows.some((x) => x.id === 'passive1.a1Regen')).toBe(false);
    expect(of('Jean').rows.some((x) => x.id === 'passive1.a1Regen')).toBe(true);
  });

  it('Sayu C6: a Proficiência do Daruma para de contar em 2000', () => {
    const entry = (support.characters.Sayu as { id: string; variants: { c: number; cap?: { at: number } }[] }[]).find((e) => e.id === 'burst.darumaHeal')!;
    expect(entry.variants.find((v) => v.c === 6)!.cap!.at).toBe(2000);
  });

  it('as armas e os conjuntos citados existem nos dados', () => {
    for (const w of SUPPORT_WEAPONS) expect(game.weapons.some((x) => x.name === w), w).toBe(true);
    for (const s of SUPPORT_SETS) expect(game.artifacts.some((x) => x.name === s), s).toBe(true);
    for (const name of Object.keys(support.characters)) expect(game.characters.some((c) => c.name === name), name).toBe(true);
  });
});
