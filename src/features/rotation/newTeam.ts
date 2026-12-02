/**
 * Monta um projeto novo a partir dos personagens escolhidos. Puro e testado.
 * Todo personagem entra sem arma e sem artefatos (o usuário equipa o que é dele). A rotação começa "básica": a habilidade e o
 * supremo de cada personagem, em sequência, como ponto de partida para ajustar no plano de combate.
 */
import type { Move } from '../../data/schema';
import { resolveProject, type EffectsData, type GameData, type RotationProject } from '../../engine';
import { pointMoveOf } from '../../engine/project';
import { newProjectId, sampleProject } from './persistence';
import { addAction, newPoints } from './projectOps';
import { nakedMember } from './teamOps';

type Game = Pick<GameData, 'characters' | 'weapons' | 'moves'> & Partial<GameData>;

export interface NewTeamInput {
  name?: string;
  /** Nomes dos personagens (1 a 4, sem repetir), na ordem do time. */
  characters: string[];
  gameVersion?: string;
}

export const MAX_START_NAME = 120;
const GAP = 1.2;

/** Primeiro golpe de cada tipo no kit do personagem (o que o Lunaris lista primeiro). */
function firstMove(moves: readonly Move[], character: string, hitType: 'skill' | 'burst'): Move | undefined {
  return moves.find((m) => m.character === character && m.hitType === hitType && m.variant === 0);
}

export function defaultTeamName(characters: string[]): string {
  return characters.join(' · ').slice(0, MAX_START_NAME) || 'Novo time';
}

const namesOf = (p: RotationProject) => p.members.map((m) => m.character);

/** Habilidade e supremo do membro entram no fim da rotação. Com `effects`, os golpes com bônus por ponto entram com o teto (que depende da constelação). */
export function addBasicRotation(project: RotationProject, member: number, game: Game, effects?: EffectsData): RotationProject {
  const character = project.members[member].character;
  const old = new Set(project.actions.map((a) => a.id));
  let t = project.actions.length ? Math.max(...project.actions.map((a) => a.time)) + GAP : 0.5;
  let next = project;
  for (const hitType of ['skill', 'burst'] as const) {
    const move = firstMove(game.moves, character, hitType);
    if (!move) continue;
    next = addAction(next, { member, move: { character, talent: move.talent, label: move.label, variant: 0 }, time: t, displayName: move.labelPt });
    t += GAP;
  }
  next = { ...next, config: { ...next.config, rotationDuration: Math.max(10, Math.ceil(t + 3)) } };
  if (effects) {
    const { members } = resolveProject(next, game as GameData, effects).team;
    next = { ...next, actions: next.actions.map((a) => {
      if (old.has(a.id)) return a;
      const points = newPoints(pointMoveOf(a.move, members[a.member].characterEffect), members[a.member].points);
      return points === undefined ? a : { ...a, points };
    }) };
  }
  return next;
}

/** A rotação ainda é só a habilidade e o supremo de cada um (ou está vazia)? Então o usuário não mexeu nela. */
export const hasBasicRotation = (project: RotationProject, game: Game): boolean =>
  project.actions.every((a) => !a.chainId && a.move.variant === 0 && (a.move.talent === 'skill' || a.move.talent === 'burst') && firstMove(game.moves, a.move.character, a.move.talent)?.label === a.move.label);

/**
 * Depois de um personagem entrar (vaga vazia ou troca): o nome padrão acompanha o time e, se a rotação ainda é a básica, a
 * habilidade e o supremo dele entram nela. `game` precisa ter os golpes de todos os membros.
 */
export function afterJoin(before: RotationProject, next: RotationProject, member: number, game: Game, effects?: EffectsData): RotationProject {
  const renamed = before.name === defaultTeamName(namesOf(before)) ? { ...next, name: defaultTeamName(namesOf(next)) } : next;
  return hasBasicRotation(renamed, game) ? addBasicRotation(renamed, member, game, effects) : renamed;
}

export function buildNewTeam(input: NewTeamInput, game: Game, effects?: EffectsData): RotationProject {
  const names = [...new Set(input.characters)].slice(0, 4);
  if (names.length === 0) throw new Error('Escolha pelo menos um personagem.');
  const now = new Date().toISOString();
  // O esqueleto (nível do personagem, inimigo, RES) vem do exemplo; o que é do time do exemplo não vem.
  const template = sampleProject();
  let project: RotationProject = {
    ...template,
    id: newProjectId(),
    name: (input.name?.trim() || defaultTeamName(names)).slice(0, MAX_START_NAME),
    gameVersion: input.gameVersion ?? '',
    compat: 'none',
    members: names.map((n) => nakedMember(n, game)),
    extras: [],
    flatStacks: {},
    actions: [],
    buffWindows: [],
    autoOff: [],
    chains: {},
    disabled: [],
    enabled: [],
    elementMode: 'kit',
    profiles: {},
    meta: { tags: [], createdAt: now, updatedAt: now },
  };
  names.forEach((_, i) => { project = addBasicRotation(project, i, game, effects); });
  return project;
}
