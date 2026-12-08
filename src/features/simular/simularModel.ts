/** Regras puras da tela Simular (`/simular`). */

/** Só os times que têm o personagem. */
export const teamsWith = <T extends { members: string[] }>(teams: readonly T[], character: string): T[] =>
  teams.filter((t) => t.members.includes(character));
