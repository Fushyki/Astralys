/** DMG e crítico por elemento do golpe (como no Genshin Optimizer) e o bônus de Normal só elemental da Candace. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeProject, assembleTeam, resolveProject, type EffectsData, type GameData, type RotationProject } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

/** Dois personagens; os golpes são do 1º, com os buffs do 2º ligados ou não. */
function run(first: string, second: string, element: 'Physical' | 'Pyro' | 'Hydro' | 'Cryo', constellation: number, on: boolean) {
  const base = sampleProject();
  const weapon = (name: string) => game.weapons.find((w) => w.type === game.characters.find((c) => c.name === name)!.weapon && w.rarity === 3)!.name;
  const members = [first, second].map((character, i) => ({ ...base.members[i], character, weapon: weapon(character), constellation, primarySet: undefined, secondarySet: undefined }));
  const draft = { ...base, compat: undefined, elementMode: 'kit', members, buffWindows: [], disabled: [], actions: [] } as unknown as RotationProject;
  const tags = on ? assembleTeam(resolveProject(draft, game, effects).team).buffs.filter((b) => b.id.startsWith('cbuff-1-')).map((b) => b.tag) : [];
  const project = { ...draft, actions: [{ id: 'a', member: 0, move: { character: first, talent: 'normal', label: '1-Hit DMG', variant: 0 }, element, executions: 1, reaction: 'none', activeTags: tags, dmgAdjust: 0, time: 0 }] } as unknown as RotationProject;
  const r = resolveProject(project, game, effects);
  return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.actions[0];
}

describe('bônus por elemento do golpe', () => {
  it('Shenhe C2: o Dano Crítico Cryo entra no golpe Cryo da Eula e não no Físico', () => {
    const gain = (element: 'Physical' | 'Cryo') => run('Eula', 'Shenhe', element, 2, true).critDmg - run('Eula', 'Shenhe', element, 2, false).critDmg;
    expect(gain('Cryo')).toBeCloseTo(0.15);
    expect(gain('Physical')).toBeCloseTo(0);
  });

  it('Bennett C6: o +15% Pyro alcança o golpe infundido de quem não é Pyro', () => {
    const bonus = (element: 'Physical' | 'Pyro') => run('Noelle', 'Bennett', element, 6, true).breakdown.dmgMultiplier - run('Noelle', 'Bennett', element, 6, false).breakdown.dmgMultiplier;
    expect(bonus('Pyro')).toBeCloseTo(0.15);
    expect(bonus('Physical')).toBeCloseTo(0);
  });

  it('Candace: o bônus de Normal só vale no golpe que não é Físico', () => {
    const bonus = (element: 'Physical' | 'Hydro') => run('Noelle', 'Candace', element, 0, true).breakdown.dmgMultiplier - run('Noelle', 'Candace', element, 0, false).breakdown.dmgMultiplier;
    expect(bonus('Hydro')).toBeGreaterThan(0.19);
    expect(bonus('Physical')).toBeCloseTo(0);
  });
});
