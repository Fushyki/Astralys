/** Regras puras da tela Simular (`/simular`). */
import type { ActionRef, MemberRef, RotationProject } from '../../engine';
import type { CharacterEffect, WeaponEffect } from '../../effects/schema';
import { weaponStatsAt } from '../../effects/schema';
import { addAction } from '../rotation/projectOps';
import { cloneProject } from '../rotation/persistence';
import { updateMember } from '../rotation/teamOps';

/** Só os times que têm o personagem. */
export const teamsWith = <T extends { members: string[] }>(teams: readonly T[], character: string): T[] =>
  teams.filter((t) => t.members.includes(character));

export const MAX_WEAPONS = 5;

/** Regra do Davi: arma 4★ sempre R5, 5★ sempre R1 (o refino do inventário não conta). */
export const refineFor = (rarity: number): number => (rarity >= 5 ? 1 : 5);

/** Marca ou desmarca uma arma; com o limite cheio, só desmarca. */
export const toggleWeapon = (marked: readonly string[], name: string): string[] =>
  marked.includes(name) ? marked.filter((x) => x !== name) : marked.length >= MAX_WEAPONS ? [...marked] : [...marked, name];

/** Resumo curto e estável de um valor (djb2), para as chaves do cache. */
export function hashOf(value: unknown): string {
  const text = JSON.stringify(value);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i);
  return `${(h >>> 0).toString(36)}.${text.length}`;
}

/** O time sem o que a simulação troca no membro simulado (arma, refino, constelação e peças). */
export const contextSig = (project: RotationProject, member: number): string =>
  hashOf({
    ...project,
    id: '', name: '', meta: undefined,
    members: project.members.map((m, i) => (i === member ? { ...m, weapon: '', refinement: undefined, constellation: undefined, pieces: undefined } : m)),
  });

export interface CacheParts {
  team: string;
  character: string;
  weapon: string;
  refinement: number;
  constellation: number;
  inventory: string;
  context: string;
}
export const cacheKey = (p: CacheParts): string => JSON.stringify([p.team, p.character, p.weapon, p.refinement, p.constellation, p.inventory, p.context]);

export const rankByDps = <T extends { dps: number }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => b.dps - a.dps);

export type Ownership = 'equipada' | 'você tem' | 'não tem';
export const ownershipOf = (weapon: string, equipped: string, inventory: ReadonlySet<string>): Ownership =>
  weapon === equipped ? 'equipada' : inventory.has(weapon) ? 'você tem' : 'não tem';

/** A melhor linha (já ordenada) cuja arma está no inventário. */
export const bestOwned = <T extends { weapon: string }>(ranked: readonly T[], inventory: ReadonlySet<string>): T | undefined =>
  ranked.find((r) => inventory.has(r.weapon));

export interface ConstellationRow {
  constellation: number;
  /** Arma do resultado mostrado (ausente = nada calculado ainda). */
  weapon?: string;
  /** Resultado de uma arma anterior, enquanto o da nova não chega. */
  stale: boolean;
}

/** Cada constelação mostra o resultado com a arma de "Calcular com"; sem ele, o último que mostrou, apagado. */
export const constellationRows = (
  marked: readonly number[],
  weapon: string | undefined,
  has: (weapon: string, constellation: number) => boolean,
  shown: Readonly<Record<number, string>>,
): ConstellationRow[] =>
  [...marked].sort((a, b) => a - b).map((constellation) =>
    weapon && has(weapon, constellation) ? { constellation, weapon, stale: false } : { constellation, weapon: shown[constellation], stale: !!shown[constellation] },
  );

export const SIM_TAG = 'simulacao';

/** N de "Comparação N": o maior já usado, mais um. */
export const nextComparisonNumber = (names: readonly string[]): number =>
  1 + Math.max(0, ...names.map((n) => Number(/^Comparação (\d+)/.exec(n)?.[1] ?? 0)));

/**
 * Cópia do time com a arma, o refino e as peças da build no membro simulado. Numa cópia da Comunidade os outros membros
 * ficam marcados para o site não trocar o equipamento do autor pelo do seu inventário ao abrir (`withInventoryPieces`).
 */
export function savedCopy(
  project: RotationProject,
  member: number,
  build: { weapon: string; refinement: number; pieces: NonNullable<MemberRef['pieces']> },
  names: readonly string[],
  community: boolean,
): RotationProject {
  const name = `Comparação ${nextComparisonNumber(names)} · ${project.members[member].character} · ${build.weapon}`;
  const base = community
    ? { ...project, members: project.members.map((m, i) => (i === member ? m : { ...m, piecesChoice: 'generic' as const })) }
    : project;
  const copy = cloneProject(
    updateMember(base, member, { weapon: build.weapon, refinement: build.refinement, pieces: build.pieces.map((p) => ({ ...p })), noArtifacts: undefined, piecesChoice: undefined }),
    name,
  );
  return { ...copy, meta: { ...copy.meta, tags: [...new Set([...copy.meta.tags, SIM_TAG])], favorite: false, shared: false } };
}

export interface ExtraHits {
  /** Execuções escolhidas por golpe extra (`char:<id>`) só para esta simulação; ausente = como está na rotação. */
  counts: Readonly<Record<string, number>>;
  /** Golpe junto do qual entra um dano extra que a rotação não tinha (id da ação). */
  anchor?: string;
}

/** Quantas vezes o golpe extra aparece na rotação do membro. */
export const usesOf = (project: RotationProject, member: number, key: string): number =>
  project.actions.reduce((s, a) => (a.member === member && a.move.talent === 'proc' && a.move.label === key ? s + a.executions : s), 0);

/** Onde um dano extra novo entra: o golpe escolhido ou, sem escolha, o do meio da rotação do membro. */
export function anchorOf(project: RotationProject, member: number, id?: string): ActionRef | undefined {
  const mine = project.actions.filter((a) => a.member === member && a.move.talent !== 'proc' && a.move.talent !== 'reaction').sort((a, b) => a.time - b.time);
  return mine.find((a) => a.id === id) ?? mine[Math.floor(mine.length / 2)];
}

/**
 * A rotação desta simulação (o time salvo não muda). Aplica as execuções escolhidas e TIRA os golpes extras que o membro
 * não tem com esta constelação e arma: no motor eles valem escala 0, mas ainda pegam dano fixo de aliado e reação aditiva.
 */
export function simRotation(project: RotationProject, member: number, effect: CharacterEffect | undefined, weapon: WeaponEffect | undefined, extra: ExtraHits): RotationProject {
  const ref = project.members[member];
  const has = new Set([
    ...(effect?.procs ?? []).filter((p) => p.minConstellation <= (ref.constellation ?? 0)).map((p) => `char:${p.id}`),
    ...(weapon ? weaponStatsAt(weapon, ref.refinement).procs.map((p) => `arma:${p.id}`) : []),
  ]);
  const gone = (a: ActionRef) => a.member === member && a.move.talent === 'proc' && !a.move.label.startsWith('set:') && !has.has(a.move.label);
  let next = { ...project, actions: project.actions.filter((a) => !gone(a)) };
  for (const [key, count] of Object.entries(extra.counts)) {
    if (!has.has(key) || count === usesOf(project, member, key)) continue;
    const of = (a: ActionRef) => a.member === member && a.move.talent === 'proc' && a.move.label === key;
    const old = next.actions.find(of);
    next = { ...next, actions: next.actions.filter((a) => !of(a)) };
    if (!count) continue;
    if (old) next = { ...next, actions: [...next.actions, { ...old, executions: count }] };
    else {
      const at = anchorOf(project, member, extra.anchor);
      const added = addAction(next, { member, move: { character: ref.character, talent: 'proc', label: key, variant: 0 }, time: at?.time ?? 0, executions: count, activeTags: at?.activeTags });
      // Os mesmos buffs do golpe âncora, venham eles das janelas ou marcados nele.
      next = { ...added, meta: project.meta, actions: added.actions.map((a, i) => (i === added.actions.length - 1 ? { ...a, tagSource: at?.tagSource ?? a.tagSource } : a)) };
    }
  }
  return next;
}
