/** Kiongozi (A4 da Mavuika): o tempo que falta vale só nas contas de um golpe (Talentos); na rotação o buff cai sozinho (#113). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assembleTeam, evaluateRotation, resolveProject, restOf, type EffectsData, type GameData } from '../../src/engine';
import { minimumRolls } from '../../src/engine/stats';
import { activeTeamDelta } from '../../src/engine/stats';
import { sampleProject } from '../../src/features/rotation/persistence';

const root = path.resolve(__dirname, '../..');
const json = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') };
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') };

/** Time de teste: Mavuika com a constelação e os "segundos que faltam" (passos de 2 s) escolhidos. */
function setup(constellation: number, rest?: number, times: number[] = []) {
  const base = sampleProject();
  const members = base.members.map((m, i) => (i === 0 ? { ...m, constellation, ...(rest !== undefined ? { stacks: { a4: rest } } : {}) } : m));
  const p: any = {
    ...base, compat: 'none', elementMode: 'personagem', members, extras: [], disabled: [], enabled: [],
    buffWindows: [{ id: 'w1', tag: 'label:Mavuika A4', start: 5, end: 25 }],
    actions: times.map((t, i) => ({ id: `a${i}`, member: 0, move: { character: 'Mavuika', talent: 'burst', label: 'Skill DMG', variant: 0 }, executions: 1, reaction: 'none', activeTags: [], tagSource: 'windows', dmgAdjust: 0, time: t })),
  };
  return resolveProject(p, game, effects);
}

/** Bônus de DMG que a Mavuika recebe com tudo ligado e sem rotação (o que a aba Talentos mostra). */
const singleHit = (constellation: number, rest?: number) => {
  const r = setup(constellation, rest);
  return activeTeamDelta(assembleTeam({ ...r.team, disabled: [] }).buffs, 'Mavuika', 'all').dmgBonus;
};

/** Bônus de DMG em cada golpe da rotação (a janela do A4 começa em 5 s). */
const inRotation = (constellation: number, rest: number | undefined, times: number[]) => {
  const r = setup(constellation, rest, times);
  const asm = assembleTeam({ ...r.team, disabled: [] });
  const res = evaluateRotation({ members: r.team.members, assembly: asm, config: r.team.config, rolls: r.team.members.map(() => minimumRolls(2)), flatEffects: r.flatEffects }, r.actions);
  return res.actions.map((a) => a.stats.dmgBonus);
};

describe('A4 da Mavuika: segundos que faltam, só sem rotação', () => {
  it('um golpe: 20 s (padrão) vale o cheio, 10 s a metade, 0 s nada', () => {
    const full = singleHit(0);
    expect(singleHit(0, 10)).toBeCloseTo(full, 9);
    expect(full - singleHit(0, 5)).toBeCloseTo(0.2, 9);
    expect(full - singleHit(0, 0)).toBeCloseTo(0.4, 9);
  });

  it('na rotação a escolha não conta: o buff cai pelo tempo do golpe, igual a não ter escolhido', () => {
    const times = [5, 15, 24.9, 30];
    const sem = inRotation(0, undefined, times);
    const zero = inRotation(0, 0, times);
    zero.forEach((v, i) => expect(v).toBeCloseTo(sem[i], 9));
    expect(sem[0] - sem[3]).toBeCloseTo(0.4, 6);
    expect(sem[1] - sem[3]).toBeCloseTo(0.2, 6);
  });

  it('na C4 o buff não cai mais e a escolha não vale (nem na conta de um golpe)', () => {
    expect(singleHit(4, 0)).toBeCloseTo(singleHit(4), 9);
    const [start, mid] = inRotation(4, 0, [5, 15]);
    expect(mid).toBeCloseTo(start, 9);
  });

  it('restOf: só buff com decayRest, e inteiro (20 s) ou na C4 não guarda nada', () => {
    const buff = setup(0).team.members[0].characterEffect!.buffs.find((b) => b.id === 'a4')!;
    expect(buff.stacks?.decayRest).toBe(true);
    expect(restOf(buff, 0)).toBeUndefined();
    expect(restOf({ ...buff, stacks: { ...buff.stacks!, default: 3 } }, 0)).toBe(6);
    expect(restOf({ ...buff, stacks: { ...buff.stacks!, default: 3 } }, 4)).toBeUndefined();
    expect(restOf({ ...buff, stacks: { max: 10, step: 2, default: 3 } }, 0)).toBeUndefined();
  });
});
