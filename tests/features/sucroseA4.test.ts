import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { optimizeAssembled } from '../../src/engine/analysis';
import { sampleProject } from '../../src/features/rotation/persistence';
import { laneInfos } from '../../src/features/rotation/rotationModel';
import { defaultMember, nakedMember } from '../../src/features/rotation/teamOps';

const root = path.resolve(__dirname, '../..');
const json = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const game: GameData = { characters: json('src/data/generated/characters.json'), moves: json('src/data/generated/moves.json'), weapons: json('src/data/generated/weapons.json'), artifacts: json('src/data/generated/artifacts.json') };
const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') };

/** Sucrose usa a habilidade; Hu Tao, Zhongli e ela mesma vêm depois, dentro das janelas automáticas. */
function build(sucrose: ReturnType<typeof defaultMember>) {
  const members = [sucrose, defaultMember('Hu Tao', game), defaultMember('Zhongli', game)];
  const project = {
    ...sampleProject(), compat: undefined, elementMode: 'kit', members,
    actions: [0, 1, 2].map((i) => ({ id: `a${i}`, member: i, move: { character: members[i].character, talent: 'skill', label: game.moves.find((m) => m.character === members[i].character && m.talent === 'skill')!.label, variant: 0 }, executions: 1, reaction: 'none', activeTags: [], tagSource: 'auto', dmgAdjust: 0, time: i })),
    buffWindows: [], disabled: [], autoOff: [],
  } as never;
  const r = resolveProject(project, game, effects);
  const { optimization } = optimizeAssembled(r.team, { actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient });
  const lane = (label: string) => laneInfos(project, r, optimization.rolls).find((l) => l.label === label)!;
  return { optimization, lane };
}

describe('Sucrose: a Maestria que ela passa (#103)', () => {
  const em = (m: ReturnType<typeof defaultMember>) => ({ ...m, artifacts: { ...m.artifacts, sands: 'EM', goblet: 'EM', circlet: 'EM' } }) as ReturnType<typeof defaultMember>;
  it('a faixa mostra os mesmos 20% que o golpe recebe', () => {
    const { optimization, lane } = build(em(defaultMember('Sucrose', game)));
    const [sucrose, huTao] = optimization.result.actions;
    const shared = Math.round(sucrose.stats.em * 0.2);
    expect(shared).toBeGreaterThan(100);
    expect(lane('Sucrose A4').value).toBe(`+${shared} EM`);
    expect(huTao.stats.em).toBeGreaterThanOrEqual(shared + 50);
  });
  it('sem artefatos, a faixa diz +0 em vez de um valor que ninguém recebe', () => {
    const { lane } = build(nakedMember('Sucrose', game));
    expect(lane('Sucrose A4').value).toMatch(/^\+0 /);
  });
  it('a A1 não chega em Geo, que não sofre Redemoinho', () => {
    const { optimization } = build(nakedMember('Sucrose', game));
    const [, huTao, zhongli] = optimization.result.actions;
    expect(huTao.stats.em - zhongli.stats.em).toBeCloseTo(50, 6);
  });
});
