/**
 * Efeitos que pediram uma peça nova no motor: dano fixo com limiar (Sigewinne A1/C1), bônus de Derreter em buff (Durin A1) e
 * conversão de Taxa Crítica (Rosaria A4). Fórmulas do Genshin Optimizer, texto conferido no Lunaris 7.2.0.
 */
import type { BuffCuration, NoteCuration } from '../characters';
import type { Lote } from './index';

const x = (note: string): NoteCuration => ({ kind: 'partial', note });

const convalescence = (perPoint: number, cap: number): NonNullable<BuffCuration['flat']>[number] => ({
  name: 'Convalescence por HP acima de 30.000', sourceStat: 'HP', perPoint: { lit: perPoint }, threshold: { lit: 30000 }, cap: { lit: cap },
  hitTypes: ['skill'], targets: 'others', stacks: 10, field: 'off',
});

const buffs: Record<string, BuffCuration[]> = {
  Sigewinne: [
    {
      id: 'a1flat', label: 'Sigewinne A1: Convalescence', src: 'p1', scope: 'self', timed: true, flat: [convalescence(0.08, 2800)],
      expect: 'The maximum DMG increase for Elemental Skills that can be gained in this way is 2,800',
      note: 'Depois da habilidade, 10 acúmulos: cada golpe de habilidade de um aliado fora de campo soma 80 por 1.000 de HP máximo dela acima de 30.000 (teto 2.800). 0,08 por ponto de HP é o 80/1.000 do texto.',
    },
    {
      id: 'c1flat', label: 'Sigewinne C1: Convalescence', src: 'const1', scope: 'self', timed: true, replaces: 'a1flat', flat: [convalescence(0.1, 3500)],
      expect: 'The maximum DMG increase for Elemental Skills that can be gained in this way is 3,500',
      note: 'Substitui o da passiva: 100 por 1.000 de HP máximo acima de 30.000 (teto 3.500). O acúmulo extra por quique da bolha não entra (ficam os 10).',
    },
  ],
  Durin: [
    {
      id: 'a1dd', label: 'Durin A1: Dragão da Decadência Sombria', src: 'p1', scope: 'self', timed: true, stats: { vaporizeBonus: { p: 2 }, meltBonus: { p: 3 } },
      expect: "Durin's Vaporize DMG is increased by 40% and his Melt DMG is increased by 40%",
      note: 'Na forma do Dragão da Decadência Sombria: +40% de dano de Vaporizar e de Derreter dele. Ligue a janela só nessa forma.',
    },
    {
      id: 'a1ddhex', label: 'Durin A1 Hexerei: Dragão da Decadência Sombria', src: 'p4', scope: 'self', timed: true, team: { hexerei: 2 }, stats: { vaporizeBonus: { lit: 0.3 }, meltBonus: { lit: 0.3 } },
      expect: '75%',
      note: 'Hexerei: Secret Rite aumenta o bônus em 75% (de 40% para 70%). Soma ao da passiva: ligue as duas janelas.',
    },
  ],
  Rosaria: [
    {
      id: 'a4', label: 'Rosaria A4', src: 'p2', scope: 'others', timed: true,
      convert: { from: 'critRate', perPoint: { p: 0 }, cap: { p: 2 }, to: ['critRate'] },
      expect: "increases CRIT Rate of all nearby party members (except Rosaria herself) by 15% of Rosaria's CRIT Rate for 10s",
      note: 'Depois do Supremo, os outros ganham 15% da Taxa Crítica DELA (teto 15%) por 10 s.',
    },
  ],
};

export const LOTE: Lote = {
  buffs,
  notes: {
    Sigewinne: {
      p1: x('Entram o +8% de DMG Hydro (janela) e o dano fixo da Convalescence nas habilidades dos aliados fora de campo.'),
      const1: x('Entra o dano fixo reforçado da Convalescence. Os quiques extras e o acúmulo extra por quique não entram.'),
    },
    Durin: {
      p1: x('Entram a RES Pyro -20% (janela, 35% com Hexerei) e a do elemento da reação -20% (janelas, 35% com Hexerei) e, na forma sombria, +40% de Vaporizar e Derreter (janela).'),
      p4: x('Entram o +75% do A1: na RES Pyro (35%) e no Vaporizar/Derreter (70%), com 2 Hexerei.'),
    },
    Rosaria: { p2: null },
  },
};
