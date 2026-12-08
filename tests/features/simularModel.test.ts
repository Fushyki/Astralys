import { describe, expect, it } from 'vitest';
import { bestOwned, cacheKey, constellationRows, contextSig, nextComparisonNumber, ownershipOf, rankByDps, refineFor, savedCopy, teamsWith, toggleWeapon } from '../../src/features/simular/simularModel';
import { sampleForApp } from '../../src/features/rotation/persistence';

describe('Simular', () => {
  it('lista só os times com o personagem', () => {
    const teams = [{ id: 'a', members: ['Mavuika', 'Bennett'] }, { id: 'b', members: ['Diluc'] }];
    expect(teamsWith(teams, 'Bennett').map((t) => t.id)).toEqual(['a']);
    expect(teamsWith(teams, 'Nahida')).toEqual([]);
  });

  it('refino fixo: 4★ no R5, 5★ no R1', () => {
    expect([refineFor(4), refineFor(5)]).toEqual([5, 1]);
  });

  it('no máximo 5 armas marcadas; com o limite cheio ainda dá para desmarcar', () => {
    const five = ['a', 'b', 'c', 'd', 'e'];
    expect(toggleWeapon(five, 'f')).toEqual(five);
    expect(toggleWeapon(five, 'a')).toEqual(['b', 'c', 'd', 'e']);
    expect(toggleWeapon(['a'], 'b')).toEqual(['a', 'b']);
  });

  it('a chave do cache muda com a arma, o inventário e o time, não com o que a simulação troca', () => {
    const p = sampleForApp();
    const change = (i: number, patch: object) => ({ ...p, members: p.members.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
    expect(contextSig(change(0, { weapon: 'Outra', refinement: 5, constellation: 6 }), 0)).toBe(contextSig(p, 0));
    expect(contextSig(change(1, { weapon: 'Outra' }), 0)).not.toBe(contextSig(p, 0));
    expect(contextSig({ ...p, actions: p.actions.slice(1) }, 0)).not.toBe(contextSig(p, 0));
    const parts = { team: 't', character: 'Mavuika', weapon: 'A', refinement: 1, constellation: 0, inventory: 'i', context: 'c' };
    for (const other of [{ weapon: 'B' }, { refinement: 5 }, { constellation: 1 }, { inventory: 'j' }, { context: 'd' }, { team: 'u' }])
      expect(cacheKey({ ...parts, ...other })).not.toBe(cacheKey(parts));
  });

  it('trocar "Calcular com" invalida só as constelações', () => {
    const done = new Set(['A|0', 'A|1', 'B|0']);
    const has = (w: string, c: number) => done.has(`${w}|${c}`);
    const antes = constellationRows([1, 0], 'A', has, {});
    expect(antes).toEqual([{ constellation: 0, weapon: 'A', stale: false }, { constellation: 1, weapon: 'A', stale: false }]);
    // Agora com a B: a C0 dela já existe (é a linha do ranking); a C1 fica apagada com o número da A.
    expect(constellationRows([0, 1], 'B', has, { 0: 'A', 1: 'A' })).toEqual([{ constellation: 0, weapon: 'B', stale: false }, { constellation: 1, weapon: 'A', stale: true }]);
  });

  it('"Comparação N" usa o maior número já usado, mais um', () => {
    expect(nextComparisonNumber([])).toBe(1);
    expect(nextComparisonNumber(['Comparação 2 · A · B', 'Meu time', 'Comparação 7 · C · D'])).toBe(8);
  });

  it('salvar copia o time com a build no membro e não mexe no original', () => {
    const p = sampleForApp();
    const before = JSON.stringify(p);
    const pieces = [{ setKey: 'GoldenTroupe', slotKey: 'sands' as const, rarity: 5, level: 20, mainStatKey: 'eleMas', substats: [], location: '' }];
    const copy = savedCopy(p, 0, { weapon: 'Serpent Spine', refinement: 5, pieces }, ['Comparação 1 · x · y'], false);
    expect(JSON.stringify(p)).toBe(before);
    expect(copy.id).not.toBe(p.id);
    expect(copy.name).toBe('Comparação 2 · Mavuika · Serpent Spine');
    expect(copy.members[0]).toMatchObject({ weapon: 'Serpent Spine', refinement: 5, pieces });
    expect(copy.members.slice(1)).toEqual(p.members.slice(1));
    expect(copy.meta.tags).toContain('simulacao');
    // Da Comunidade: o equipamento do autor nos outros não pode ser trocado ao abrir.
    const shared = savedCopy(p, 0, { weapon: 'Serpent Spine', refinement: 5, pieces }, [], true);
    expect(shared.members.slice(1).map((m) => [m.weapon, m.piecesChoice])).toEqual(p.members.slice(1).map((m) => [m.weapon, 'generic']));
    expect(shared.members[0].piecesChoice).toBeUndefined();
  });

  it('ordena por DPS e acha a melhor que você já tem', () => {
    const ranked = rankByDps([{ weapon: 'A', dps: 1 }, { weapon: 'B', dps: 3 }, { weapon: 'C', dps: 2 }]);
    expect(ranked.map((r) => r.weapon)).toEqual(['B', 'C', 'A']);
    expect(bestOwned(ranked, new Set(['A', 'C']))?.weapon).toBe('C');
    expect(bestOwned(ranked, new Set())).toBeUndefined();
    expect([ownershipOf('A', 'A', new Set()), ownershipOf('B', 'A', new Set(['B'])), ownershipOf('C', 'A', new Set())]).toEqual(['equipada', 'você tem', 'não tem']);
  });
});
