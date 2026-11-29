/** Shattering Pressure de dois elementos (Freminet) e o Venti Hexerei (Windsunder e Stormeye). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeProject, resolveProject, type EffectsData, type GameData, type MemberRef, type RotationProject } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

type Hit = { talent: 'normal' | 'skill' | 'burst' | 'proc'; label: string };
function run(team: string[], hits: Hit[], windows: string[] = [], hex = false) {
  const base = sampleProject();
  const project = {
    ...base, compat: undefined, elementMode: 'kit', extras: [],
    members: team.map((character) => ({ character, constellation: 0, weapon: 'Sem arma', refinement: 1, artifacts: base.members[0].artifacts, talents: { normal: 10, skill: 10, burst: 10 }, ...(hex ? { factions: ['hexerei'] } : {}) }) as unknown as MemberRef),
    buffWindows: windows.map((tag, i) => ({ id: `w${i}`, tag: `label:${tag}`, start: 0, end: 100, whole: true })),
    actions: hits.map((h, i) => ({ id: `a${i}`, member: 0, move: { character: team[0], talent: h.talent, label: h.label, variant: 0 }, executions: 1, reaction: 'none', activeTags: [], tagSource: 'windows', dmgAdjust: 0, time: i })),
  } as unknown as RotationProject;
  const r = resolveProject(project, game, effects);
  return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.actions;
}

describe('Freminet: golpes de dois elementos', () => {
  it('a parte Cryo e a parte Física são golpes separados, com os multiplicadores do texto', () => {
    const [cryo, phys] = run(['Freminet'], [{ talent: 'skill', label: 'Level 2 Shattering Pressure DMG (Cryo)' }, { talent: 'skill', label: 'Level 2 Shattering Pressure DMG (Physical)' }]);
    expect([cryo.element, phys.element]).toEqual(['Cryo', 'Physical']);
    expect(cryo.scale.atk).toBeCloseTo(1.263, 3);
    expect(phys.scale.atk).toBeCloseTo(1.5337, 3);
  });
});

describe('Venti Hexerei', () => {
  const team = ['Venti', 'Fischl'];

  it('a flecha Windsunder vale a porcentagem do Normal pelo nível do talento, em Anemo', () => {
    const [normal, wind] = run(team, [{ talent: 'normal', label: '1-Hit DMG' }, { talent: 'proc', label: 'char:windsunder-1' }]);
    expect(wind.scale.atk / normal.scale.atk).toBeCloseTo(2.5);
    expect(wind.element).toBe('Anemo');
  });

  it('o Stormeye a 135% só com a janela ligada', () => {
    const hit: Hit[] = [{ talent: 'burst', label: 'DoT' }];
    const off = run(team, hit, [], true)[0];
    const on = run(team, hit, ['Venti Hexerei: Stormeye'], true)[0];
    expect(on.breakdown.base / off.breakdown.base).toBeCloseTo(1.35);
  });
});
