/** Efeitos que o Genshin Optimizer calcula e entraram na curadoria `go-noite`. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeProject, resolveProject, type EffectsData, type GameData, type MemberRef, type RotationProject } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

function hit(character: string, constellation: number, label: string, mates: string[] = []) {
  const base = sampleProject();
  const ref = (name: string, c: number) => ({ character: name, constellation: c, weapon: 'Sem arma', refinement: 1, artifacts: base.members[0].artifacts, talents: { normal: 10, skill: 10, burst: 10 } }) as unknown as MemberRef;
  const project = {
    ...base, compat: undefined, elementMode: 'kit', buffWindows: [], extras: [],
    members: [ref(character, constellation), ...mates.map((m) => ref(m, 0))],
    actions: [{ id: 'a', member: 0, move: { character, talent: 'normal', label, variant: 0 }, executions: 1, reaction: 'none', activeTags: [], dmgAdjust: 0, time: 0 }],
  } as unknown as RotationProject;
  const r = resolveProject(project, game, effects);
  return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.actions[0];
}

describe('efeitos novos', () => {
  it('Arlecchino C1: +100% do ATK × Vínculo em cada Normal, além do Masque', () => {
    const c0 = hit('Arlecchino', 0, '1-Hit DMG');
    const c1 = hit('Arlecchino', 1, '1-Hit DMG');
    // Vínculo padrão de 100%: um acerto soma 1 × ATK.
    expect(c1.flatDamage - c0.flatDamage).toBeCloseTo(c1.stats.atk, -1);
  });

  it('Charlotte A4: +5% de DMG Cryo por aliado de fora de Fontaine, até 3', () => {
    const dmg = (mates: string[]) => hit('Charlotte', 0, '1-Hit DMG', mates).breakdown.dmgMultiplier;
    const alone = dmg([]);
    expect(dmg(['Furina']) - alone).toBeCloseTo(0);
    expect(dmg(['Bennett']) - alone).toBeCloseTo(0.05);
    expect(dmg(['Bennett', 'Xiangling', 'Kaeya']) - alone).toBeCloseTo(0.15);
  });
});
