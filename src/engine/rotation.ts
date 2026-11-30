/**
 * Avaliação de uma rotação: para cada ação, resolve os stats do personagem com os buffs ativos, o dano
 * fixo (consumindo stacks na ordem da rotação), aplica o dano direto com reações e soma por personagem.
 *
 * Modelo derivado da aba "Rotação" da planilha de referência, sem o limite de 4 reações e 5 perfis.
 */
import { kitElement } from './kitElement';
import type { Element, HitType, Move, Talent } from '../data/schema';
import type { FlatDamageEffect, SpecialMove } from '../effects/schema';
import { CONTRIBUTOR_WEIGHTS, REACTION_COEF_FACTOR, SPECIAL_RESIST, TRANSFORMATIVE, type AdditiveReaction, type AmplifyingReaction, type ElementOrPhysical, type LunarReaction, type SpecialReaction, type TransformativeReaction } from './constants/reactions';
import { computeHit, type EnemyStats, type HitBreakdown, type ResistanceMap } from './damage';
import { critFactor } from './formulas';
import { computeLunarReaction, computeSpecial, computeStellarSwirlReaction, computeTransformative, type SpecialBreakdown } from './reactions';
import type { Rolls } from './artifacts';
import { activeCharacterBuffs, activeTeamDelta, finalStats, hitDmgBonus, lockoutCut, type FinalStats, type MemberInput, type StatBlock, type TeamBuff } from './stats';
import { labelTag } from './team';
import type { GlobalConfig, TeamAssembly } from './team';

export type ReactionChoice = 'none' | AmplifyingReaction | AdditiveReaction;

/** Escala somada ao golpe do Lunaris (ex.: Fighting Spirit da Mavuika = +2,04 de ATK). */
export interface ExtraScale {
  atk?: number;
  em?: number;
  hp?: number;
  def?: number;
  flat?: number;
}

/** Tipo do golpe para os bônus: os 5 do jogo ou 'other' (golpe extra de proc, sem bônus de tipo). */
export type MoveHitType = HitType | 'other';

/**
 * Reação que causa dano por si, posta na rotação como uma ação (`talent: 'reaction'`), com a Maestria e os bônus de
 * reação de quem a dispara. Fórmulas do Genshin Optimizer (`libs/gi/wr/src/reaction/{trans,lunar,stellar}.ts`).
 */
export type ReactionHit =
  | { kind: 'transformative'; reaction: TransformativeReaction; /** Redemoinho: elemento espalhado. */ element?: Element }
  | { kind: 'lunar'; reaction: Exclude<LunarReaction, 'lunarbloom'> }
  | { kind: 'stellarswirl'; vortex?: 'vortex1' | 'vortex2' };

export interface HitBonus {
  dmg: number;
  critRate: number;
  critDmg: number;
}

export interface ResolvedMove {
  id: string;
  /** Nome do personagem dono do golpe (igual a `character.name`). */
  character: string;
  /**
   * 'proc' = golpe extra de arma, set, passiva ou constelação (escala fixa, não depende do nível de talento);
   * 'reaction' = dano da própria reação (`reactionHit`).
   */
  talent: Talent | 'proc' | 'reaction';
  /** Golpe que causa dano Lunar/Estelar (base = stat do dono): ignora DMG% e dano fixo comuns, usa os bônus da reação. */
  special?: SpecialMove;
  /** Só com `talent: 'reaction'`. */
  reactionHit?: ReactionHit;
  hitType: MoveHitType;
  label: string;
  displayName: string;
  /** Acertos que o golpe contém (importa para os stacks de dano fixo). */
  hits: number;
  scale: Move['scale'];
  extra?: ExtraScale;
  /** Bônus só deste golpe, pelas escolhas do kit (Crystal Shrapnel da Navia). */
  bonus?: HitBonus;
  /** Elemento do dano. Padrão: o do personagem. */
  element?: ElementOrPhysical;
}

export interface RotationAction {
  id: string;
  /** Índice do membro na equipa. */
  member: number;
  move: ResolvedMove;
  /** Quantas vezes o golpe é executado ("Hits" da planilha). */
  executions: number;
  reaction: ReactionChoice;
  /** Etiquetas de buff de time ativas nesta ação. */
  activeTags: readonly string[];
  /** Ajuste de DMG% desta linha (ex.: decaimento do A4 da Mavuika, na planilha, à mão). */
  dmgAdjust: number;
  /** Segundos desde o último dano do mesmo membro, por tipo de golpe (para `TeamAssembly.lockouts`). */
  sinceType?: Partial<Record<HitType, number>>;
  /** Segundos desde o início da janela de cada etiqueta no instante do golpe (faz cair os buffs com `decay`). */
  tagAges?: Readonly<Record<string, number>>;
  /** Fração (0 a 1) do buff de cada etiqueta neste golpe, quando o limite de acertos acaba no meio dele. */
  tagShare?: Readonly<Record<string, number>>;
  /** Etiquetas das janelas automáticas que cobrem o golpe (`applyAutoWindows`), mesmo as desligadas nele. */
  autoTags?: readonly string[];
  /** Faixas que o usuário desligou só neste golpe. */
  tagsOff?: readonly string[];
  /** Execução seguinte de um golpe contínuo (não é um novo uso nem põe o personagem em campo). */
  repeat?: boolean;
  /**
   * Reações Lunar-Charged, Lunar-Crystallize e Stellar-Swirl: índices dos membros que aplicaram os elementos (até 4).
   * Sem lista, só o dono da ação contribui.
   */
  contributors?: readonly number[];
  /** Dano fixo que ESTE golpe não consome (ids de `flatId`); o golpe fica de fora mesmo sobrando stacks. */
  flatOff?: readonly string[];
  /** Buffs que o usuário FORÇA neste golpe (ids de `flatId`): todos os acertos recebem, sem janela, campo nem limite de stacks. */
  flatOn?: readonly string[];
  /** Vínculo (%) a partir deste golpe, para o dano fixo com `decay`; ausente = continua do golpe anterior. */
  vinculo?: number;
  time?: number;
  note?: string;
}

export interface RotationContext {
  members: MemberInput[];
  assembly: TeamAssembly;
  config: GlobalConfig;
  /** Rolls TOTAIS por substat de cada membro (inclui o mínimo). */
  rolls: Rolls[];
  flatEffects?: FlatDamageEffect[];
  /** Coeficiente de EM das amplificadoras (padrão 25/9; a planilha usa 2,78). */
  ampCoefficient?: number;
  /** Cache de stats entre avaliações da MESMA montagem do time (o otimizador de artefatos); ver `StatsShare`. */
  shared?: StatsShare;
}

/**
 * Stats por (membro, etiquetas ativas) guardados entre avaliações quando só um membro (`volatile`, o das peças testadas) muda: a parte
 * dos buffs de time vale para todos, e os stats finais dos outros membros também. Só vale com a mesma `assembly` em todas as chamadas.
 */
export interface StatsShare {
  volatile: number;
  team: Map<string, StatBlock>;
  final: Map<string, FinalStats>;
}

/** Chave e conjunto das etiquetas de uma ação, feitos uma vez (a lista não muda depois de resolvida). */
const TAGS_CACHE = new WeakMap<readonly string[], { len: number; key: string; id: number; set: ReadonlySet<string> }>();
/** Cada combinação de etiquetas ganha um número curto: a chave do cache fica pequena em vez de uma string de centenas de letras. */
const TAG_IDS = new Map<string, number>();
function tagsOf(list: readonly string[]): { key: string; id: number; set: ReadonlySet<string> } {
  let hit = TAGS_CACHE.get(list);
  if (!hit || hit.len !== list.length) {
    const key = [...list].sort().join(',');
    let id = TAG_IDS.get(key);
    if (id === undefined) TAG_IDS.set(key, (id = TAG_IDS.size));
    hit = { len: list.length, key, id, set: new Set(list) };
    TAGS_CACHE.set(list, hit);
  }
  return hit;
}

/** Etiquetas que caem com o tempo, por lista de buffs (a lista é a mesma em todas as avaliações de uma montagem). */
const DECAY_CACHE = new WeakMap<readonly TeamBuff[], Set<string>>();
/** Idades vivas das etiquetas que decaem, por (idades da ação, conjunto de etiquetas que decaem). */
const LIVE_CACHE = new WeakMap<object, { dec: Set<string>; tags: number; live: Record<string, number>; key: string }>();

export interface ActionResult {
  action: RotationAction;
  /** DMG% do set que não valeu neste golpe (`TeamAssembly.lockouts`). */
  setCut?: number;
  element: ElementOrPhysical;
  stats: FinalStats;
  /** Escala efetiva do golpe no nível de talento do personagem (já com a escala extra). */
  scale: { atk: number; em: number; hp: number; def: number; flat: number };
  flatDamage: number;
  breakdown: HitBreakdown;
  /** Família do dano: golpe direto, reação transformativa, Lunar ou Estelar. */
  kind: DamageKind;
  /** Taxa e Dano Crítico que valeram neste golpe (nas transformativas, só os da reação). */
  critRate: number;
  critDmg: number;
  noCrit: number;
  crit: number;
  avg: number;
  /** Reação de time: o valor de cada contribuinte (média) e o peso que ele teve (pesos 1, 1/2, 1/12, 1/12, do maior para o menor). */
  contributors?: { member: number; avg: number; weight: number }[];
  /** Dano fixo que este golpe poderia receber: quantos hits consumiu de cada efeito (0 = não consumiu: desligado aqui ou sem stacks). */
  flatUse?: FlatUse[];
  /** Golpe de vários acertos: fração do dano de cada acerto (soma 1), na ordem. Ausente com 1 acerto ou fora do dano direto. */
  hitShare?: number[];
}

/** Uso de um buff de dano fixo por um golpe. */
export interface FlatUse {
  id: string;
  name: string;
  source: string;
  perHit: number;
  hits: number;
  /** O usuário tirou este golpe do efeito. */
  off: boolean;
  /** Stacks totais do efeito (undefined = todos os golpes). */
  stacks?: number;
  /** Acúmulos compartilhados com outros efeitos do mesmo dono. */
  pool?: string;
  /** O usuário escolhe os golpes deste buff (a caixa vale como "recebe"). */
  forced?: boolean;
  /** O golpe fica de fora pela regra (fora da janela do buff ou do campo certo). */
  outside?: boolean;
  /** Recurso gasto por acerto (Vínculo, em %) no primeiro acerto deste golpe; só nos efeitos com `decay`. */
  level?: number;
}

/** Id estável de um buff de dano fixo (quem dá + nome). */
export const flatId = (e: { source: string; name: string }): string => `${e.source}|${e.name}`;
/** Etiqueta da faixa (janela) de um buff de dano fixo no plano de combate. */
export const flatTag = (e: { source: string; name: string }): string => `flat:${flatId(e)}`;

export type DamageKind = 'direct' | 'transformative' | 'lunar' | 'stellar';

const isLunar = (r: SpecialReaction) => r.startsWith('lunar');

/** Família do dano de um golpe resolvido. */
export function damageKind(move: ResolvedMove): DamageKind {
  if (move.reactionHit) return move.reactionHit.kind === 'transformative' ? 'transformative' : move.reactionHit.kind === 'lunar' ? 'lunar' : 'stellar';
  if (move.special) return isLunar(move.special.reaction) ? 'lunar' : 'stellar';
  return 'direct';
}

/** Breakdown de dano Lunar/Estelar no formato do golpe direto (o DMG% vira o multiplicador `specialDmg_`). */
function specialToHit(b: SpecialBreakdown, executions: number): HitBreakdown {
  const baseTotal = b.base * executions;
  return {
    base: b.base, executions, flatDamage: 0, additive: 0, baseTotal, dmgMultiplier: b.specialDmgMultiplier, crit: 1,
    def: b.def, res: b.res, amp: 1, reactionApplied: true, total: baseTotal * b.specialDmgMultiplier * b.def * b.res,
  };
}

interface ReactionActionInput {
  move: ResolvedMove;
  executions: number;
  ownElement: Element;
  stats: FinalStats;
  /** Escala do golpe no nível de talento (golpes Lunar/Estelar). */
  scale: { atk: number; em: number; hp: number; def: number; flat: number };
  characterLevel: number;
  enemy: EnemyStats;
  /** Reação escolhida na ação: no Redemoinho, o que o elemento espalhado dispara (Vaporizar, Derreter ou Propagar). */
  reaction?: ReactionChoice;
  ampCoefficient?: number;
}

/** Redemoinho que amplifica (Pyro, Hydro, Cryo) ou propaga (Electro), como no Genshin Optimizer; escolha que não serve ao elemento não faz nada. */
function swirlOptions(element: Element, reaction: ReactionChoice | undefined, stats: FinalStats) {
  if (reaction === 'melt' || reaction === 'vaporize') return { element, amplifying: { kind: reaction, bonus: reaction === 'melt' ? stats.meltBonus : stats.vaporizeBonus } };
  if (reaction === 'aggravate') return { element, additive: { kind: reaction, bonus: (stats.reactionBonus as Record<string, number>)?.aggravate ?? 0 } };
  return { element };
}

/** Dano de um golpe Lunar/Estelar ou de uma reação posta na rotação (sem crítico: ele vem em `critRate`/`critDmg`). */
function reactionAction(i: ReactionActionInput): { element: ElementOrPhysical; breakdown: HitBreakdown; critRate: number; critDmg: number } {
  const rb = (k: string) => (i.stats.reactionBonus as Record<string, number>)[k] ?? 0;
  const special = (r: SpecialReaction) => ({
    bonuses: { dmgBonus: rb(r), baseDmgBonus: rb(`${r}Base`), specialDmgBonus: rb(`${r}Special`), flatDamage: rb(`${r}Flat`), stellarMultiBonus: rb(`${r}Mult`) },
    critRate: i.stats.critRate + rb(`${r}CritRate`),
    critDmg: i.stats.critDmg + rb(`${r}CritDmg`),
    critMode: 'hit' as const,
    characterLevel: i.characterLevel,
    em: i.stats.em,
    enemy: i.enemy,
  });
  const hit = i.move.reactionHit;
  if (!hit) {
    const sp = i.move.special!;
    const resist = isLunar(sp.reaction) ? SPECIAL_RESIST[sp.reaction as LunarReaction] : sp.resist ?? i.ownElement;
    const s = i.stats;
    const statValue = s.atk * i.scale.atk + s.em * i.scale.em + s.hp * i.scale.hp + s.def * i.scale.def + i.scale.flat;
    const c = special(sp.reaction);
    const b = computeSpecial({ ...c, reaction: sp.reaction, resistElement: resist, base: { statValue }, multiplier: 1 });
    return { element: resist, breakdown: specialToHit(b, i.executions), critRate: c.critRate, critDmg: c.critDmg };
  }
  if (hit.kind === 'lunar') {
    const c = special(hit.reaction);
    const b = computeLunarReaction(hit.reaction, c);
    return { element: SPECIAL_RESIST[hit.reaction], breakdown: specialToHit(b, i.executions), critRate: c.critRate, critDmg: c.critDmg };
  }
  if (hit.kind === 'stellarswirl') {
    // Genshin Optimizer: o Redemoinho Estelar usa a RES Anemo; os vórtices, a RES Cryo.
    const resistElement: Element = hit.vortex ? 'Cryo' : 'Anemo';
    const c = special('stellarswirl');
    const b = computeStellarSwirlReaction({ ...c, resistElement }, hit.vortex);
    return { element: resistElement, breakdown: specialToHit(b, i.executions), critRate: c.critRate, critDmg: c.critDmg };
  }
  const info = TRANSFORMATIVE[hit.reaction];
  const r = hit.reaction;
  const critRate = info.canCrit ? rb(`${r}CritRate`) : 0;
  const critDmg = info.canCrit ? rb(`${r}CritDmg`) : 0;
  // `swirlHydro`/`swirlCryo`: bônus que o texto dá só ao Redemoinho daquele elemento.
  const dmgBonus = rb(r) + (r === 'swirl' ? rb(`swirl${hit.element ?? 'Pyro'}`) : 0);
  const t = computeTransformative({
    reaction: r, characterLevel: i.characterLevel, em: i.stats.em, enemy: i.enemy, critMode: 'hit',
    bonuses: { dmgBonus, flatDamage: rb(`${r}Flat`) },
    ...(r === 'swirl' ? { swirl: swirlOptions(hit.element ?? 'Pyro', i.reaction, i.stats), ampCoefficient: i.ampCoefficient } : {}),
  });
  const plain = r === 'swirl' && i.reaction && i.reaction !== 'none' ? computeTransformative({ reaction: r, characterLevel: i.characterLevel, em: i.stats.em, enemy: i.enemy, critMode: 'hit', bonuses: { dmgBonus, flatDamage: rb(`${r}Flat`) }, swirl: { element: hit.element ?? 'Pyro' } }) : t;
  const element: ElementOrPhysical = r === 'swirl' ? hit.element ?? 'Pyro' : info.resist;
  const baseTotal = t.base * i.executions;
  return {
    element,
    breakdown: { base: plain.base, executions: i.executions, flatDamage: 0, additive: t.base - plain.base, baseTotal, dmgMultiplier: 1, crit: 1, def: t.def, res: t.res, amp: t.amp, reactionApplied: true, total: baseTotal * t.def * t.res * t.amp },
    critRate,
    critDmg,
  };
}

export interface MemberTotals {
  name: string;
  noCrit: number;
  crit: number;
  avg: number;
  /** Fração do dano médio total da rotação. */
  share: number;
}

export interface RotationResult {
  actions: ActionResult[];
  members: MemberTotals[];
  totals: { noCrit: number; crit: number; avg: number; dps: number };
}

const TALENT_MAX = 15;

export function scaleAt(move: ResolvedMove, level: number | undefined) {
  const i = Math.min(Math.max(Math.trunc(level ?? 1) || 1, 1), TALENT_MAX) - 1;
  const x = move.extra ?? {};
  return {
    atk: (move.scale.atk?.[i] ?? 0) + (x.atk ?? 0),
    em: (move.scale.em?.[i] ?? 0) + (x.em ?? 0),
    hp: (move.scale.hp?.[i] ?? 0) + (x.hp ?? 0),
    def: (move.scale.def?.[i] ?? 0) + (x.def ?? 0),
    flat: (move.scale.flat?.[i] ?? 0) + (x.flat ?? 0),
  };
}

/** Elementos que aplicam cada reação Lunar (quem participa dela quando o usuário não escolhe os contribuintes). */
const REACTION_APPLIERS: Record<string, readonly string[]> = { lunarcharged: ['Electro', 'Hydro'], lunarcrystallize: ['Geo', 'Hydro'] };

/**
 * Contribuintes padrão de uma reação de time: os membros com os elementos dela (Lunar-Carregado = Hydro e Electro). Sem
 * nenhum, ou para os outros tipos, só o dono da ação. O usuário troca a lista em "Golpe selecionado".
 */
export function defaultContributors(elements: readonly string[], label: string, owner: number): number[] {
  const key = /^(lunarcharged|lunarcrystallize)/.exec(label)?.[1];
  const appliers = key ? REACTION_APPLIERS[key] : undefined;
  const who = appliers ? elements.flatMap((e, i) => (appliers.includes(e) ? [i] : [])) : [];
  return who.length ? who : [owner];
}

/** Elementos de alvo/estilo de cada efeito de dano fixo vêm como texto; compara sem diferenciar maiúsculas. */
const sameEl = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function sourceStatValue(effect: FlatDamageEffect, stats: FinalStats, source: MemberInput): number {
  switch (effect.sourceStat) {
    case 'ATK': return stats.atk;
    case 'HP': return stats.hp;
    case 'DEF': return stats.def;
    case 'EM': return stats.em;
    case 'BaseATK': return source.character.baseAtk + source.weapon.baseAtk;
  }
}

/** RES do inimigo menos a redução em janela dos buffs ativos neste golpe (sem janela, o mesmo mapa). */
function windowRes(base: ResistanceMap, shred: Record<string, number>): ResistanceMap {
  const keys = Object.keys(shred);
  if (!keys.length) return base;
  const out = { ...base } as Record<string, number>;
  for (const k of keys) out[k] = (out[k] ?? 0) - shred[k];
  return out as ResistanceMap;
}

/** Os otimizadores olham sempre o recurso escolhido nos Talentos: tira o gasto por acerto (`decay`) do dano fixo. */
export const withoutDecay = (flat: FlatDamageEffect[] | undefined): FlatDamageEffect[] | undefined => flat?.map((e) => (e.decay ? { ...e, decay: undefined } : e));

/** Dano Lunar/Estelar também recebe o crítico do elemento dele (como no Genshin Optimizer); as transformativas, não. */
function withElementCrit(run: typeof reactionAction, kind: DamageKind) {
  return (i: Parameters<typeof reactionAction>[0]) => {
    const r = run(i);
    if (kind === 'transformative') return r;
    return { ...r, critRate: r.critRate + (i.stats.critRateByElement?.[r.element] ?? 0), critDmg: r.critDmg + (i.stats.critDmgByElement?.[r.element] ?? 0) };
  };
}

export function evaluateRotation(ctx: RotationContext, actions: readonly RotationAction[]): RotationResult {
  const { members, assembly, config } = ctx;
  const names = members.map((m) => m.character.name);

  const cache = new Map<string, FinalStats>();
  let decaying = DECAY_CACHE.get(assembly.buffs);
  if (!decaying) DECAY_CACHE.set(assembly.buffs, (decaying = new Set(assembly.buffs.filter((b) => b.decay).map((b) => b.tag))));
  const dec = decaying;
  const statsFor = (member: number, tags: ReadonlySet<string> | 'all', ages?: Readonly<Record<string, number>>, tg?: { key: string; id: number }, share?: Readonly<Record<string, number>>): FinalStats => {
    // Só as idades das etiquetas que caem com o tempo entram na chave (e no cálculo).
    let live: Record<string, number> | undefined;
    let liveKey = '';
    if (tags !== 'all' && ages && dec.size > 0) {
      const cached = tg ? LIVE_CACHE.get(ages) : undefined;
      if (cached && cached.dec === dec && cached.tags === tg!.id) ({ live, key: liveKey } = cached);
      else {
        live = Object.fromEntries([...tags].filter((t) => dec.has(t) && ages[t] !== undefined).map((t) => [t, Math.round(ages[t] * 100) / 100]));
        liveKey = JSON.stringify(live);
        if (tg) LIVE_CACHE.set(ages, { dec, tags: tg.id, live, key: liveKey });
      }
    }
    const key = `${member}|${tags === 'all' ? '*' : tg ? tg.id : [...tags].sort().join(',')}|${liveKey}${share ? `|${JSON.stringify(share)}` : ''}`;
    let s = cache.get(key);
    if (!s) {
      const sh = ctx.shared;
      const stable = !!sh && member !== sh.volatile;
      s = stable ? sh!.final.get(key) : undefined;
      if (!s) {
        let team = sh?.team.get(key);
        if (!team) {
          team = activeTeamDelta(assembly.buffs, names[member], tags, undefined, live, share);
          sh?.team.set(key, team);
        }
        s = finalStats(members[member], assembly.statics[member], ctx.rolls[member], team, assembly.resonanceAtkPct);
        if (stable) sh!.final.set(key, s);
      }
      cache.set(key, s);
    }
    return s;
  };

  // Dano fixo: valor por hit de cada efeito (stat do doador com todas as etiquetas ativas) e stacks restantes.
  const flat = (ctx.flatEffects ?? []).map((e) => {
    const src = names.indexOf(e.source);
    const perHit =
      !e.active || src < 0
        ? 0
        : (() => {
            const raw = e.perPoint * Math.max(0, sourceStatValue(e, statsFor(src, 'all'), members[src]) - e.threshold);
            return e.capPerHit === undefined ? raw : Math.min(raw, e.capPerHit);
          })();
    return { effect: e, perHit, remaining: e.stacks ?? Infinity, level: e.decay ? e.decay.startPct ?? e.decay.maxPct : 0 };
  });

  /** Elemento padrão do golpe (kit do jogo, infusão ou o do personagem). */
  const elementOfAction = (action: RotationAction): ElementOrPhysical => {
    const m = members[action.member];
    return action.move.element ?? (config.elementMode === 'kit' ? kitElement(m.character, action.move, m.normalInfusion) : m.character.element);
  };
  // Dano fixo: os golpes consomem os stacks na ORDEM DO TEMPO (empate: ordem da lista), salvo os que o usuário tirou do efeito.
  const flatPass: { damage: number; use: FlatUse[]; hits: number[] }[] = actions.map(() => ({ damage: 0, use: [], hits: [] }));
  // Acúmulos compartilhados: o que resta de cada reservatório (`dono|pool`).
  const pools = new Map<string, number>();
  const poolKey = (e: FlatDamageEffect) => (e.pool ? `${e.source}|${e.pool}` : undefined);
  for (const f of flat) { const k = poolKey(f.effect); if (k && !pools.has(k)) pools.set(k, f.remaining); }
  const fullPools = new Map(pools);
  /** Instante do último Supremo de cada dono de efeito `afterBurst`. shortcut: só a primeira volta da rotação. */
  const lastBurst = new Map<string, number>();
  [...actions.keys()].sort((x, y) => (actions[x].time ?? 0) - (actions[y].time ?? 0) || x - y).forEach((idx) => {
    const action = actions[idx];
    const move = action.move;
    const direct = damageKind(move) === 'direct';
    // Golpe Lunar do kit só recebe o dano fixo da própria reação; Estelar e reações do time não consomem.
    const lunar = move.special && !move.reactionHit ? move.special.reaction : undefined;
    if (!direct && !lunar) return;
    /** Acertos que gastaram cada reservatório neste golpe (os efeitos dele gastam juntos). */
    const spent = new Map<string, number>();
    const member = members[action.member];
    const element = elementOfAction(action);
    const hitsOfAction = action.executions * Math.max(1, move.hits);
    const perHitFlat = flatPass[idx].hits;
    while (perHitFlat.length < hitsOfAction) perHitFlat.push(0);
    for (const f of flat) {
      if (f.perHit <= 0) continue;
      const e = f.effect;
      if (e.reaction ? e.reaction !== lunar : !direct) continue;
      const targetOk = e.targets === 'all' || e.targets.includes(member.character.name);
      const elementOk = !!e.reaction || e.elements.length === 0 || (element !== 'Physical' && e.elements.some((x) => sameEl(x, element)));
      const typeOk = e.hitTypes.length === 0 || (move.hitType !== 'other' && e.hitTypes.includes(move.hitType));
      const labelOk = !e.labels?.length || e.labels.includes(move.label);
      if (!(targetOk && elementOk && typeOk && labelOk)) continue;
      const id = flatId(e);
      // Forçado (manual neste golpe): vale em todos os acertos, ignorando janela, campo e stacks, e não gasta stacks dos outros.
      const forced = !!action.flatOn?.includes(id);
      // O 1º personagem do time é sempre o que fica em campo; os outros, fora de campo.
      const wrongField = !!e.field && (e.field === 'on') !== (action.member === 0);
      const cast = lastBurst.get(e.source);
      const noBurst = !!e.afterBurst && (cast === undefined || (action.time ?? 0) - cast > e.afterBurst);
      const outside = !forced && (wrongField || noBurst || (!!e.window && !action.activeTags.includes(flatTag(e))));
      const off = !forced && (outside || !!action.flatOff?.includes(id));
      const shared = poolKey(e);
      const left = shared ? pools.get(shared)! : f.remaining;
      const covered = forced ? hitsOfAction : off || left <= 0 ? 0 : Math.min(hitsOfAction, left);
      if (!forced && shared) spent.set(shared, Math.max(spent.get(shared) ?? 0, covered));
      else if (!forced) f.remaining -= covered;
      let damage = covered * f.perHit;
      for (let h = 0; h < covered; h++) perHitFlat[h] += f.perHit; // os acertos cobertos são os primeiros do golpe
      let levelAtStart: number | undefined;
      if (e.decay && !off) {
        // Cada acerto gasta `rate` do recurso atual; abaixo do piso o efeito não vale. `perHit` vale para `startPct`.
        const start = e.decay.startPct ?? e.decay.maxPct;
        if (action.vinculo !== undefined) f.level = action.vinculo;
        levelAtStart = f.level;
        damage = 0;
        for (let h = 0; h < covered; h++) {
          perHitFlat[h] -= f.perHit; // troca o valor cheio pelo do Vínculo naquele acerto
          if (f.level >= e.decay.floorPct && start > 0) {
            const v = f.perHit * (f.level / start);
            damage += v;
            perHitFlat[h] += v;
          }
          f.level *= 1 - e.decay.rate;
        }
      }
      flatPass[idx].damage += damage;
      flatPass[idx].use.push({ id, name: e.name, source: e.source, perHit: covered > 0 ? damage / covered : f.perHit, hits: covered, off, ...(e.stacks !== undefined ? { stacks: e.stacks } : {}), ...(e.pool ? { pool: e.pool } : {}), ...(levelAtStart !== undefined ? { level: levelAtStart } : {}), ...(forced ? { forced: true } : {}), ...(outside ? { outside: true } : {}) });
    }
    for (const [k, n] of spent) pools.set(k, pools.get(k)! - n);
    // O Supremo do dono renova os acúmulos DEPOIS do próprio golpe, que não os gasta.
    if (move.talent === 'burst') {
      for (const f of flat) {
        if (!f.effect.afterBurst || f.effect.source !== member.character.name) continue;
        lastBurst.set(f.effect.source, action.time ?? 0);
        const k = poolKey(f.effect);
        if (k) pools.set(k, fullPools.get(k)!);
        else f.remaining = f.effect.stacks ?? Infinity;
      }
    }
  });

  const results: ActionResult[] = actions.map((action, idx) => {
    const member = members[action.member];
    const move = action.move;
    // Buff próprio restrito a certos golpes (`onlyLabels`): nos outros a etiqueta dele não conta.
    const foreign = activeCharacterBuffs(member).flatMap((b) => (b.onlyLabels && !b.onlyLabels.includes(move.label) ? [labelTag(b.label)] : []));
    const tg = tagsOf(foreign.length ? action.activeTags.filter((t) => !foreign.includes(t)) : action.activeTags);
    const tags = tg.set;
    const stats = statsFor(action.member, tags, action.tagAges, tg, action.tagShare);
    const enemy: EnemyStats = {
      level: config.enemyLevel,
      res: windowRes(assembly.enemyRes, stats.resShred),
      defRed: Math.min(0.9, assembly.enemyDefRed + stats.defShred),
      defIgnore: Math.min(1, (config.enemyDefIgnore ?? 0) + (stats.defIgnore ?? 0)),
    };
    const kind = damageKind(move);
    // Multiplicador só de certos golpes (Membros do Salon da Furina, ×1,1 a ×1,4): vale sobre a escala × stat, como o de tipo.
    // Em buff de janela, só com a faixa ligada neste golpe (Stormeye do Venti Hexerei).
    const labelMult = 1 + activeCharacterBuffs(member).reduce((s, b) => (b.moveMult?.labels.includes(move.label) && (!b.timed || action.activeTags.includes(labelTag(b.label))) && (!b.moveMult.talents || (b.moveMult.talents as string[]).includes(move.talent)) ? s + b.moveMult.extra : s), 0);

    // Golpe Lunar/Estelar ou reação: fórmula própria, sem DMG% nem dano fixo comuns (não consome stacks).
    if (kind !== 'direct') {
      const scale = move.reactionHit ? { atk: 0, em: 0, hp: 0, def: 0, flat: 0 } : scaleAt(move, move.talent === 'proc' || move.talent === 'reaction' ? 1 : member.talents[move.talent]);
      // Bônus do kit para este golpe Lunar; com `first`, só uma execução, na primeira vez (no tempo) que o golpe sai.
      let own = stats;
      // Dano fixo da reação neste golpe: entra na base de cada execução (antes de crítico e RES).
      if (move.special && !move.reactionHit && flatPass[idx].damage > 0) {
        const key = `${move.special.reaction}Flat`;
        const bonus = own.reactionBonus as Record<string, number>;
        own = { ...own, reactionBonus: { ...bonus, [key]: (bonus[key] ?? 0) + flatPass[idx].damage / Math.max(1, action.executions) } as StatBlock['reactionBonus'] };
      }
      for (const b of activeCharacterBuffs(member)) {
        const o = b.onMove;
        if (!o || !move.special || !o.labels.includes(move.label)) continue;
        const first = () => [...actions.keys()].sort((x, y) => (actions[x].time ?? 0) - (actions[y].time ?? 0) || x - y).find((k) => actions[k].member === action.member && o.labels.includes(actions[k].move.label));
        if (o.first && first() !== idx) continue;
        const share = o.first ? 1 / Math.max(1, action.executions) : 1;
        const bonus = own.reactionBonus as Record<string, number>;
        const key = move.special.reaction;
        const next = { ...bonus, [key]: (bonus[key] ?? 0) + (o.dmg ?? 0) * share, [`${key}Flat`]: (bonus[`${key}Flat`] ?? 0) + (o.defFlat ?? 0) * own.def * share };
        own = { ...own, reactionBonus: next as StatBlock['reactionBonus'] };
      }
      // Golpe Lunar/Estelar do kit também recebe o multiplicador do golpe (Spirit Blades da Vesna); reação do time não.
      const kitScale = move.special && !move.reactionHit && labelMult !== 1 ? { atk: scale.atk * labelMult, em: scale.em * labelMult, hp: scale.hp * labelMult, def: scale.def * labelMult, flat: scale.flat * labelMult } : scale;
      const r = withElementCrit(reactionAction, kind)({ move, executions: action.executions, ownElement: member.character.element, stats: own, scale: kitScale, characterLevel: member.level ?? config.characterLevel, enemy, reaction: action.reaction, ampCoefficient: ctx.ampCoefficient });
      const hit = move.reactionHit;
      if (hit && (hit.kind === 'lunar' || hit.kind === 'stellarswirl')) {
        // Reação do time: cada contribuinte vale por si (EM e crítico próprios) e o total é a soma ponderada 1 + 1/2 + 1/12 + 1/12.
        const who = [...new Set(action.contributors?.length ? action.contributors : defaultContributors(members.map((m) => m.character.element), move.label, action.member))].filter((i) => i >= 0 && i < members.length).slice(0, CONTRIBUTOR_WEIGHTS.length);
        const each = who.map((i) => {
          const st = statsFor(i, tags, action.tagAges, tg, action.tagShare);
          const en: EnemyStats = { ...enemy, defIgnore: Math.min(1, (config.enemyDefIgnore ?? 0) + (st.defIgnore ?? 0)) };
          const x = withElementCrit(reactionAction, kind)({ move, executions: 1, ownElement: members[i].character.element, stats: st, scale, characterLevel: members[i].level ?? config.characterLevel, enemy: en });
          const n = x.breakdown.total * REACTION_COEF_FACTOR;
          return { member: i, noCrit: n, crit: n * critFactor('crit', x.critRate, x.critDmg), avg: n * critFactor('avg', x.critRate, x.critDmg) };
        });
        const weighted = (pick: (e: (typeof each)[number]) => number) => [...each].map(pick).sort((a, b) => b - a).reduce((s, v, k) => s + v * CONTRIBUTOR_WEIGHTS[k], 0) * action.executions;
        const noCrit = weighted((e) => e.noCrit);
        const byAvg = [...each].sort((a, b) => b.avg - a.avg);
        const scaleTo = r.breakdown.total > 0 ? noCrit / r.breakdown.total : 0;
        return {
          action, element: r.element, stats, scale, flatDamage: 0,
          breakdown: { ...r.breakdown, base: r.breakdown.base * scaleTo, baseTotal: r.breakdown.baseTotal * scaleTo, total: noCrit },
          kind, critRate: r.critRate, critDmg: r.critDmg,
          noCrit, crit: weighted((e) => e.crit), avg: weighted((e) => e.avg),
          contributors: byAvg.map((e, k) => ({ member: e.member, avg: e.avg * action.executions, weight: CONTRIBUTOR_WEIGHTS[k] })),
        };
      }
      const noCrit = r.breakdown.total;
      return {
        ...(flatPass[idx].use.length ? { flatUse: flatPass[idx].use } : {}),
        action, element: r.element, stats, scale, flatDamage: 0, breakdown: r.breakdown, kind, critRate: r.critRate, critDmg: r.critDmg,
        noCrit, crit: noCrit * critFactor('crit', r.critRate, r.critDmg), avg: noCrit * critFactor('avg', r.critRate, r.critDmg),
      };
    }

    // Sem elemento escolhido, vale o do kit (Físico nos ataques normais de arma, elemento nas habilidades) ou, no modo antigo, o do personagem.
    const element: ElementOrPhysical = move.element ?? (config.elementMode === 'kit' ? kitElement(member.character, move, member.normalInfusion) : member.character.element);

    // Dano fixo desta linha (consumido em ordem de tempo; ver `flatPass`)
    const flatDamage = flatPass[idx]?.damage ?? 0;

    const level = move.talent === 'proc' || move.talent === 'reaction' ? 1 : member.talents[move.talent];
    const scale = scaleAt(move, level);
    // O multiplicador sobre o dano base (Skirk A4: ×1,7 no Normal) vale para a parte que vem da escala × stat, não para o valor fixo do golpe.
    const baseMult = (1 + ((move.hitType === 'other' ? undefined : stats.baseMultByType?.[move.hitType]) ?? 0)) * labelMult;
    const base = (stats.atk * scale.atk + stats.em * scale.em + stats.hp * scale.hp + stats.def * scale.def) * baseMult + scale.flat;

    const byType = <T,>(r: Record<HitType, T> | undefined) => (move.hitType === 'other' ? undefined : r?.[move.hitType]);
    const critRate = stats.critRate + ((byType(stats.critRateByType) as number | undefined) ?? 0) + (stats.critRateByElement[element] ?? 0) + (move.bonus?.critRate ?? 0);
    const critDmg = stats.critDmg + ((byType(stats.critDmgByType) as number | undefined) ?? 0) + (element === 'Physical' ? stats.physCritDmg ?? 0 : 0) + (stats.critDmgByElement[element] ?? 0) + (move.bonus?.critDmg ?? 0);

    const reactionBonus =
      action.reaction === 'melt' ? stats.meltBonus
      : action.reaction === 'vaporize' ? stats.vaporizeBonus
      : action.reaction === 'spread' || action.reaction === 'aggravate' ? stats.reactionBonus?.[action.reaction] ?? 0
      : 0;

    const setCut = lockoutCut(assembly.lockouts?.[action.member], move.hitType, action.sinceType);
    const breakdown = computeHit({
      element,
      base,
      executions: action.executions,
      flatDamage,
      dmgBonus: hitDmgBonus(stats, element, member.character.element, move.hitType) + (move.bonus?.dmg ?? 0) + action.dmgAdjust - setCut,
      critRate,
      critDmg,
      critMode: 'hit',
      characterLevel: member.level ?? config.characterLevel,
      em: stats.em,
      enemy,
      reaction: action.reaction === 'none' ? undefined : { kind: action.reaction, bonus: reactionBonus },
      ampCoefficient: ctx.ampCoefficient,
    });

    const noCrit = breakdown.total;
    // Parte do dano de cada acerto do golpe (soma 1): a escala é igual em todos, o dano fixo só nos que o receberam.
    // "Hits por vez" repete o golpe inteiro: os acertos de mesma posição de todas as repetições somam na mesma parte.
    const perMove = Math.max(1, move.hits);
    const hitShare = perMove > 1 && breakdown.baseTotal > 0
      ? Array.from({ length: perMove }, (_, j) => {
          let f = 0;
          for (let e = 0; e < action.executions; e++) f += flatPass[idx].hits[e * perMove + j] ?? 0;
          return ((breakdown.baseTotal - flatDamage) / perMove + f) / breakdown.baseTotal;
        })
      : undefined;
    return {
      ...(setCut ? { setCut } : {}),
      action,
      element,
      stats,
      scale,
      flatDamage,
      breakdown,
      kind,
      critRate,
      critDmg,
      noCrit,
      crit: noCrit * critFactor('crit', critRate, critDmg),
      avg: noCrit * critFactor('avg', critRate, critDmg),
      flatUse: flatPass[idx].use,
      ...(hitShare ? { hitShare } : {}),
    };
  });

  const memberTotals: MemberTotals[] = members.map((m, i) => {
    const mine = results.filter((r) => r.action.member === i);
    return {
      name: m.character.name,
      noCrit: mine.reduce((s, r) => s + r.noCrit, 0),
      crit: mine.reduce((s, r) => s + r.crit, 0),
      avg: mine.reduce((s, r) => s + r.avg, 0),
      share: 0,
    };
  });
  const totals = {
    noCrit: memberTotals.reduce((s, m) => s + m.noCrit, 0),
    crit: memberTotals.reduce((s, m) => s + m.crit, 0),
    avg: memberTotals.reduce((s, m) => s + m.avg, 0),
    dps: 0,
  };
  totals.dps = config.rotationDuration > 0 ? totals.avg / config.rotationDuration : 0;
  memberTotals.forEach((m) => (m.share = totals.avg > 0 ? m.avg / totals.avg : 0));

  return { actions: results, members: memberTotals, totals };
}

