/** Regras puras da tela Simular (`/simular`). */
import type { MemberRef, RotationProject } from '../../engine';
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
