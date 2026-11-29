/**
 * Tabela de dano de um personagem (como a aba "Talentos" do Genshin Optimizer): cada golpe do kit avaliado uma
 * vez, com os stats finais do build e TODOS os buffs de time ativos, sem consumir stacks de dano fixo.
 */
import type { Move } from '../data/schema';
import type { ElementOrPhysical } from './constants/reactions';
import { evaluateRotation, type ActionResult, type DamageKind, type ExtraScale, type HitBonus, type ReactionChoice, type ResolvedMove, type RotationAction, type RotationContext } from './rotation';
import type { SpecialReaction } from './reactions';
import { kitProcMoves, pointBonus, pointExtra, withSpecial } from './project';
import type { Rolls } from './artifacts';
import type { TeamAssembly, TeamInput } from './team';

export interface DamageRow {
  move: Move;
  element: ElementOrPhysical;
  noCrit: number;
  crit: number;
  avg: number;
  /** A reação escolhida só vale para alguns elementos: false = o golpe saiu sem reação. */
  reactionApplied: boolean;
  /** Família do dano: golpe direto (elemental ou Físico), Lunar ou Estelar. */
  kind: DamageKind;
  /** Reação Lunar/Estelar do golpe (ex.: lunarcharged), se for o caso. */
  special?: SpecialReaction;
  /** O resultado completo do motor (stats, escala e fatores), para mostrar o cálculo. */
  result: ActionResult;
}

export interface DamageTableInput {
  team: TeamInput;
  assembly: TeamAssembly;
  rolls: Rolls[];
  member: number;
  moves: readonly Move[];
  reaction: ReactionChoice;
  ampCoefficient?: number;
}

const toResolved = (m: Move, extra?: ExtraScale, bonus?: HitBonus): ResolvedMove => ({
  id: m.id,
  character: m.character,
  talent: m.talent,
  hitType: m.hitType,
  label: m.label,
  displayName: m.label,
  hits: m.hits,
  scale: m.scale,
  ...(extra ? { extra } : {}),
  ...(bonus ? { bonus } : {}),
});

export function damageTable(input: DamageTableInput): DamageRow[] {
  const { team, assembly, member, reaction } = input;
  const name = team.members[member].character.name;
  // Golpes extras Lunar/Estelar do kit (ex.: Ineffa A1) entram depois dos golpes do jogo.
  const procs = kitProcMoves(team.members[member], input.moves);
  const own = [...input.moves.filter((m) => m.character === name), ...procs.map((p) => p.move)];
  const procById = new Map(procs.map((p) => [p.move.id, p.resolved]));
  const tags = [...new Set(assembly.buffs.map((b) => b.tag))];
  const actions: RotationAction[] = own.map((m) => ({
    id: m.id,
    member,
    // Golpes que no jogo causam dano Lunar/Estelar usam a fórmula deles (curadoria `specialMoves`).
    move: procById.get(m.id) ?? withSpecial(toResolved(m, pointExtra(m, team.members[member].characterEffect, team.members[member].talents, team.members[member].points, team.members[member].shots), pointBonus(m, team.members[member].characterEffect, team.members[member].constellation ?? 0, team.members[member].points)), m.variant, team.members[member].characterEffect),
    executions: 1,
    reaction,
    activeTags: tags,
    dmgAdjust: 0,
  }));
  // Como no Genshin Optimizer, a condição ligada também infunde (A1 da Navia), salvo infusão escolhida pelo usuário.
  const infused = team.members[member].characterEffect?.buffs.find((b) => b.infusion && assembly.buffs.some((x) => x.id === `cbuff-${member}-${b.id}`))?.infusion;
  const ctx: RotationContext = {
    members: infused ? team.members.map((m, i) => (i === member ? { ...m, normalInfusion: m.normalInfusion ?? infused } : m)) : team.members,
    assembly,
    config: team.config,
    rolls: input.rolls,
    ampCoefficient: input.ampCoefficient,
  };
  const { actions: results } = evaluateRotation(ctx, actions);
  return results.map((r, i) => ({
    move: own[i],
    element: r.element,
    noCrit: r.noCrit,
    crit: r.crit,
    avg: r.avg,
    reactionApplied: r.breakdown.reactionApplied,
    kind: r.kind,
    result: r,
    ...(r.action.move.special ? { special: r.action.move.special.reaction } : {}),
  }));
}
