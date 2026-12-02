import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NO_WEAPON, analyzeProject, parseProject, resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { sampleProject } from '../../src/features/rotation/persistence';
import { buildNewTeam } from '../../src/features/rotation/newTeam';
import { updateMember, withoutGear } from '../../src/features/rotation/teamOps';
import { mainsText, setPiecesText } from '../../src/features/team/teamModel';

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
const run = (p: ReturnType<typeof sampleProject>) => {
  const r = resolveProject(p, game, effects);
  return { r, a: analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }) };
};

describe('time da Comunidade (#111)', () => {
  const published = sampleProject();
  const dono = { ...published, members: published.members.map((m, i) => (i === 0 ? { ...m, refinement: 5, manualRolls: { HP: 1, 'HP%': 1, ATK: 1, 'ATK%': 1, DEF: 1, 'DEF%': 1, EM: 1, ER: 1, CR: 20, CD: 20 }, pieces: [{ slotKey: 'flower' as const, setKey: 'ObsidianCodex', rarity: 5, mainStatKey: 'hp', level: 20, substats: [{ key: 'critRate_', value: 10 }], location: 'Mavuika' }] } : m)) };
  const copy = withoutGear(dono);

  it('abre sem arma, refino, sets, peças e substats; o resto do build fica', () => {
    for (const [i, m] of copy.members.entries()) {
      expect(m).toMatchObject({ weapon: NO_WEAPON, noArtifacts: true, piecesChoice: 'generic', character: dono.members[i].character, talents: dono.members[i].talents });
      expect(m.constellation).toBe(dono.members[i].constellation);
      for (const key of ['pieces', 'manualRolls', 'refinement', 'primarySet', 'secondarySet'] as const) expect(m[key]).toBeUndefined();
    }
    expect(copy.actions).toEqual(dono.actions);
    expect(copy.buffWindows.some((w) => /^gear:/.test(w.tag))).toBe(false);
    expect(mainsText(copy.members[0], 'Pyro')).toBe('sem artefatos');
    expect(setPiecesText(copy.members[0]).name).toBe('Sem artefatos');
  });

  it('o motor calcula a cópia sem nenhum atributo de artefato', () => {
    expect(() => parseProject(JSON.parse(JSON.stringify(copy)))).not.toThrow();
    const { r, a } = run(copy);
    for (const m of r.team.members) {
      expect(m.externalStats).toEqual({});
      expect(m.primarySet).toBeUndefined();
      expect(Object.values(m.manualRolls!).every((v) => v === 0)).toBe(true);
    }
    const avg = a.optimization.result.totals.avg;
    expect(avg).toBeGreaterThan(0);
    expect(avg).toBeLessThan(run(published).a.optimization.result.totals.avg);
  });

  it('escolher um set tira o membro do "sem artefatos" e o set passa a contar', () => {
    const novo = buildNewTeam({ characters: ['Hu Tao'], rotation: 'blank' }, game);
    const comSet = updateMember(novo, 0, { primarySet: 'Crimson Witch of Flames', fourPiece: true });
    expect(comSet.members[0].noArtifacts).toBeUndefined();
    expect(run(comSet).r.team.members[0].primarySet?.name).toBe('Crimson Witch of Flames');
    expect(updateMember(novo, 0, { constellation: 1 }).members[0].noArtifacts).toBe(true);
  });
});
