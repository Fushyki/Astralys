/** Bônus sem janela que vale só em certos golpes (`onlyLabels` sem `timed`): Furina, Nahida e Alhaitham (A4). */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeProject, resolveProject, type EffectsData, type GameData, type RotationProject } from '../../src/engine';
import { buffLanes } from '../../src/features/rotation/buffLanes';
import { sampleProject } from '../../src/features/rotation/persistence';

const json = <T>(p: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../..', p), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') } as unknown as GameData;
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') } as unknown as EffectsData;

/** Troca o 1º membro pelo personagem (mesma arma do tipo dele) e coloca um golpe por rótulo, sem janelas. */
function run(name: string, labels: [talent: 'skill' | 'burst', label: string][]) {
  const character = game.characters.find((c) => c.name === name)!;
  const base = sampleProject();
  const weapon = game.weapons.find((w) => w.type === character.weapon && w.rarity === 4)!;
  const project: RotationProject = {
    ...base,
    elementMode: 'kit',
    buffWindows: [],
    members: base.members.map((m, i) => (i === 0 ? { character: name, weapon: weapon.name, refinement: 1, artifacts: m.artifacts, talents: m.talents } : m)),
    actions: labels.map(([talent, label], i) => ({ id: `a${i}`, member: 0, move: { character: name, talent, label, variant: 0 }, executions: 1, reaction: 'none', activeTags: [], dmgAdjust: 0, time: i })),
  } as unknown as RotationProject;
  const r = resolveProject(project, game, effects);
  const result = analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient });
  return { hits: result.optimization.result.actions, lanes: buffLanes(r.team), sheet: result.memberStats[0] };
}

describe('bônus só em certos golpes, sem janela', () => {
  it('Furina A4: entra nos Salon Members e não no Ousia Bubble', () => {
    const { hits, lanes } = run('Furina', [['skill', 'Gentilhomme Usher DMG'], ['skill', 'Ousia Bubble DMG']]);
    expect(hits[0].stats.dmgByType.skill - hits[1].stats.dmgByType.skill).toBeGreaterThan(0);
    // Não vira faixa na linha do tempo: não há janela para o usuário criar.
    expect(lanes.map((l) => l.tag)).not.toContain('label:Furina A4');
  });

  it('Nahida A4: dano e Taxa Crítica só na Tri-Karma', () => {
    const { hits, sheet } = run('Nahida', [['skill', 'Tri-Karma Purification DMG'], ['skill', 'Press DMG']]);
    expect(hits[0].stats.dmgByType.skill).toBeGreaterThan(hits[1].stats.dmgByType.skill);
    expect(hits[0].critRate).toBeGreaterThan(hits[1].critRate);
    // A ficha com tudo ligado não recebe o bônus que é só de um golpe.
    expect(sheet.critRate).toBeCloseTo(hits[1].critRate);
  });

  it('Alhaitham A4: entra no Projection Attack e não no Rush Attack', () => {
    const { hits } = run('Alhaitham', [['skill', '1-Mirror Projection Attack DMG'], ['skill', 'Rush Attack DMG']]);
    expect(hits[0].stats.dmgByType.skill).toBeGreaterThan(hits[1].stats.dmgByType.skill);
  });
});
