/** Navia como no Genshin Optimizer: acúmulos gastos e tiros que acertam no disparo da Habilidade. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeProject, assembleTeam, damageTable, resolveProject, type EffectsData, type GameData, type RotationProject } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

const SHOT = 'Rosula Shardshot Base DMG';
function run(constellation: number, choices: { label?: string; points?: number; shots?: number }[]) {
  const base = sampleProject();
  const project = {
    ...base,
    compat: undefined,
    elementMode: 'kit',
    buffWindows: [],
    members: base.members.map((m, i) => (i === 0 ? { character: 'Navia', constellation, weapon: "Wolf's Gravestone", refinement: 1, artifacts: m.artifacts, talents: { normal: 10, skill: 10, burst: 10 } } : m)),
    actions: choices.map((c, i) => ({ id: `a${i}`, member: 0, move: { character: 'Navia', talent: 'skill', label: c.label ?? SHOT, variant: 0 }, executions: 1, reaction: 'none', activeTags: [], dmgAdjust: 0, time: i, ...(c.points !== undefined ? { points: c.points } : {}), ...(c.shots !== undefined ? { shots: c.shots } : {}) })),
  } as unknown as RotationProject;
  const r = resolveProject(project, game, effects);
  return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result.actions;
}

describe('Navia: Crystal Shrapnel no disparo', () => {
  it('tiros que acertam somam sobre o golpe base (11 tiros = 200%)', () => {
    const [one, five, six, all] = run(0, [{ points: 3, shots: 1 }, { points: 3, shots: 5 }, { points: 3, shots: 6 }, { points: 3, shots: 11 }]);
    expect(five.scale.atk / one.scale.atk).toBeCloseTo(1.2);
    expect(six.scale.atk / one.scale.atk).toBeCloseTo(1.36);
    expect(all.scale.atk / one.scale.atk).toBeCloseTo(2);
  });

  it('sem acúmulo saem 5 tiros, e não passa do que saiu', () => {
    const [none, over] = run(0, [{ points: 0 }, { points: 0, shots: 11 }]);
    expect(none.scale.atk).toBeCloseTo(7.1064 * 1.2, 3);
    expect(over.scale.atk).toBeCloseTo(none.scale.atk);
  });

  it('sem escolha vale o máximo: 6 acúmulos e 11 tiros', () => {
    const [free, six] = run(0, [{}, { points: 6, shots: 11 }]);
    expect(free.avg).toBeCloseTo(six.avg);
    expect(free.scale.atk).toBeCloseTo(7.1064 * 2, 3);
  });

  it('acima de 3 acúmulos: +15% de dano cada, também na Surging Blade', () => {
    const [three, six, blade3, blade6] = run(0, [{ points: 3 }, { points: 6 }, { label: 'Surging Blade DMG', points: 3 }, { label: 'Surging Blade DMG', points: 6 }]);
    expect(six.breakdown.dmgMultiplier - three.breakdown.dmgMultiplier).toBeCloseTo(0.45);
    expect(blade6.breakdown.dmgMultiplier - blade3.breakdown.dmgMultiplier).toBeCloseTo(0.45);
    expect(blade6.scale.atk).toBeCloseTo(0.648);
  });

  it('C2 dá Taxa Crítica (até 36%) e C6 Dano Crítico (até 135%) só no disparo', () => {
    const [c0] = run(0, [{ points: 6 }]);
    const [two, six, blade] = run(6, [{ points: 2 }, { points: 6 }, { label: 'Surging Blade DMG', points: 6 }]);
    expect(two.critRate - c0.critRate).toBeCloseTo(0.24);
    expect(six.critRate - c0.critRate).toBeCloseTo(0.36);
    expect(six.critDmg - c0.critDmg).toBeCloseTo(1.35);
    expect(blade.critDmg).toBeCloseTo(c0.critDmg);
  });
});

describe('Navia: A1 na aba Talentos', () => {
  const table = (disabled: string[]) => {
    const base = sampleProject();
    const project = { ...base, compat: undefined,
    elementMode: 'kit', disabled, members: base.members.map((m, i) => (i === 0 ? { ...m, character: 'Navia', weapon: "Wolf's Gravestone" } : m)), actions: [], buffWindows: [] } as unknown as RotationProject;
    const r = resolveProject(project, game, effects);
    const assembly = assembleTeam(r.team);
    return damageTable({ team: r.team, assembly, rolls: r.team.members.map(() => ({ ATK: 0, 'ATK%': 0, HP: 0, 'HP%': 0, DEF: 0, 'DEF%': 0, EM: 0, ER: 0, CR: 0, CD: 0 })), member: 0, moves: game.moves, reaction: 'none' }).find((x) => x.move.label === '1-Hit DMG')!.element;
  };
  it('ligada infunde Geo; desligada fica Físico', () => {
    expect(table([])).toBe('Geo');
    expect(table(['cbuff-0-a1'])).toBe('Physical');
  });
});
