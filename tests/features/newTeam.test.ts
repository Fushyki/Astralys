import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NO_WEAPON, analyzeProject, parseProject, resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { afterJoin, buildNewTeam, defaultTeamName, hasBasicRotation } from '../../src/features/rotation/newTeam';
import { addMember, nakedMember, replaceMember } from '../../src/features/rotation/teamOps';
import { addAction } from '../../src/features/rotation/projectOps';

const root = path.resolve(__dirname, '../..');
const json = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const game: GameData = {
  characters: json('src/data/generated/characters.json'),
  moves: json('src/data/generated/moves.json'),
  weapons: json('src/data/generated/weapons.json'),
  artifacts: json('src/data/generated/artifacts.json'),
};
const effects: EffectsData = {
  characters: json('src/effects/characters.json'),
  weapons: json('src/effects/weapons.json'),
  sets: json('src/effects/sets.json'),
  flatDamage: json('src/effects/flatDamage.json'),
};
const run = (p: ReturnType<typeof buildNewTeam>) => {
  const r = resolveProject(p, game, effects);
  return analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient });
};

describe('time novo', () => {
  const names = ['Hu Tao', 'Xingqiu', 'Yelan', 'Zhongli'];

  it('rotação básica: habilidade e supremo de cada um, em ordem e sem repetir tempo', () => {
    const p = buildNewTeam({ characters: names }, game);
    expect(p.members.map((m) => m.character)).toEqual(names);
    expect(p.actions).toHaveLength(8);
    expect(p.actions.map((a) => a.move.talent)).toEqual(['skill', 'burst', 'skill', 'burst', 'skill', 'burst', 'skill', 'burst']);
    const times = p.actions.map((a) => a.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(times.length);
    expect(p.config.rotationDuration).toBeGreaterThan(times[times.length - 1]);
  });

  it('o projeto sai válido, sem nada do time de exemplo, e o motor calcula dano', () => {
    const p = buildNewTeam({ characters: names }, game);
    expect(() => parseProject(JSON.parse(JSON.stringify(p)))).not.toThrow();
    expect(p.extras).toEqual([]);
    expect(p.compat).toBe('none');
    expect(p.meta.favorite).toBeUndefined();
    expect(run(p).optimization.result.totals.avg).toBeGreaterThan(0);
  });

  it('todo membro entra sem arma e sem artefatos', () => {
    for (const m of buildNewTeam({ characters: names }, game).members) expect(m).toMatchObject({ weapon: NO_WEAPON, noArtifacts: true, piecesChoice: 'generic' });
  });

  it('nome padrão, repetidos ignorados e no máximo 4', () => {
    expect(defaultTeamName(['A', 'B'])).toBe('A · B');
    const p = buildNewTeam({ characters: ['Citlali', 'Citlali', 'Bennett', 'Mavuika', 'Iansan', 'Xingqiu'], name: '  Meu time ' }, game);
    expect(p.members.map((m) => m.character)).toEqual(['Citlali', 'Bennett', 'Mavuika', 'Iansan']);
    expect(p.name).toBe('Meu time');
  });

  it('exige pelo menos um personagem', () => {
    expect(() => buildNewTeam({ characters: [] }, game)).toThrow(/pelo menos um/);
  });
});

describe('quem entra num time (afterJoin)', () => {
  const start = () => buildNewTeam({ characters: ['Hu Tao'] }, game, effects);
  const join = (p: ReturnType<typeof start>, name: string) => afterJoin(p, addMember(p, nakedMember(name, game)), p.members.length, game, effects);

  it('um por um dá o mesmo time que montar de uma vez: nome e E/Q de todos', () => {
    let p = start();
    for (const n of ['Xingqiu', 'Yelan', 'Zhongli']) p = join(p, n);
    const whole = buildNewTeam({ characters: ['Hu Tao', 'Xingqiu', 'Yelan', 'Zhongli'] }, game, effects);
    expect(p.name).toBe(whole.name);
    expect(p.actions.map((a) => [a.member, a.move.label, a.time])).toEqual(whole.actions.map((a) => [a.member, a.move.label, a.time]));
    expect(p.config.rotationDuration).toBe(whole.config.rotationDuration);
  });

  it('nome escolhido pelo usuário não muda', () => {
    const p = { ...start(), name: 'Meu melt' };
    expect(join(p, 'Xingqiu').name).toBe('Meu melt');
  });

  it('rotação que o usuário mexeu não ganha golpes sozinha', () => {
    const base = start();
    const edited = addAction(base, { member: 0, move: { character: 'Hu Tao', talent: 'normal', label: base.actions.length ? 'Normal Attack' : 'x', variant: 0 }, time: 9 });
    expect(hasBasicRotation(edited, game)).toBe(false);
    const joined = join(edited, 'Xingqiu');
    expect(joined.members).toHaveLength(2);
    expect(joined.actions).toHaveLength(edited.actions.length);
  });

  it('trocar o personagem de uma vaga põe E e Q do novo no lugar dos do antigo', () => {
    const two = join(start(), 'Xingqiu');
    const swapped = afterJoin(two, replaceMember(two, 1, nakedMember('Yelan', game)), 1, game, effects);
    expect(swapped.members.map((m) => m.character)).toEqual(['Hu Tao', 'Yelan']);
    expect(swapped.actions.filter((a) => a.member === 1).map((a) => a.move.talent)).toEqual(['skill', 'burst']);
    expect(swapped.actions.every((a) => a.move.character === swapped.members[a.member].character)).toBe(true);
  });
});
