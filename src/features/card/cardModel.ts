/**
 * Modelo do card infográfico: reduz um projeto + sua análise aos números e textos que o card mostra
 * (participação de cada personagem no dano, builds, DPS/DPR e a sequência de golpes). Função pura.
 */
import type { ArtifactSet, Character, Weapon } from '../../data/schema';
import { effectiveDuration, type AnalysisBundle, type MemberRef, type ResolvedProject, type RotationProject } from '../../engine';
import { norm } from '../good/goodImport';
import { ELEMENT_COLORS, memberColors } from '../../design/elements';
import { mainReaction } from '../team/teamModel';

/** Um set de artefatos que o personagem usa: o nome, o id (para a imagem) e quantas peças valem (2 ou 4). */
export interface CardSet {
  name: string;
  id: number;
  count: 2 | 4;
}

export interface CardMember {
  name: string;
  element: Character['element'] | null;
  /** Nome do arquivo da imagem no Lunaris (sem extensão), se houver. */
  icon?: string;
  /** Participação no dano médio da rotação, em fração (0 a 1). */
  share: number;
  avg: number;
  weapon: string;
  /** Nome do arquivo da imagem da arma no Lunaris, se houver (sem arma não tem). */
  weaponIcon?: string;
  /** Refinamento da arma, de 1 a 5. */
  refinement: number;
  /** Estrelas do personagem e da arma (molduras da Faixa). */
  rarity?: number;
  weaponRarity?: number;
  sets: string[];
  /** Sets em uso com a contagem de peças (4 peças, ou 2 + 2); vem das peças reais do inventário quando o personagem as usa. */
  gear: CardSet[];
  /** "ATK / DMG / CD": areia, cálice e tiara. */
  mains: string;
  /** Recarga de Energia final do build, em fração (1,11 = 111%). */
  er: number;
  critRate: number;
  critDmg: number;
  /** Cor do membro no card (variação escura para o segundo do mesmo elemento). */
  color: string;
}

/** Um golpe (ou um golpe contínuo inteiro) na rotação do card. */
export interface CardHit {
  /** Posição na rotação, de 0 a 1. */
  at: number;
  /** Fim do golpe contínuo (0 a 1); ausente nos golpes únicos. */
  to?: number;
  /** Instante de cada execução de um golpe contínuo (0 a 1). */
  ticks?: number[];
  member: number;
  /** Tamanho relativo ao maior golpe (0 a 1). */
  weight: number;
  burst: boolean;
  /** Letra do golpe: N, CA, PA, E, Q... */
  letter: string;
  /** Execuções: 1 num golpe único, N num contínuo. */
  count: number;
}

/** A rotação de um personagem: os golpes dele no tempo, na ordem real em que entram. */
export interface CardLane {
  member: number;
  hits: CardHit[];
}

export interface CardModel {
  title: string;
  badge: string;
  tag: string;
  members: CardMember[];
  dps: number;
  dpr: number;
  duration: number;
  /** Sequência compacta na ordem do tempo, ex.: "Citlali E Q · Mavuika E CA×3 Q"; golpe contínuo vira uma entrada só. */
  sequence: string;
  enemyLevel: number;
  nick: string;
  accent: string;
  characterLevel: number;
  /** Reação que mais rende dano (ex.: Derreter) e a fração do dano que ela responde. */
  reaction: { name: string; fraction: number } | null;
  /** Uma faixa por personagem, na ordem do time. */
  lanes: CardLane[];
  /** Opções da Faixa salvas no projeto. */
  band?: NonNullable<RotationProject['meta']['card']>;
}

export const DEFAULT_BADGE = 'Theorycraft';
export const DEFAULT_ACCENT = '#e9c46a';
/** Cores de destaque à escolha: dourado e a cor de cada elemento do jogo (as mesmas do resto do site). */
export const ACCENTS: { name: string; color: string }[] = [
  { name: 'Dourado', color: DEFAULT_ACCENT },
  ...(['Pyro', 'Hydro', 'Electro', 'Cryo', 'Anemo', 'Geo', 'Dendro'] as const).map((name) => ({ name, color: ELEMENT_COLORS[name] })),
];

const MAIN_ABBR: Record<string, string> = {
  'ATK%': 'ATK', 'HP%': 'HP', 'DEF%': 'DEF', 'DMG%': 'DMG', Healing: 'HB', EM: 'EM', ER: 'ER', CR: 'CR', CD: 'CD',
};
const abbr = (s: string) => MAIN_ABBR[s] ?? s;

const HIT_LETTER = { normal: 'N', charged: 'CA', plunge: 'PA', skill: 'E', burst: 'Q', other: '+' } as const;

/** Letra do golpe; null nos golpes que não são golpes da rotação (reação lançada à mão). */
function letterOf(a: RotationProject['actions'][number], hitType: keyof typeof HIT_LETTER): string | null {
  if (a.move.talent === 'reaction') return null;
  if (/sprint|dash/i.test(a.move.label)) return 'Inv';
  return HIT_LETTER[hitType];
}

/**
 * Os golpes da rotação na ordem do tempo, como o jogador os fez: golpe contínuo (mesmo `chainId`) vira UMA entrada com o início, o fim
 * e o instante de cada execução, e as reações lançadas à mão não entram (não são golpes).
 */
export function rotationHits(
  project: RotationProject,
  avgOf: (id: string) => number,
  hitTypeOf: (a: RotationProject['actions'][number]) => keyof typeof HIT_LETTER,
): CardHit[] {
  const duration = Math.max(effectiveDuration(project), 0.1);
  const at = (t: number) => Math.min(1, Math.max(0, t / duration));
  const ordered = [...project.actions].sort((x, y) => x.time - y.time);
  const biggest = Math.max(1, ...ordered.map((a) => avgOf(a.id)));
  const seen = new Set<string>();
  const out: CardHit[] = [];
  for (const a of ordered) {
    const hitType = hitTypeOf(a);
    const letter = letterOf(a, hitType);
    if (!letter) continue;
    if (a.chainId) {
      if (seen.has(a.chainId)) continue;
      seen.add(a.chainId);
      const run = ordered.filter((x) => x.chainId === a.chainId && letterOf(x, hitTypeOf(x)));
      const last = run[run.length - 1];
      out.push({ at: at(a.time), to: at(last.time), ticks: run.map((x) => at(x.time)), member: a.member, weight: Math.max(...run.map((x) => avgOf(x.id))) / biggest, burst: hitType === 'burst', letter, count: run.length });
    } else {
      out.push({ at: at(a.time), member: a.member, weight: avgOf(a.id) / biggest, burst: hitType === 'burst', letter, count: 1 });
    }
  }
  return out;
}

/** "Citlali E Q · Mavuika E×4 Q": golpes seguidos do mesmo personagem num grupo; a mesma letra em seguida vira ×N (contínuo conta as execuções). */
export function sequenceOf(hits: readonly CardHit[], names: readonly string[]): string {
  const groups: { member: number; parts: { letter: string; n: number }[] }[] = [];
  for (const h of hits) {
    let g = groups[groups.length - 1];
    if (!g || g.member !== h.member) groups.push((g = { member: h.member, parts: [] }));
    const p = g.parts[g.parts.length - 1];
    if (p && p.letter === h.letter) p.n += h.count;
    else g.parts.push({ letter: h.letter, n: h.count });
  }
  return groups.map((g) => `${names[g.member] ?? '?'} ${g.parts.map((p) => (p.n > 1 ? `${p.letter}×${p.n}` : p.letter)).join(' ')}`).join(' · ');
}

/**
 * Os sets que o personagem usa. Com peças reais (MemberRef.pieces) conta as peças de cada set (só 2 ou mais valem); sem elas, vem do
 * set escolhido no build: um set sozinho = 4 peças (2 se o 4 peças está desligado), dois sets = 2 + 2.
 */
export function gearOf(ref: MemberRef, artifacts: readonly ArtifactSet[]): CardSet[] {
  const find = (name: string) => artifacts.find((a) => norm(a.name) === norm(name));
  const out: CardSet[] = [];
  const push = (set: ArtifactSet | undefined, n: number) => {
    if (set && n >= 2) out.push({ name: set.name, id: set.id, count: n >= 4 ? 4 : 2 });
  };
  if (ref.pieces?.length) {
    const counts = new Map<string, number>();
    for (const p of ref.pieces) counts.set(norm(p.setKey), (counts.get(norm(p.setKey)) ?? 0) + 1);
    [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([key, n]) => push(artifacts.find((a) => norm(a.name) === key), n));
    return out;
  }
  const second = ref.secondarySet ? find(ref.secondarySet) : undefined;
  if (ref.primarySet) push(find(ref.primarySet), second || ref.fourPiece === false ? 2 : 4);
  if (second) push(second, 2);
  return out;
}

export function buildCardModel(
  project: RotationProject,
  bundle: AnalysisBundle,
  characters: readonly Character[],
  hitTypeOf: (a: RotationProject['actions'][number]) => keyof typeof HIT_LETTER,
  artifacts: readonly ArtifactSet[] = [],
  weapons: readonly Weapon[] = [],
): CardModel {
  const result = bundle.optimization.result;
  const colors = memberColors(project.members.map((m) => characters.find((x) => x.name === m.character)?.element));
  const members: CardMember[] = project.members.map((m, i) => {
    const c = characters.find((x) => x.name === m.character);
    const stats = bundle.memberStats[i];
    const totals = result.members[i];
    return {
      name: m.character,
      element: c?.element ?? null,
      icon: c?.icon,
      share: totals?.share ?? 0,
      avg: totals?.avg ?? 0,
      weapon: m.weapon,
      weaponIcon: weapons.find((w) => norm(w.name) === norm(m.weapon))?.icon,
      rarity: c?.rarity,
      weaponRarity: weapons.find((w) => norm(w.name) === norm(m.weapon))?.rarity,
      refinement: m.refinement ?? 1,
      sets: [m.primarySet, m.secondarySet].filter((s): s is string => !!s),
      gear: gearOf(m, artifacts),
      mains: m.noArtifacts && !m.pieces?.length ? '' : [abbr(m.artifacts.sands), abbr(m.artifacts.goblet), abbr(m.artifacts.circlet)].join(' / '),
      er: stats?.er ?? 1,
      critRate: stats?.critRate ?? 0,
      critDmg: stats?.critDmg ?? 0,
      color: colors[i],
    };
  });
  const card = project.meta.card ?? {};
  const avgById = new Map(result.actions.map((a) => [a.action.id, a.avg]));
  const hits = rotationHits(project, (id) => avgById.get(id) ?? 0, hitTypeOf);
  const lanes: CardLane[] = project.members.map((_, i) => ({ member: i, hits: hits.filter((h) => h.member === i) }));
  return {
    title: card.title?.trim() || project.name,
    badge: card.badge?.trim() ?? DEFAULT_BADGE,
    tag: card.tag?.trim() ?? '',
    members,
    dps: result.totals.dps,
    dpr: result.totals.avg,
    duration: effectiveDuration(project),
    sequence: sequenceOf(hits, project.members.map((m) => m.character)),
    enemyLevel: project.config.enemyLevel,
    nick: card.nick?.trim() ?? '',
    // Sem cor escolhida, vale a do personagem principal (o primeiro do time).
    accent: card.accent ?? members[0]?.color ?? DEFAULT_ACCENT,
    characterLevel: project.config.characterLevel,
    reaction: mainReaction(bundle),
    lanes,
    band: card,
  };
}

/** O destaque da Faixa: o escolhido, ou quem dá mais dano. */
export const bandLead = (model: Pick<CardModel, 'members' | 'band'>): CardMember | undefined =>
  model.members.find((m) => m.name === model.band?.lead) ?? [...model.members].sort((a, b) => b.share - a.share)[0];

/** Tipo de golpe de cada ação do projeto, buscado nas ações já resolvidas (que conhecem o golpe do jogo). */
export function hitTypeLookup(resolved: ResolvedProject): (a: RotationProject['actions'][number]) => keyof typeof HIT_LETTER {
  const byId = new Map(resolved.actions.map((a) => [a.id, a.move.hitType]));
  return (a) => byId.get(a.id) ?? 'normal';
}
