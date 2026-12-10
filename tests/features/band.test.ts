import { describe, expect, it } from 'vitest';
import { bandLead, type CardMember } from '../../src/features/card/cardModel';
import { rankingRules } from '../../src/features/card/rankingRules';
import { parseProject } from '../../src/engine';
import { sampleForApp } from '../../src/features/rotation/persistence';
import type { Character, Weapon } from '../../src/data/schema';

const members = [{ name: 'A', share: 0.2 }, { name: 'B', share: 0.7 }] as CardMember[];

describe('Faixa e Ranking', () => {
  it('o destaque é quem dá mais dano, salvo escolha (nome de fora do time é ignorado)', () => {
    expect(bandLead({ members })?.name).toBe('B');
    expect(bandLead({ members, band: { lead: 'A' } })?.name).toBe('A');
    expect(bandLead({ members, band: { lead: 'Z' } })?.name).toBe('B');
  });

  it('as opções da Faixa sobrevivem a salvar e abrir o projeto', () => {
    const card = { style: 'band', lead: 'Citlali', artBg: 'night', pos: 3, showPos: false, showWeapon: false, showSet: false, showDpr: false } as const;
    const p = sampleForApp();
    expect(parseProject(JSON.parse(JSON.stringify({ ...p, meta: { ...p.meta, card } }))).meta.card).toEqual(card);
  });

  it('as regras saem dos times: valor único ou faixa, e avisam quando há peças reais', () => {
    const p = sampleForApp();
    const characters = p.members.map((m, i) => ({ name: m.character, rarity: i < 2 ? 5 : 4 })) as Character[];
    const weapons = p.members.map((m) => ({ name: m.weapon, rarity: 4 })) as Weapon[];
    const build = (patch: object) => ({ ...p, members: p.members.map((m) => ({ ...m, constellation: 0, refinement: 5, talents: { normal: 10, skill: 10, burst: 10 }, pieces: undefined, noArtifacts: undefined, manualRolls: undefined, totalRolls: undefined, level: undefined, ...patch })) });
    const rules = rankingRules([build({})], characters, weapons);
    expect(rules).toContain('5★ C0 · 4★ C0');
    expect(rules).toContain('Arma 4★ R5');
    expect(rules).toContain('Talentos no nível 10');
    expect(rules).toContain('Subs no padrão KQM');
    const mixed = rankingRules([build({}), build({ constellation: 2, noArtifacts: true })], characters, weapons);
    expect(mixed).toContain('5★ C0–C2 · 4★ C0–C2');
    expect(mixed).toContain('Subs de cada build');
    expect(rankingRules([], characters, weapons)).toEqual([]);
  });
});
