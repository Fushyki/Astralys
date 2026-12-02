/**
 * Montagem da equipa: bloco estático de cada membro, buffs de time (arma/set, personagem, extras),
 * ressonância e redução de RES do inimigo.
 */
import type { Element } from '../data/schema';
import { weaponStatsAt, type AutoWindow } from '../effects/schema';
import type { ResistanceMap } from './damage';
import type { ElementOrPhysical } from './constants/reactions';
import type { Rolls } from './artifacts';
import { restOf } from './stacks';
import { autoSource } from './timing';
import { elementScope, perElement,
  type SetLockout,
  activeCharacterBuffs,
  addDelta,
  characterBuffDelta,
  finalStats,
  fourPieceActive,
  foldSources,
  isEmptyDelta,
  namedStatDelta,
  type StatDelta,
  staticSources,
  activeTeamDelta,
  receivesBuff,
  minimumRolls,
  zeroBlock,
  type MemberInput,

  type StatBlock,
  type StatSource,
  type TeamBuff,
} from './stats';

export interface GlobalConfig {
  characterLevel: number;
  enemyLevel: number;
  /** RES base do inimigo (fração), igual para todos os elementos. */
  enemyBaseRes: number;
  enemyDefRed: number;
  enemyDefIgnore?: number;
  /** Rolls mínimos em cada um dos 10 substats. */
  minRollsPerSubstat: number;
  rotationDuration: number;
  /** 'kit' = elemento de cada golpe pelas regras do jogo; ausente = sempre o do personagem (modo antigo e planilha). */
  elementMode?: 'kit' | 'character';
}

/** Buff extra definido pelo usuário (aba "Buffs extras" da planilha). */
export interface ExtraBuff {
  /** Nome do personagem ou 'all'. */
  target: string;
  stat: string;
  value: number;
  /** Buff de time = só vale quando a etiqueta `label:<label>` está ativa; senão vale sempre. */
  team: boolean;
  label?: string;
  description?: string;
}

export interface TeamInput {
  members: MemberInput[];
  extras: ExtraBuff[];
  config: GlobalConfig;
  /** Ids de fontes/buffs que o usuário desligou (ver `AssembleOptions.disabled`). */
  disabled?: string[];
  /** Acúmulos de Estrela Polar (0 a 12). Presente = o time tem as faixas de reação (Supercondutor e Estrela Polar); ausente no modo planilha. */
  polestarStacks?: number;
}

export interface AssembleOptions {
  /** Ids a desligar (`<buff>@<Nome>` desliga um buff de time só para esse personagem): fontes estáticas (`m0:set4p`), buffs de time (`gear-0`, `extra-1`, `flat-atk-2`), `resonance-pyro`, `res-shred-<membro>`. */
  disabled?: ReadonlySet<string>;
  /** Rolls totais de cada membro, para calcular as conversões de stat (padrão: os rolls mínimos). */
  rolls?: readonly Rolls[];
}

export interface TeamAssembly {
  statics: StatBlock[];
  /** Fontes de cada bônus estático (a soma de `sources[i]` é `statics[i]`). */
  sources: StatSource[][];
  buffs: TeamBuff[];
  /** Por membro, os bônus de set que param por golpe (só se o 4 peças está ligado). */
  lockouts?: (SetLockout | undefined)[];
  /** ATK% de ressonância (Pyro: +25% com 2+ Pyro), aplicado a todos. */
  resonanceAtkPct: number;
  /** ATK de referência de cada membro (rolls mínimos, buffs de %, sem ATK fixo de time). */
  referenceAtk: number[];
  enemyRes: ResistanceMap;
  /** Redução de DEF do inimigo: a do cenário mais a dos buffs (no máximo 90%). */
  enemyDefRed: number;
  /** Há conversões de stat: o valor delas depende dos rolls, então vale montar de novo com os rolls otimizados. */
  hasDerived: boolean;
  warnings: string[];
}

const ELEMENTS: ElementOrPhysical[] = ['Pyro', 'Hydro', 'Anemo', 'Electro', 'Dendro', 'Cryo', 'Geo', 'Physical'];
/** Duração e janela automática de um efeito, no formato do buff de time. */
const windowOf = (b: { duration?: number; auto?: AutoWindow; legacy?: string }, member: number, m: MemberInput): Pick<TeamBuff, 'duration' | 'auto' | 'sheet'> => {
  const source = b.auto && b.duration ? autoSource(b.auto, b.duration, member, m.silent) : undefined;
  return {
    ...(b.legacy ? { sheet: true as const } : {}),
    ...(b.duration ? { duration: b.duration } : {}),
    ...(source ? { auto: [source] } : {}),
  };
};

/** A redução de RES do set vale neste elemento? (Viridescent: o que o dono espalhou; sem escolha, os elementos do time.) */
const shredReaches = (sr: { reacted?: boolean; ifInTeam?: boolean }, el: ElementOrPhysical, m: MemberInput, members: MemberInput[]): boolean =>
  sr.reacted && m.reacted ? m.reacted.includes(el as Element) : !sr.ifInTeam || members.some((x) => x.character.element === el);

export const labelTag = (label?: string) => `label:${label?.trim() ? label.trim() : '_geral'}`;

/** Buff sem janela que só vale em certos golpes: a etiqueta dele entra sozinha nas ações desses golpes. */
export const isLabelGated = (b: { timed?: boolean; onlyLabels?: readonly string[] }) => !b.timed && !!b.onlyLabels;
export const gearTag = (memberIndex: number) => `gear:${memberIndex}`;
export const characterTag = (memberIndex: number) => `char:${memberIndex}`;

/** Como no jogo e no Genshin Optimizer, só há ressonância com o time completo. */
export const RESONANCE_TEAM_SIZE = 4;

/** Ressonâncias com efeito em stats (além da Pyro, que entra como ATK% da equipe): time de 4 com 2 ou mais do mesmo elemento. */
export interface ResonanceEffect {
  element: Element;
  label: string;
  delta: StatDelta;
  /** Redução de RES do inimigo no elemento indicado. */
  resShred?: { value: number; element: Element };
  note: string;
}

export function resonanceEffects(members: MemberInput[]): ResonanceEffect[] {
  const count = (el: Element) => members.filter((m) => m.character.element === el).length;
  const out: ResonanceEffect[] = [];
  if (members.length < RESONANCE_TEAM_SIZE) return out;
  if (count('Hydro') >= 2) out.push({ element: 'Hydro', label: 'Ressonância Hydro (+25% de HP máx.)', delta: { hpPct: 0.25 }, note: '+25% de HP máximo para a equipe.' });
  if (count('Cryo') >= 2) {
    out.push({ element: 'Cryo', label: 'Ressonância Cryo (+15% de Taxa Crítica)', delta: { critRate: 0.15 }, note: '+15% de Taxa Crítica contra inimigos sob Cryo ou congelados (assumido sempre ativo).' });
  }
  if (count('Dendro') >= 2) out.push({ element: 'Dendro', label: 'Ressonância Dendro (+50 de Maestria)', delta: { em: 50 }, note: '+50 de Maestria. Os +30 e +20 depois de reações são faixas na linha do tempo.' });
  if (count('Geo') >= 2) {
    out.push({ element: 'Geo', label: 'Ressonância Geo (-20% de RES Geo)', delta: {}, resShred: { value: 0.2, element: 'Geo' }, note: '-20% de RES Geo do inimigo (assumido sempre ativo). O +15% de DMG com escudo é uma faixa na linha do tempo.' });
  }
  return out;
}

export function pyroResonanceAtkPct(members: MemberInput[]): number {
  return members.length >= RESONANCE_TEAM_SIZE && members.filter((m) => m.character.element === 'Pyro').length >= 2 ? 0.25 : 0;
}

/** Estrela Polar por acúmulo (0 a 12): multiplicador da Condução Estelar e DMG Cryo/Electro (Genshin Optimizer, `libs/gi/sheets/src/Reaction.tsx`, MIT). */
export const POLESTAR_CONDUCT_MULT = [0, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];
export const POLESTAR_DMG = [0.2, 0.29, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.36, 0.37, 0.38, 0.39, 0.4];

/** Faixa do Campo da Estrela Polar na linha do tempo (a que tem os acúmulos para escolher). */
export const POLESTAR_TAG = 'label:Campo da Estrela Polar';

/**
 * Efeitos de reação que valem para o time, só com Cryo ou Electro (como no Genshin Optimizer). São faixas na linha do tempo
 * sem janela automática: nada muda até o usuário colocar a janela.
 */
export function reactionBuffs(members: MemberInput[], polestarStacks: number): TeamBuff[] {
  if (!members.some((m) => m.character.element === 'Cryo' || m.character.element === 'Electro')) return [];
  const n = Math.min(12, Math.max(0, Math.round(polestarStacks)));
  return [
    { id: 'reaction-superconduct', tag: labelTag('Supercondutor'), targets: 'all', delta: { resShred: { Physical: 0.4 } }, description: 'Supercondutor: -40% de RES Física do inimigo', duration: 12, manual: true },
    {
      id: 'reaction-polestar', tag: POLESTAR_TAG, targets: 'all',
      delta: { dmgByElement: { Cryo: POLESTAR_DMG[n], Electro: POLESTAR_DMG[n] }, reactionBonus: { stellarconductMult: POLESTAR_CONDUCT_MULT[n] } },
      description: `Campo da Estrela Polar (${n} acúmulo${n === 1 ? '' : 's'}): DMG Cryo e Electro e multiplicador da Condução Estelar`, duration: 4, manual: true,
    },
  ];
}

/** Partes das ressonâncias que dependem de condição (Genshin Optimizer, `Resonance.tsx`): faixas ligadas à mão, como as de reação. */
export function resonanceBuffs(members: MemberInput[]): (TeamBuff & { resonance: Element })[] {
  const active = new Set(resonanceEffects(members).map((r) => r.element));
  const extra = (resonance: Element, id: string, label: string, delta: StatDelta, description: string) => ({ resonance, id, tag: labelTag(label), targets: 'all' as const, delta, description, manual: true as const });
  return [
    ...(active.has('Geo') ? [extra('Geo', 'resonance-geo-shield', 'Ressonância Geo: com escudo', { dmgBonus: 0.15 }, 'Ressonância Geo: +15% de DMG de quem está protegido por escudo')] : []),
    ...(active.has('Dendro') ? [
      extra('Dendro', 'resonance-dendro-30', 'Ressonância Dendro: +30', { em: 30 }, 'Ressonância Dendro: +30 de Maestria depois de Queimadura, Intensificar ou Florescer'),
      extra('Dendro', 'resonance-dendro-20', 'Ressonância Dendro: +20', { em: 20 }, 'Ressonância Dendro: +20 de Maestria depois de Propagar, Espalhar, Hiperflorescer ou Brotar'),
    ] : []),
  ];
}

/** Quem recebe um buff `pickReceiver`: os escolhidos que estão no time; sem escolha (ou se saíram todos), o 1º que não é o dono. */
export function pickedReceivers(names: readonly string[], owner: number, picked: readonly string[] | undefined): string[] {
  const others = names.filter((_, j) => j !== owner);
  const present = others.filter((n) => picked?.includes(n));
  return picked && (present.length > 0 || picked.length === 0) ? present : others.slice(0, 1);
}

/** Buff de bônus elemental: só vale em golpe do elemento de quem recebe. */
const isElemental = (b: { forElements?: Element[]; forReacted?: boolean; forOwnerElement?: string }) => !!b.forElements || !!b.forReacted || !!b.forOwnerElement;

/**
 * O buff chega a `target` pelo elemento? `forElements` fixo; `forReacted` = elemento do dono (`owner`) mais os que ele
 * reagiu; `forOwnerElement` = o do dono e, com `ownOrActive`, o do 1º personagem do time (o que fica em campo).
 */
function receivesByElement(b: { forElements?: Element[]; forReacted?: boolean; forOwnerElement?: 'own' | 'ownOrActive' }, owner: MemberInput, target: MemberInput, active: MemberInput): boolean {
  const el = target.character.element;
  if (b.forOwnerElement) return el === owner.character.element || (b.forOwnerElement === 'ownOrActive' && el === active.character.element);
  if (b.forReacted) return el === owner.character.element || !!owner.reacted?.includes(el);
  return !b.forElements || b.forElements.includes(el);
}

export function assembleTeam(input: TeamInput, options: AssembleOptions = {}): TeamAssembly {
  const { members, extras, config } = input;
  const warnings: string[] = [];
  const names = members.map((m) => m.character.name);

  const offIds = new Set<string>([...(input.disabled ?? []), ...(options.disabled ?? [])]);
  const off = (id: string) => offIds.has(id);

  // 1) Estáticos + extras que não são de time, sempre com a origem de cada bônus
  const sources: StatSource[][] = members.map((m, i) => staticSources(m, i).filter((s) => !off(s.id)));
  extras.forEach((e, n) => {
    if (e.team) return;
    const delta = namedStatDelta(e.stat, e.value);
    if (!delta) {
      warnings.push(`Buff extra com stat desconhecido ignorado: "${e.stat}"`);
      return;
    }
    members.forEach((_, i) => {
      const id = `m${i}:extra-${n}`;
      if ((e.target === 'all' || e.target === names[i]) && !off(id)) {
        sources[i].push({ id, label: e.description ?? `Buff extra: ${e.stat}`, kind: 'extra', member: i, delta });
      }
    });
  });
  // 1b) Ressonâncias (estáticas para todos os membros)
  resonanceEffects(members).forEach((r) => {
    const id = `resonance-${r.element.toLowerCase()}`;
    if (off(id) || isEmptyDelta(r.delta)) return;
    members.forEach((_, i) => sources[i].push({ id: `m${i}:${id}`, label: r.label, kind: 'resonance', member: i, delta: r.delta }));
  });

  const statics = sources.map((src) => foldSources(src));

  const resonanceAtkPct = off('resonance-pyro') ? 0 : pyroResonanceAtkPct(members);
  const buffs: TeamBuff[] = [];
  /** Põe um buff de time na lista, tirando quem o desligou só para si (id `<buff>@<Nome>`); sem ninguém, o buff some. */
  const addBuff = (b: TeamBuff) => {
    const all = b.targets === 'all' ? names : b.targets;
    const kept = all.filter((n) => !off(`${b.id}@${n}`));
    if (kept.length === 0) return;
    buffs.push(kept.length === all.length ? b : { ...b, targets: kept });
  };

  // 2) Buffs de arma e de 4 peças que vão ao time (valem para todos, inclusive o dono)
  members.forEach((m, i) => {
    const w = m.weaponEffect ? weaponStatsAt(m.weaponEffect, m.refinement).team : undefined;
    const s = fourPieceActive(m) ? m.primarySet?.effect?.fourPiece?.team : undefined;
    const atkPct = (w?.atkPct ?? 0) + (s?.atkPct ?? 0);
    const dmgBonus = (w?.dmgPct ?? 0) + (s?.dmgPct ?? 0);
    const em = (w?.em ?? 0) + (s?.em ?? 0);
    // Arma e set dividem a faixa `gear:<i>`: cada um abre as próprias janelas e a duração sugerida é a menor.
    const parts = [m.weaponEffect ? weaponStatsAt(m.weaponEffect, m.refinement).team : undefined, fourPieceActive(m) ? m.primarySet?.effect?.fourPiece?.team : undefined];
    const durations = parts.flatMap((p) => (p?.duration ? [p.duration] : []));
    const auto = parts.flatMap((p) => (p?.auto && p.duration ? autoSource(p.auto, p.duration, i, m.silent) ?? [] : []));
    if ((atkPct || dmgBonus || em) && !off(`gear-${i}`)) {
      addBuff({ id: `gear-${i}`, tag: gearTag(i), targets: 'all', delta: { atkPct, dmgBonus, em }, description: `Arma/set de ${names[i]}`, ...(durations.length ? { duration: Math.min(...durations) } : {}), ...(auto.length ? { auto } : {}) });
    }
  });

  // 2b) Buffs de passivas e constelações em janela: viram faixas na linha do tempo
  members.forEach((m, i) => {
    for (const b of activeCharacterBuffs(m)) {
      // Sem `timed`, o buff do próprio membro já está no bloco estático; o de equipe vale em toda ação (`always`).
      if (!b.stats || (!b.timed && b.scope === 'self' && !isLabelGated(b))) continue;
      const scope = elementScope(b);
      const delta = characterBuffDelta(b.stats, isElemental(b), scope);
      // Buff com stacks escolhidos em 0 continua na lista: é no cartão dele que se volta a subir.
      if ((isEmptyDelta(delta) && !b.stacks) || off(`cbuff-${i}-${b.id}`)) continue;
      const chosen = b.pickReceiver ? pickedReceivers(names, i, m.receivers?.[b.id]) : undefined;
      const targets = names.filter((n, j) => {
        if (chosen && !chosen.includes(n)) return false;
        if (b.scope === 'self' && j !== i) return false;
        if (b.scope === 'others' && j === i) return false;
        if (b.forFactions && !b.forFactions.some((f) => members[j].factions?.includes(f))) return false;
        // Bônus de set com o mesmo nome não somam: o segundo portador não repete em quem já recebe.
        if (b.forOwnerElement && buffs.some((x) => x.tag === labelTag(b.label) && receivesBuff(x, n))) return false;
        return receivesByElement(scope ? { ...b, forElements: undefined } : b, m, members[j], members[0]);
      });
      if (targets.length === 0) continue;
      const decays = b.decay && !(b.decay.noDecayFrom !== undefined && (m.constellation ?? 0) >= b.decay.noDecayFrom);
      addBuff({ id: `cbuff-${i}-${b.id}`, tag: b.onCharTag ? characterTag(i) : labelTag(b.label), targets, delta, description: `${names[i]}: ${b.label}`, ...(b.timed ? {} : isLabelGated(b) ? { gated: true as const } : { always: true as const }), ...(decays ? { decay: b.decay!.duration, ...(restOf(b, m.constellation) !== undefined ? { rest: restOf(b, m.constellation) } : {}) } : {}), ...windowOf(b, i, m) });
    }
  });

  // 2c) Redução de RES/DEF com duração (`timed`): janela na linha do tempo, vale só nos golpes dentro dela (no inimigo, então para todos)
  members.forEach((m, i) => {
    for (const b of activeCharacterBuffs(m)) {
      if (!b.timed || (!b.resShred && !b.defShred)) continue;
      const resShred = b.resShred && b.resShred.value > 0 ? Object.fromEntries(b.resShred.elements.map((el) => [el, b.resShred!.value])) : undefined;
      if (!resShred && !b.defShred) continue;
      const id = `cbuff-shred-${i}-${b.id}`;
      if (off(id)) continue;
      addBuff({ id, tag: labelTag(b.label), targets: 'all', delta: { ...(resShred ? { resShred } : {}), ...(b.defShred ? { defShred: b.defShred } : {}) }, description: `${names[i]}: ${b.label}`, ...windowOf(b, i, m) });
    }
  });
  // 2d) Redução de RES do 4 peças com duração: também é janela (sem duração, vale o tempo todo, na RES do inimigo)
  members.forEach((m, i) => {
    const sr = fourPieceActive(m) ? m.primarySet?.effect?.fourPiece?.resShred : undefined;
    if (!sr?.duration || !(sr.value > 0) || off(`set-res-shred-${i}`)) return;
    const els = sr.elements.filter((el) => shredReaches(sr, el, m, members));
    if (!els.length) return;
    addBuff({ id: `set-res-shred-${i}`, tag: labelTag(`${m.primarySet!.name}: redução de RES`), targets: 'all', delta: { resShred: Object.fromEntries(els.map((el) => [el, sr.value])) }, description: `${names[i]}: ${m.primarySet!.name} (redução de RES)`, ...windowOf(sr, i, m) });
  });

  // 3) Extras de time (com etiqueta)
  extras.forEach((e, n) => {
    if (!e.team) return;
    const delta = namedStatDelta(e.stat, e.value);
    if (!delta) {
      warnings.push(`Buff de time com stat desconhecido ignorado: "${e.stat}"`);
      return;
    }
    if (off(`extra-${n}`)) return;
    addBuff({
      id: `extra-${n}`, tag: labelTag(e.label), targets: e.target === 'all' ? 'all' : [e.target], delta,
      description: e.description,
    });
  });

  // 3b) Reações de time
  if (input.polestarStacks !== undefined) {
    for (const b of reactionBuffs(members, input.polestarStacks)) if (!off(b.id)) addBuff(b);
    for (const { resonance, ...b } of resonanceBuffs(members)) if (!off(b.id) && !off(`resonance-${resonance.toLowerCase()}`)) addBuff(b);
  }

  // 4) ATK de referência (rolls mínimos, todas as etiquetas ativas, sem ATK fixo de time)
  const minRolls = minimumRolls(config.minRollsPerSubstat);
  const referenceAtk = members.map((m, i) => {
    const team = activeTeamDelta(buffs, names[i], 'all');
    return finalStats(m, statics[i], m.externalStats ? minimumRolls(0) : minRolls, team, resonanceAtkPct).atk;
  });

  // 5) ATK fixo que um personagem dá ao time
  members.forEach((m, i) => {
    const f = m.characterEffect?.teamFlatAtk;
    if (!f) return;
    const base = m.character.baseAtk + m.weapon.baseAtk;
    const fromBase = f.perBaseAtk * base;
    const fromTotal = f.perTotalAtk ? Math.min(f.perTotalAtk * referenceAtk[i], f.cap > 0 ? f.cap : Infinity) : 0;
    const value = fromBase + fromTotal;
    if (!value || off(`flat-atk-${i}`)) return;
    const self = m.characterEffect?.appliesToSelf === true;
    addBuff({
      id: `flat-atk-${i}`, tag: characterTag(i), targets: names.filter((_, j) => self || j !== i),
      delta: { atkFlat: value }, description: `ATK fixo de ${names[i]}`,
    });
  });

  // 5b) Conversões de stat (Kazuha A4, Raiden A4...): valor = coef × stat da fonte, sem contar as próprias conversões
  const derivedStats = members.map((m, i) =>
    finalStats(m, statics[i], options.rolls?.[i] ?? minRolls, activeTeamDelta(buffs, names[i], 'all'), resonanceAtkPct),
  );
  const highestEm = derivedStats.reduce((best, s, i) => (s.em > derivedStats[best].em ? i : best), 0);
  let hasDerived = false;
  members.forEach((m, i) => {
    for (const b of activeCharacterBuffs(m)) {
      const c = b.convert;
      if (!c) continue;
      hasDerived = true;
      const id = `cbuff-${i}-${b.id}`;
      if (off(id)) continue;
      const srcIndex = c.source === 'highestEm' ? highestEm : i;
      const s = derivedStats[srcIndex];
      const srcBase = members[srcIndex].character.baseAtk + members[srcIndex].weapon.baseAtk;
      const partyEnergy = members.reduce((sum, x) => sum + (x.character.burst.energyCost ?? 0), 0);
      const own = c.ownOnly && c.source !== 'highestEm' ? finalStats(members[srcIndex], statics[srcIndex], options.rolls?.[srcIndex] ?? minRolls, zeroBlock(), 0) : s;
      const stat = { atk: own.atk, baseAtk: srcBase, hp: s.hp, def: s.def, em: s.em, er: s.er, critRate: s.critRate, partyEnergy }[c.from];
      const raw = (c.perPoint ?? 0) * Math.max(0, stat - (c.threshold ?? 0));
      const caps = [c.cap, c.capBaseAtk !== undefined ? c.capBaseAtk * srcBase : undefined].filter((x): x is number => x !== undefined);
      const value = caps.length ? Math.min(raw, ...caps) : raw;
      if (value <= 0 && !b.stacks) continue;
      const scope = elementScope(b);
      const targets = names.filter((_, j) => {
        if (b.scope === 'self' && j !== i) return false;
        if (b.scope === 'others' && j === i) return false;
        if (b.forFactions && !b.forFactions.some((f) => members[j].factions?.includes(f))) return false;
        return receivesByElement(scope ? { ...b, forElements: undefined } : b, m, members[j], members[0]);
      });
      if (targets.length === 0) continue;
      const delta: StatDelta = { dmgByType: {} };
      for (const to of c.to) {
        if (scope && (to === 'dmgPct' || to === 'critRate' || to === 'critDmg')) delta[to === 'dmgPct' ? 'dmgByElement' : to === 'critRate' ? 'critRateByElement' : 'critDmgByElement'] = perElement(scope, value);
        else if (to === 'normalEle') delta.normalEle = value;
        else if (to === 'atkFlat' || to === 'hpFlat' || to === 'defFlat' || to === 'atkPct' || to === 'hpPct' || to === 'defPct' || to === 'em' || to === 'critRate' || to === 'critDmg' || to === 'er') delta[to] = value;
        else if (to === 'dmgPct') {
          delta.dmgBonus = value;
          if (isElemental(b)) delta.eleDmg = value;
        }
        else if (to === 'normal' || to === 'charged' || to === 'plunge' || to === 'skill' || to === 'burst') delta.dmgByType![to] = value;
        else delta.reactionBonus = { ...delta.reactionBonus, [to]: value };
      }
      addBuff({
        id, tag: b.onCharTag ? characterTag(i) : labelTag(b.label), targets, delta, description: `${names[i]}: ${b.label}`, derived: true,
        ...(b.timed ? {} : isLabelGated(b) ? { gated: true as const } : { always: true as const }), ...windowOf(b, i, m),
      });
    }
  });

  // 6) RES do inimigo por elemento, Físico incluído (redução de RES de personagens; vale o tempo todo)
  const enemyRes: ResistanceMap = {};
  const resonanceShred = resonanceEffects(members).filter((r) => r.resShred && !off(`resonance-${r.element.toLowerCase()}`));
  for (const el of ELEMENTS) {
    let shred = 0;
    for (const r of resonanceShred) if (r.resShred!.element === el) shred += r.resShred!.value;
    members.forEach((m, i) => {
      const r = m.characterEffect?.resShred;
      if (r && r.value > 0 && r.elements.includes(el) && !off(`res-shred-${i}`)) shred += r.value;
      for (const b of activeCharacterBuffs(m)) {
        const br = b.resShred;
        if (br && !b.timed && br.value > 0 && br.elements.includes(el) && !off(`cbuff-res-${i}-${b.id}`)) shred += br.value;
      }
      const sr = fourPieceActive(m) ? m.primarySet?.effect?.fourPiece?.resShred : undefined;
      if (sr && !sr.duration && sr.value > 0 && sr.elements.includes(el) && shredReaches(sr, el, m, members) && !off(`set-res-shred-${i}`)) shred += sr.value;
    });
    enemyRes[el] = config.enemyBaseRes - shred;
  }

  let defShred = 0;
  members.forEach((m, i) => {
    for (const b of activeCharacterBuffs(m)) if (b.defShred && !b.timed && !off(`cbuff-def-${i}-${b.id}`)) defShred += b.defShred;
  });
  const enemyDefRed = Math.min(0.9, config.enemyDefRed + defShred);

  const lockouts = members.map((m, i) => {
    const four = sources[i].some((x) => x.id === `m${i}:set4p`) ? m.primarySet?.effect?.fourPiece : undefined;
    return four?.lockout && { ...four.lockout, cut: four.dmgPctByType };
  });

  return { statics, sources, buffs, ...(lockouts.some(Boolean) ? { lockouts } : {}), resonanceAtkPct, referenceAtk, enemyRes, enemyDefRed, hasDerived, warnings };
}

