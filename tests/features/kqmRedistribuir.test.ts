import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { analyzeProject, resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { loadoutFromPieces, type GoodArtifact } from '../../src/features/good/goodImport';
import { MANUAL_LOCATION } from '../../src/features/good/kqmPieces';
import { sampleForApp } from '../../src/features/rotation/persistence';

const root = path.resolve(__dirname, '../..');
const json = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') };
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') };

/** Mesmo caminho dos botões "Otimizado KQM" e "Otimizado Comum": personagem sem peças, com os stats principais e o set das peças dadas. */
function redistribute(setKey: string, circlet: string, comum = false): number[] {
  const project = sampleForApp();
  const i = project.members.findIndex((m) => m.character === 'Mavuika');
  const mk = (slotKey: GoodArtifact['slotKey'], mainStatKey: string): GoodArtifact => ({ setKey, slotKey, rarity: 5, level: 20, mainStatKey, substats: [], location: MANUAL_LOCATION });
  const pieces = [mk('flower', 'hp'), mk('plume', 'atk'), mk('sands', 'atk_'), mk('goblet', 'pyro_dmg_'), mk('circlet', circlet)];
  const lo = loadoutFromPieces(pieces, game);
  const probe = { ...project.members[i], pieces: undefined, piecesChoice: 'generic' as const, noArtifacts: undefined, manualRolls: undefined, forcedCritRolls: undefined, artifacts: lo.artifacts, primarySet: lo.primarySet, secondarySet: lo.secondarySet, fourPiece: lo.fourPiece, ...(comum ? { totalRolls: undefined } : {}) };
  const r = resolveProject({ ...project, members: project.members.map((m, j) => (j === i ? probe : m)) }, game, effects);
  const team = comum ? { ...r.team, members: r.team.members.map((m, j) => (j === i ? { ...m, liquidRolls: undefined, teamCrit: true } : m)) } : r.team;
  const rolls = analyzeProject({ team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.rolls[i];
  return [rolls.CR, rolls.CD, rolls['ATK%'], rolls.EM, rolls.ER, Object.values(rolls).reduce((a, b) => a + b, 0)];
}

it('o comum usa os 45 procs das peças 5★ e o KQM os 40, um depois do outro', () => {
  expect(redistribute('ObsidianCodex', 'critDMG_', true)[5]).toBe(45);
  expect(redistribute('ObsidianCodex', 'critDMG_')[5]).toBe(40);
});

it('KQM redistribui os procs conforme o set e o stat principal das peças, respeitando o teto do KQMS', () => {
  const codex = redistribute('ObsidianCodex', 'critDMG_');
  const gladiator = redistribute('GladiatorsFinale', 'critDMG_');
  expect(codex[0]).toBeLessThanOrEqual(gladiator[0]); // +40% de Taxa do set: nunca mais procs de CR
  expect(Math.max(codex[0], gladiator[0])).toBeLessThanOrEqual(12); // 2 fixos + até 10 livres (2 por peça)
  expect(redistribute('ObsidianCodex', 'critRate_')[0]).toBeLessThanOrEqual(10); // tiara de Taxa: a peça não recebe CR livre (4 peças x 2 = 8, + 2 fixos)
});

it('o comum enxerga o crítico dos buffs: rende mais que a regra da planilha com os mesmos 45 procs', () => {
  const base = sampleForApp();
  const i = base.members.findIndex((m) => m.character === 'Mavuika');
  const project = { ...base, members: base.members.map((m, j) => (j === i ? { ...m, totalRolls: undefined, pieces: undefined, manualRolls: undefined } : m)) };
  const r = resolveProject(project, game, effects);
  const run = (teamCrit: boolean) => {
    const team = { ...r.team, members: r.team.members.map((m, j) => (j === i ? { ...m, liquidRolls: undefined, teamCrit } : m)) };
    return analyzeProject({ team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization;
  };
  const sum = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
  const [old, now] = [run(false), run(true)];
  expect(sum(now.rolls[i])).toBe(sum(old.rolls[i]));
  expect(now.result.members[i].avg).toBeGreaterThan(old.result.members[i].avg * 1.05);
});
