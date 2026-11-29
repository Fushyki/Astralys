/**
 * Curadoria dos bônus de 4 peças: de onde sai cada número (parâmetro do Lunaris ou literal da descrição) e o que foi
 * assumido. Só entram efeitos que o motor sabe aplicar; o resto fica de fora e a `note` diz o que falta.
 */
import type { Element } from '../../src/data/schema';
import type { BuffCur, FlatCur, ProcCur, ReactionKey, Sum } from './gear';

/** Um parâmetro do Lunaris (`p` = índice, `x` = multiplicador, ex.: stacks) ou um literal tirado da descrição. */
export type Val = number | { p: number; x?: number } | { lit: number } | { re: string; x?: number };

export interface FourCuration {
  atkPct?: Val;
  dmgPct?: Val;
  critRate?: Val;
  critDmg?: Val;
  em?: Val;
  hpPct?: Val;
  defPct?: Val;
  meltBonus?: Val;
  byType?: Partial<Record<'normal' | 'charged' | 'plunge' | 'skill' | 'burst', Val>>;
  team?: { atkPct?: Val; dmgPct?: Val; em?: Val };
  /** Bônus por tipo que param depois de dano de outro tipo da lista (ver `SetEffect.fourPiece.lockout`). */
  lockout?: { types: ('normal' | 'charged' | 'plunge' | 'skill' | 'burst')[]; seconds: Val };
  er?: Val;
  critRateByType?: Partial<Record<'normal' | 'charged' | 'plunge' | 'skill' | 'burst', Val>>;
  critDmgByType?: Partial<Record<'normal' | 'charged' | 'plunge' | 'skill' | 'burst', Val>>;
  /** Conversões, regras de time e faixas (mesmo formato dos buffs de arma). */
  buffs?: BuffCur[];
  flat?: FlatCur[];
  /** Bônus de dano de reação do dono. */
  reactionBonus?: Partial<Record<ReactionKey, Sum>>;
  /** Golpes extras do set. */
  procs?: ProcCur[];
  /** Só energia, cura, recarga ou resistência: nada a calcular em dano. */
  noDamage?: true;
  /** Parte que mexe em dano (reação, Lunar, Estelar, golpe extra) ainda fora do cálculo. */
  partial?: true;
  /** Trecho que TEM de aparecer na descrição do 4 peças. */
  expect?: string;
  resShred?: { value: Val; elements: Element[]; ifInTeam?: true; reacted?: true };
  /** Suposições e o que não entra no cálculo. */
  note: string;
}

export const FOUR_PIECE: Record<string, FourCuration> = {
  'Brave Heart': { dmgPct: { p: 0 }, note: 'Assume inimigo com mais de 50% de HP.' },
  'Martial Artist': {
    byType: { normal: { p: 2 }, charged: { p: 2 } },
    note: 'Assume o bônus de 8 s depois da habilidade sempre ativo.',
  },
  'Blizzard Strayer': { critRate: { p: 0 }, note: 'Assume inimigo sob Cryo. Os +20% extras contra inimigo congelado NÃO entram.' },
  Thundersoother: { dmgPct: { p: 0 }, note: 'Assume inimigo sob Electro.' },
  Lavawalker: { dmgPct: { p: 0 }, note: 'Assume inimigo sob Pyro.' },
  'Glacier and Snowfield': {
    dmgPct: { p: 3 },
    meltBonus: { p: 1 },
    reactionBonus: { superconduct: { p: 0 } },
    note: 'Assume o +30% de dano Cryo do Supremo (10 s) sempre ativo. Os +100% de Supercondutor entram na tabela de reações.',
  },
  'Retracing Bolide': { byType: { normal: { p: 0 }, charged: { p: 0 } }, note: 'Assume personagem protegido por escudo.' },
  'Heart of Depth': { byType: { normal: { p: 0 }, charged: { p: 0 } }, note: 'Assume o bônus de 15 s depois da habilidade sempre ativo.' },
  'Tenacity of the Millelith': {
    team: { atkPct: { p: 0 } },
    note: 'ATK da equipe por 3 s depois da habilidade: só vale nas janelas de buff. A força do escudo NÃO entra.',
  },
  'Pale Flame': {
    atkPct: { p: 0, x: 2 },
    buffs: [{ id: 'fisico', label: '2 stacks: dobro do DMG Físico', stats: { physDmgPct: { p: 3 } } }],
    note: 'Assume 2 stacks (9% de ATK cada) e, com eles, o bônus Físico de 2 peças dobrado (+25%).',
  },
  'Vermillion Hereafter': {
    atkPct: { p: 1 },
    buffs: [{ id: 'stacks-extra', label: 'Perdas de Vida (+10% de ATK cada)', timed: true, stats: { atkPct: { p: 2, x: 4 } }, stacks: { max: 4, unit: 'perdas de Vida', default: 0 } }],
    expect: 'maximum of 4 times',
    note: '+8% de ATK depois do Supremo e, na faixa das perdas de Vida (começa em 0), +10% por perda, até 4.',
  },
  'Deepwood Memories': {
    resShred: { value: { p: 0 }, elements: ['Dendro'] },
    note: 'Reduz a RES Dendro do inimigo em 30% (assume sempre ativo).',
  },
  'Desert Pavilion Chronicle': {
    byType: { normal: { p: 1 }, charged: { p: 1 }, plunge: { p: 1 } },
    note: 'Assume o bônus de 15 s depois do ataque carregado sempre ativo. A velocidade de ataque NÃO entra.',
  },
  "Nymph's Dream": {
    buffs: [
      { id: 'nymph-atk', label: 'Mirrored Nymph (ATK)', stats: { atkPct: { p: 3 } }, stacks: { max: 3, unit: 'stacks de Mirrored Nymph', levels: [{ p: 1 }, { p: 2 }, { p: 3 }] } },
      { id: 'nymph-dmg', label: 'Mirrored Nymph (DMG Hydro)', stats: { dmgPct: { p: 6 } }, stacks: { max: 3, of: 'nymph-atk', levels: [{ p: 4 }, { p: 5 }, { p: 6 }] } },
    ],
    note: 'ATK (7/16/25%) e dano Hydro (4/9/15%) de Mirrored Nymph: a quantidade de stacks é escolha sua (padrão: 3).',
  },
  'Marechaussee Hunter': { critRate: { p: 0, x: 3 }, note: 'Assume 3 stacks de +12% de Taxa Crítica (variação de HP).' },
  'Golden Troupe': {
    byType: { skill: { p: 0 } },
    buffs: [{ id: 'fora-de-campo', label: 'Fora de campo (+25% DMG da habilidade)', timed: true, stats: { byType: { skill: { p: 0 } } } }],
    expect: 'when not on the field, Elemental Skill DMG will be further increased by 25%',
    note: '+25% de dano da habilidade sempre (somado aos +20% do 2 peças) e mais +25% fora de campo: faixa no plano de combate, ligue na janela (o bônus some 2 s depois de entrar em campo).',
  },
  'Fragment of Harmonic Whimsy': { dmgPct: { p: 0, x: 3 }, note: 'Assume 3 stacks de +18% de dano (Bond of Life).' },
  'Unfinished Reverie': { dmgPct: { lit: 0.5 }, note: 'Assume o bônus máximo de 50% de dano (fora de combate ou com inimigo em Queimadura).' },
  "Long Night's Oath": { byType: { plunge: { p: 3, x: 5 } }, note: 'Assume 5 stacks de +15% de dano do ataque imersivo.' },
  'A Day Carved From Rising Winds': {
    atkPct: { p: 1 },
    buffs: [{ id: 'homework', label: 'Resolve of Pastoral Winds (Hexerei)', timed: true, team: { ownerFaction: 'hexerei' }, stats: { critRate: { p: 2 } } }],
    expect: "completed Witch's Homework",
    note: '+25% de ATK por 6 s depois de acertar. Em personagem Hexerei ("Witch\'s Homework" concluído), mais +20% de Taxa Crítica na mesma duração.',
  },
  'Nighttime Whispers in the Echoing Woods': {
    dmgPct: { p: 1 },
    buffs: [{ id: 'cristalizar', label: 'Escudo de Cristalizar ou Moondrift (+150%)', timed: true, forElements: ['Geo'], stats: { dmgPct: { p: 1, x: 1.5 } } }],
    expect: 'the above effect is increased by 150%',
    note: '+20% de dano Geo por 10 s depois da habilidade (entra como DMG% geral: use em personagens Geo). Com escudo de Cristalizar ou Moondrift por perto, mais +30% de DMG Geo: faixa própria, ligue a janela.',
  },
  "Vourukasha's Glow": {
    byType: { skill: { p: 0 }, burst: { p: 0 } },
    // Cada acúmulo vale 80% do bônus base; os 5 somam 4 vezes ele.
    buffs: [{ id: 'stacks-extra', label: 'Acúmulos por sofrer dano', timed: true, stats: { byType: { skill: { p: 0, x: 4 }, burst: { p: 0, x: 4 } } }, stacks: { max: 5, unit: 'acúmulos', default: 0 } }],
    expect: 'increased by 80% for 5s',
    note: '+10% de dano da Habilidade e do Supremo sempre e, na faixa de acúmulos (começa em 0; ligue a janela quando sofrer dano), +8% por acúmulo, até 5.',
  },
};
