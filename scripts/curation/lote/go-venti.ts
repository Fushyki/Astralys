/**
 * Venti Hexerei (Genshin Optimizer, `lockBurstSwirl` e os Normais `hex0`…`hex5`): depois de um Redemoinho, +50% de DMG de
 * quem reagiu e o Stormeye a 135%; e as flechas Windsunder, que valem uma porcentagem do Normal pelo nível do talento.
 */
import type { BuffCuration, NoteCuration, ProcCuration } from '../characters';
import type { Lote } from './index';

const x = (note: string): NoteCuration => ({ kind: 'partial', note });

const buffs: Record<string, BuffCuration[]> = {
  Venti: [
    {
      id: 'p4hex', label: 'Venti Hexerei: Stormeye', src: 'p4', scope: 'team', timed: true, team: { hexerei: 2, ownerFaction: 'hexerei' }, stats: { dmgPct: { p: 0 } },
      moveMult: { labels: ['DoT', 'Additional Elemental DMG'], extra: { lit: 0.35 } },
      expect: "that character's DMG is increased by 50%, and Venti's Stormeye deals 135% of its original DMG",
      note: 'Hexerei: por 4 s depois de um Redemoinho com o Stormeye ativo, +50% de DMG de quem reagiu e o Stormeye causa 135% do dano (0,35 a mais, literal do texto). Ligue a janela.',
    },
  ],
};

const procs: Record<string, ProcCuration[]> = {
  Venti: [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `windsunder-${n}`, label: `Venti: Windsunder (${n}º golpe)`, src: 'p4' as const, scale: {}, element: 'Anemo' as const,
    of: { talent: 'normal' as const, label: `${n}-Hit DMG`, fraction: { lit: 1 }, levelKey: 'Windsunder Arrow DMG' },
    expect: 'Venti will become a Hexerei character',
    note: 'Hexerei: flecha Windsunder no lugar do Normal, Anemo, com a porcentagem do dano do Normal que o nível do talento diz.',
  })),
};

export const LOTE: Lote = {
  buffs,
  procs,
  notes: {
    Venti: {
      const1: x('Entram as 2 flechas extras do Tiro Mirado Carregado (golpe extra). Pendente: as do Tiro Mirado sem carga (Físico, o texto não diz o elemento) e as do Windsunder Arrow (20%).'),
      p4: x('Entram as flechas Windsunder (golpes extras), o +50% de DMG e o Stormeye a 135% (janela, 2 ou mais Hexerei).'),
    },
  },
};
