import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeProject, resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { simRotation, usesOf } from '../../src/features/simular/simularModel';
import { sampleForApp } from '../../src/features/rotation/persistence';
import { addAction } from '../../src/features/rotation/projectOps';
import { updateMember } from '../../src/features/rotation/teamOps';

const json = <T>(rel: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', rel), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') };
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') };

const p = sampleForApp();
const mavuika = effects.characters.find((c) => c.character === 'Mavuika');
const at = (project: typeof p, c: number, counts: Record<string, number> = {}) =>
  simRotation(updateMember(project, 0, { constellation: c || undefined }), 0, mavuika, undefined, { counts });

describe('Simular: danos extras', () => {
  const withC6 = addAction(p, { member: 0, move: { character: 'Mavuika', talent: 'proc', label: 'char:c6a', variant: 0 }, time: 5, executions: 3 });

  it('golpe da C6 na rotação sai da simulação abaixo da C6 e fica na C6', () => {
    expect(usesOf(at(withC6, 0), 0, 'char:c6a')).toBe(0);
    expect(usesOf(at(withC6, 6), 0, 'char:c6a')).toBe(3);
  });

  it('põe, muda e tira o dano extra sem mexer no time salvo', () => {
    const before = JSON.stringify(p);
    const added = at(p, 6, { 'char:c6a': 2 });
    expect(usesOf(added, 0, 'char:c6a')).toBe(2);
    expect(JSON.stringify(p)).toBe(before);
    expect(usesOf(at(withC6, 6, { 'char:c6a': 1 }), 0, 'char:c6a')).toBe(1);
    expect(usesOf(at(withC6, 6, { 'char:c6a': 0 }), 0, 'char:c6a')).toBe(0);
    // Escolha feita para a C6 não vaza para a C0.
    expect(usesOf(at(p, 0, { 'char:c6a': 2 }), 0, 'char:c6a')).toBe(0);
    const dps = (x: typeof p) => {
      const r = resolveProject(x, game, effects);
      return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.totals.dps;
    };
    expect(dps(added)).toBeGreaterThan(dps(at(p, 6)));
  });
});
