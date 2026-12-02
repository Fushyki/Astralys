/**
 * Operações puras sobre a equipe: adicionar, remover, trocar e editar membros, e rolls manuais.
 * As etiquetas de buff carregam o índice do membro (`gear:3`, `char:2`), então remover um membro reindexa
 * ações, janelas e perfis para que nada passe a apontar para a pessoa errada.
 */
import type { Character, Weapon } from '../../data/schema';
import { MAX_TEAM_SIZE, NO_WEAPON, SUBSTATS, type GameData, type MemberRef, type RotationProject, type Substat } from '../../engine';
import { GO_TALENT_CHARACTERS } from '../talentos/goRequest';

const touch = (p: RotationProject): RotationProject => ({ ...p, meta: { ...p.meta, updatedAt: new Date().toISOString() } });

const MEMBER_TAG = /^(gear|char):(\d+)$/;

/** Reindexa uma etiqueta depois de remover o membro `removed`. Devolve null se a etiqueta era dele. */
export function remapTag(tag: string, removed: number): string | null {
  const m = MEMBER_TAG.exec(tag);
  if (!m) return tag;
  const idx = Number(m[2]);
  if (idx === removed) return null;
  return idx > removed ? `${m[1]}:${idx - 1}` : tag;
}

export function updateMember(project: RotationProject, index: number, patch: Partial<MemberRef>): RotationProject {
  if (!project.members[index]) return project;
  // Escolher set ou main stat é pedir um build: o membro sai do "sem artefatos" (senão o cálculo ignoraria a escolha).
  const chose = !!(patch.primarySet || patch.artifacts) && !('noArtifacts' in patch);
  return touch({ ...project, members: project.members.map((m, i) => (i === index ? { ...m, ...patch, ...(chose ? { noArtifacts: undefined } : {}), ...(patch.weapon && patch.weapon !== m.weapon && m.stacks ? { stacks: withoutWeaponStacks(m.stacks) } : {}) } : m)) });
}

/** Os stacks escolhidos para a arma antiga não passam para a nova. */
const withoutWeaponStacks = (stacks: Record<string, number>) => Object.fromEntries(Object.entries(stacks).filter(([id]) => !id.startsWith('arma:')));

export function addMember(project: RotationProject, ref: MemberRef): RotationProject {
  if (project.members.length >= MAX_TEAM_SIZE) return project;
  if (project.members.some((m) => m.character === ref.character)) return project;
  return touch({ ...project, members: [...project.members, ref] });
}

/** Troca o índice do membro dentro de um id (etiqueta de buff, fonte desligada...). null = era de um membro que não existe aqui. */
export function remapMemberId(id: string, map: ReadonlyMap<number, number>): string | null {
  const swap = (n: string) => map.get(Number(n));
  let m = /^(gear|char):(\d+)$/.exec(id);
  if (m) { const t = swap(m[2]); return t === undefined ? null : `${m[1]}:${t}`; }
  m = /^m(\d+):(.*)$/.exec(id);
  if (m) { const t = swap(m[1]); return t === undefined ? null : `m${t}:${m[2]}`; }
  m = /^(cbuff-(?:res-|def-)?)(\d+)(-.*)$/.exec(id);
  if (m) { const t = swap(m[2]); return t === undefined ? null : `${m[1]}${t}${m[3]}`; }
  m = /^(gear-|set-res-shred-|res-shred-)(\d+)$/.exec(id);
  if (m) { const t = swap(m[2]); return t === undefined ? null : `${m[1]}${t}`; }
  return id;
}

/** Reindexa os buffs desligados e ligados; os de quem saiu (índice fora do mapa) somem. */
function remapToggles(p: RotationProject, map: ReadonlyMap<number, number>): Pick<RotationProject, 'disabled' | 'enabled'> {
  const keep = (list: string[]) => list.map((id) => remapMemberId(id, map)).filter((id): id is string => id !== null);
  return { disabled: keep(p.disabled), enabled: keep(p.enabled) };
}

/** Remove um membro e tudo que dependia dele. Não remove o último membro. */
export function removeMember(project: RotationProject, index: number): RotationProject {
  if (project.members.length <= 1 || !project.members[index]) return project;
  return touch({
    ...project,
    members: project.members.filter((_, i) => i !== index),
    ...remapToggles(project, new Map(project.members.flatMap((_, i) => (i === index ? [] : [[i, i > index ? i - 1 : i] as const])))),
    actions: project.actions
      .filter((a) => a.member !== index)
      .map((a) => ({
        ...a,
        member: a.member > index ? a.member - 1 : a.member,
        activeTags: a.activeTags.map((t) => remapTag(t, index)).filter((t): t is string => t !== null),
      })),
    buffWindows: project.buffWindows.flatMap((w) => {
      const tag = remapTag(w.tag, index);
      return tag === null ? [] : [{ ...w, tag }];
    }),
    autoOff: project.autoOff.map((t) => remapTag(t, index)).filter((t): t is string => t !== null),
    profiles: Object.fromEntries(
      Object.entries(project.profiles).map(([name, tags]) => [name, tags.map((t) => remapTag(t, index)).filter((t): t is string => t !== null)]),
    ),
  });
}

/**
 * Troca o personagem de uma vaga. Os golpes do personagem antigo não existem no novo, então as ações dessa vaga
 * saem; as janelas de buff da vaga ficam (apontam para "a arma/set daquela vaga").
 */
export function replaceMember(project: RotationProject, index: number, ref: MemberRef): RotationProject {
  if (!project.members[index]) return project;
  if (project.members.some((m, i) => i !== index && m.character === ref.character)) return project;
  return touch({
    ...project,
    members: project.members.map((m, i) => (i === index ? ref : m)),
    ...remapToggles(project, new Map(project.members.flatMap((_, i) => (i === index ? [] : [[i, i] as const])))),
    actions: project.actions.filter((a) => a.member !== index),
  });
}

// ---------- Rolls manuais ----------

/** Passa o membro para o modo manual, partindo de uma distribuição (normalmente a que o otimizador escolheu). */
export function useManualRolls(project: RotationProject, index: number, start: Record<Substat, number>): RotationProject {
  return updateMember(project, index, { manualRolls: { ...start } });
}

export const useAutoRolls = (project: RotationProject, index: number): RotationProject => {
  const m = project.members[index];
  if (!m?.manualRolls) return project;
  const { manualRolls: _drop, ...rest } = m;
  void _drop;
  return touch({ ...project, members: project.members.map((x, i) => (i === index ? rest : x)) });
};

/** Aceita rolls fracionários (duas casas): o inventário GOOD traz somas reais de substats, que não são inteiras. */
export function setManualRoll(project: RotationProject, index: number, substat: Substat, value: number): RotationProject {
  const m = project.members[index];
  if (!m?.manualRolls) return project;
  const v = Math.max(0, Math.min(60, Math.round((Number.isFinite(value) ? value : 0) * 10000) / 10000));
  return updateMember(project, index, { manualRolls: { ...m.manualRolls, [substat]: v } });
}

// ---------- Fábrica de membros ----------

/** Armas que o personagem pode usar, das mais fortes para as mais fracas (raridade, depois ATK base). */
export function weaponsFor(character: Character, weapons: Weapon[]): Weapon[] {
  return weapons.filter((w) => w.type === character.weapon).sort((a, b) => b.rarity - a.rarity || b.baseAtk - a.baseAtk || a.name.localeCompare(b.name));
}

/** Um membro razoável para começar: melhor arma disponível, sem sets, mains de dano e talentos 10. */
export function defaultMember(characterName: string, data: Pick<GameData, 'characters' | 'weapons'>): MemberRef {
  const character = data.characters.find((c) => c.name === characterName);
  if (!character) throw new Error(`Personagem "${characterName}" não existe nos dados do jogo.`);
  const weapon = weaponsFor(character, data.weapons)[0];
  if (!weapon) throw new Error(`Não há armas para ${character.name} (${character.weapon}).`);
  return {
    character: character.name,
    weapon: weapon.name,
    artifacts: {
      rarity: { flower: 5, plume: 5, sands: 5, goblet: 5, circlet: 5 },
      sands: 'ATK%',
      goblet: 'DMG%',
      circlet: 'CR',
    },
    talents: { normal: 10, skill: 10, burst: 10 },
    minER: 0,
    gearManual: true,
    ...(GO_TALENT_CHARACTERS.includes(character.name) ? { condManual: true } : {}),
  };
}

/** Personagem recém-escolhido: sem arma e sem artefatos (o usuário equipa o que quiser), talentos 10. */
export function nakedMember(characterName: string, data: Pick<GameData, 'characters' | 'weapons'>): MemberRef {
  return { ...defaultMember(characterName, data), weapon: NO_WEAPON, noArtifacts: true, piecesChoice: 'generic' };
}

/**
 * Time que vem de outra conta (Comunidade): sai tudo que é do inventário de quem publicou (arma, refino, sets, peças e
 * substats). Personagens, constelações, talentos, rotação e cenário ficam.
 */
export function withoutGear(project: RotationProject): RotationProject {
  const gearTag = (tag: string) => /^gear:\d+$/.test(tag);
  return touch({
    ...project,
    members: project.members.map((m) => {
      const { pieces: _pieces, manualRolls: _rolls, refinement: _refine, primarySet: _set, secondarySet: _second, fourPiece: _four, totalRolls: _total, forcedCritRolls: _crit, ...rest } = m;
      return {
        ...rest,
        weapon: NO_WEAPON,
        noArtifacts: true,
        piecesChoice: 'generic' as const,
        artifacts: { rarity: { flower: 5, plume: 5, sands: 5, goblet: 5, circlet: 5 } as const, sands: 'ATK%', goblet: 'DMG%', circlet: 'CR' },
        ...(m.stacks ? { stacks: withoutWeaponStacks(m.stacks) } : {}),
      };
    }),
    buffWindows: project.buffWindows.filter((w) => !gearTag(w.tag)),
    autoOff: project.autoOff.filter((t) => !gearTag(t)),
  });
}

export const ALL_SUBSTATS = SUBSTATS;
