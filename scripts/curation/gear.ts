/**
 * Linguagem de curadoria de armas e sets: cada número vem de um parâmetro do Lunaris (`p`), de um literal tirado da
 * descrição (`lit`) ou de uma expressão regular sobre o texto de CADA refinamento (`re`, grupo 1; "16%" vira 0,16).
 */
import type { Element, HitType } from '../../src/data/schema';
import type { BuffTeamRules, ConvertTarget, ReactionBonusKey, SpecialMove } from '../../src/effects/schema';
import type { Val } from './sets';

export type { Val };
export type Sum = Val | Val[];

export type StatKey = 'atkPct' | 'dmgPct' | 'critRate' | 'critDmg' | 'em' | 'er' | 'hpPct' | 'defPct';
export type ByType = Partial<Record<HitType, Sum>>;

export type StatsCur = Partial<Record<StatKey, Sum>> & {
  byType?: ByType;
  critRateByType?: ByType;
  critDmgByType?: ByType;
  /** Multiplicador sobre o dano base do tipo de golpe (0,7 = ×1,7). */
  baseMultByType?: ByType;
  /** Bônus de DMG Físico. */
  physDmgPct?: Sum;
  physCritDmg?: Sum;
  /** Bônus de dano de reação (ex.: { bloom: { p: 0 } }). */
  reactionBonus?: Partial<Record<ReactionKey, Sum>>;
};

export type ReactionKey = ReactionBonusKey;

/**
 * Golpe extra de proc: escala em fração do stat final do dono (`atk: { p: 0 }` = parâmetro 0 do Lunaris). O elemento
 * vem do Genshin Optimizer (`customDmgNode` da arma: 'Physical' quando ele marca `ele: physical`; sem `element`, o do
 * personagem). Sem `hitType`, não conta como Normal/Carregado/etc.
 */
export interface ProcCur {
  id: string;
  label: string;
  scale: { atk?: Sum; hp?: Sum; def?: Sum; em?: Sum };
  element?: Element | 'Physical';
  hitType?: HitType;
  /** Dano Lunar/Estelar (Genshin Optimizer `lunarDmgNode`/`stellarDmgNode`). */
  special?: SpecialMove;
  note?: string;
}

/** Buff com conversão, regra de time ou dono diferente de "só o próprio personagem". */
export interface BuffCur {
  id: string;
  label: string;
  scope?: 'self' | 'others' | 'team';
  /** Vira faixa no plano de combate (só vale nas janelas ligadas). Padrão: sempre ativo. */
  timed?: boolean;
  forElements?: Element[];
  /** Recebem os do elemento do dono (e, com `ownOrActive`, os do elemento do 1º do time). */
  forOwnerElement?: 'own' | 'ownOrActive';
  /** Id de outro buff do mesmo efeito que este substitui quando vale. */
  replaces?: string;
  /** Vai só para quem o usuário escolher (ver `CharacterBuff.pickReceiver`). */
  pickReceiver?: true;
  forFactions?: ('moonsign' | 'hexerei')[];
  stats?: StatsCur;
  /** Stacks/pontos que o usuário escolhe: os números valem para `max`; `levels` = o valor em cada quantidade (1..max) quando sobe aos saltos. */
  stacks?: { max: number; unit?: string; levels?: Val[]; /** Usa a quantidade escolhida em outro buff do mesmo efeito (id dele), sem pedir de novo. */ of?: string; /** Quantidade enquanto o usuário não escolhe (padrão: `max`). */ default?: number; step?: number; /** O teto da conversão cresce junto. */ scalesCap?: true; /** Os stacks são os segundos que faltam de um buff com `decay`: valem só sem rotação (Talentos). */ decayRest?: true } | false;
  convert?: { from: 'atk' | 'baseAtk' | 'hp' | 'def' | 'em' | 'er' | 'partyEnergy'; perPoint: Sum; threshold?: Sum; cap?: Sum; to: ConvertTarget[] };
  team?: BuffTeamRules;
}

export interface FlatCur {
  name: string;
  sourceStat: 'ATK' | 'HP' | 'DEF' | 'EM' | 'BaseATK';
  targets?: 'self' | 'team' | 'others';
  elements?: Element[];
  perPoint: Sum;
  cap?: Sum;
  hitTypes: HitType[];
  /** Só estes golpes (rótulo do Lunaris), dentro dos tipos de `hitTypes`. */
  labels?: string[];
  stacks?: number;
}

export interface GearCur extends StatsCur {
  /** ATK% = coef × (Recarga − 100%), até `cap` (Engulfing Lightning). */
  atkPctPerEr?: { coef: Val; cap: Val };
  /** Buff que a arma dá à equipe inteira (vale nas janelas de buff). */
  team?: { atkPct?: Sum; dmgPct?: Sum; em?: Sum };
  buffs?: BuffCur[];
  flat?: FlatCur[];
  /** Golpes extras (ver `ProcCur`). */
  procs?: ProcCur[];
  /** Passiva que só mexe em energia, cura, estamina ou recarga de habilidade: nada a calcular em dano. */
  noDamage?: true;
  /** Parte que mexe em dano (golpe extra, reação nova) ainda fora do cálculo. */
  partial?: true;
  /** Trecho que TEM de aparecer na descrição do R1 (protege contra o Lunaris mudar). Omitido em armas sem passiva. */
  expect?: string;
  note: string;
}

export const ALWAYS = 'Assume os stacks máximos e a condição sempre ativos.';

/** Personagens por nação, só para as armas que contam "membros de Liyue / de Natlan". */
export const LIYUE = ['Xiao', 'Ganyu', 'Keqing', 'Hu Tao', 'Zhongli', 'Xiangling', 'Xingqiu', 'Beidou', 'Ningguang', 'Qiqi', 'Chongyun', 'Xinyan', 'Yanfei', 'Yun Jin', 'Shenhe', 'Yelan', 'Gaming', 'Xianyun', 'Baizhu', 'Lan Yan', 'Yaoyao'];
export const NATLAN = ['Mavuika', 'Citlali', 'Kachina', 'Kinich', 'Mualani', 'Xilonen', 'Chasca', 'Ororon', 'Varesa', 'Iansan', 'Ifa'];
