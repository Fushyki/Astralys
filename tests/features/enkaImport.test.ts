import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveProject, type EffectsData, type GameData } from '../../src/engine';
import { buildFromEnka, enkaToGood, mergeGood, type EnkaResponse } from '../../src/features/enka/enkaImport';
import { buildNewTeam } from '../../src/features/rotation/newTeam';
import { buildFromGood } from '../../src/features/good/goodImport';

const root = path.resolve(__dirname, '../..');
const json = <T>(rel: string): T => JSON.parse(readFileSync(path.join(root, rel), 'utf8'));
const game: Pick<GameData, 'characters' | 'weapons' | 'artifacts'> = {
  characters: json('src/data/generated/characters.json'),
  weapons: json('src/data/generated/weapons.json'),
  artifacts: json('src/data/generated/artifacts.json'),
};
const vitrine = json<EnkaResponse>('tests/fixtures/enka-vitrine.json');

describe('vitrine do Enka (a fonte do akasha.cv) como inventário GOOD', () => {
  const r = enkaToGood(vitrine, game);

  it('traz os personagens, as armas e as 5 peças de cada um', () => {
    expect(r.nickname).toBe('Jogador de teste');
    expect(r.characters).toEqual(['Amber', 'Bennett']);
    expect(r.good.characters).toHaveLength(2);
    expect(r.good.weapons.map((w) => w.key)).toEqual(['Skyward Harp', 'Freedom-Sworn']);
    expect(r.good.artifacts).toHaveLength(10);
    expect(r.notes).toEqual([]);
  });

  it('lê constelação, talentos pela ordem oficial e refinamento', () => {
    const amber = r.good.characters.find((c) => c.key === 'Amber')!;
    expect(amber).toMatchObject({ level: 90, constellation: 6, talent: { auto: 10, skill: 10, burst: 10 } });
    expect(r.good.characters.find((c) => c.key === 'Bennett')!.talent).toEqual({ auto: 6, skill: 8, burst: 10 });
    expect(r.good.weapons.find((w) => w.location === 'Amber')!.refinement).toBe(2);
    expect(r.good.weapons.find((w) => w.location === 'Bennett')!.refinement).toBe(1);
  });

  it('converte main stats e substats para as chaves do GOOD (percentuais em unidades de %)', () => {
    const flower = r.good.artifacts.find((a) => a.location === 'Amber' && a.slotKey === 'flower')!;
    expect(flower).toMatchObject({ setKey: 'Bloodstained Chivalry', rarity: 5, mainStatKey: 'hp', level: 20 });
    expect(flower.substats).toEqual([
      { key: 'def', value: 37 },
      { key: 'atk_', value: 11.1 },
      { key: 'critDMG_', value: 18.7 },
      { key: 'eleMas', value: 19 },
    ]);
    const circlet = r.good.artifacts.find((a) => a.location === 'Amber' && a.slotKey === 'circlet')!;
    expect(circlet.mainStatKey).toBe('critDMG_');
  });

  it('alimenta o fluxo do GOOD: o build sai com arma, sets e rolls reais', () => {
    const b = buildFromGood(r.good, 'Amber', game);
    expect(b.patch.weapon).toBe('Skyward Harp');
    expect(b.patch.refinement).toBe(2);
    expect(b.patch.primarySet).toBe('Bloodstained Chivalry');
    expect(b.patch.artifacts.circlet).toBe('CD');
    expect(b.patch.constellation).toBe(6);
    // a soma de Taxa Crítica das 5 peças vira rolls fracionários positivos
    expect(b.patch.manualRolls.CR).toBeGreaterThan(5);
  });

  it('o Viajante e personagens desconhecidos são avisados e ignorados', () => {
    const out = enkaToGood({ avatarInfoList: [{ avatarId: 10000005, equipList: [] }, { avatarId: 99999999, equipList: [] }] }, game);
    expect(out.characters).toEqual([]);
    expect(out.notes.join(' ')).toMatch(/Viajante/);
    expect(out.notes.join(' ')).toMatch(/99999999/);
  });

  it('vitrine vazia explica como ativar no jogo', () => {
    expect(enkaToGood({ avatarInfoList: [] }, game).notes[0]).toMatch(/vitrine/i);
  });

  it('o build de um personagem sai pronto: arma, constelação, nível e as 5 peças, e o membro deixa de ser "sem artefatos"', () => {
    const out = buildFromEnka(r, r.good, { character: 'Amber' }, game);
    if ('error' in out) throw new Error(out.error);
    expect(out.patch).toMatchObject({ weapon: 'Skyward Harp', refinement: 2, constellation: 6, level: 90, primarySet: 'Bloodstained Chivalry', noArtifacts: undefined, piecesChoice: undefined });
    expect(out.patch.pieces).toHaveLength(5);
    expect(out.patch.pieces!.every((p) => p.location === 'Amber')).toBe(true);
  });

  it('quem não está na vitrine recebe o motivo e a lista de quem está', () => {
    const out = buildFromEnka(r, r.good, { character: 'Citlali' }, game);
    expect('error' in out && out.error).toMatch(/Citlali não está na vitrine de Jogador de teste. Lá estão: Amber, Bennett/);
  });

  it('o motor usa as peças importadas (antes o membro ficava "sem artefatos" e elas eram ignoradas)', () => {
    const full: GameData = { ...game, moves: json('src/data/generated/moves.json') };
    const effects: EffectsData = { characters: json('src/effects/characters.json'), weapons: json('src/effects/weapons.json'), sets: json('src/effects/sets.json'), flatDamage: json('src/effects/flatDamage.json') };
    const project = buildNewTeam({ characters: ['Amber'] }, full, effects);
    expect(resolveProject(project, full, effects).team.members[0].externalStats).toEqual({});
    const out = buildFromEnka(r, r.good, { character: 'Amber' }, game);
    if ('error' in out) throw new Error(out.error);
    const imported = { ...project, members: [{ ...project.members[0], ...out.patch }] };
    const member = resolveProject(imported, full, effects).team.members[0];
    expect(member.weapon.name).toBe('Skyward Harp');
    expect(Object.keys(member.externalStats ?? {}).length).toBeGreaterThan(3);
    expect(member.primarySet?.name).toBe('Bloodstained Chivalry');
  });

  it('juntar à vitrine troca só os personagens dela e mantém o resto do inventário', () => {
    const base = {
      format: 'GOOD' as const,
      characters: [{ key: 'Amber', level: 1 }, { key: 'Mavuika', level: 90 }],
      weapons: [{ key: 'Old', location: 'Amber' }, { key: 'Keep', location: 'Mavuika' }],
      artifacts: [{ setKey: 'X', slotKey: 'flower' as const, rarity: 5, mainStatKey: 'hp', substats: [], location: 'Amber' }, { setKey: 'Y', slotKey: 'flower' as const, rarity: 5, mainStatKey: 'hp', substats: [], location: 'Mavuika' }],
    };
    const m = mergeGood(base, r.good);
    expect(m.characters.map((c) => c.key).sort()).toEqual(['Amber', 'Bennett', 'Mavuika']);
    expect(m.characters.find((c) => c.key === 'Amber')!.level).toBe(90);
    expect(m.weapons.filter((w) => w.location === 'Amber').map((w) => w.key)).toEqual(['Skyward Harp']);
    expect(m.weapons.some((w) => w.key === 'Keep')).toBe(true);
    expect(m.artifacts.filter((a) => a.location === 'Mavuika')).toHaveLength(1);
    expect(mergeGood(null, r.good)).toBe(r.good);
  });
});
