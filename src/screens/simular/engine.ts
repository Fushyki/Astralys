/** Liga o Simular ao motor e ao otimizador, do mesmo jeito que a aba Otimizar. Nada aqui calcula dano. */
import { resolveProject, type AnalysisBundle, type RotationProject, type MemberRef } from '../../engine';
import { norm, type Good, type GoodArtifact } from '../../features/good/goodImport';
import { DEFAULT_CONFIG, evaluateEquipped, type OptimizedBuild } from '../../features/optimizer/run';
import type { LoadedData } from '../../features/rotation/data';
import type { EngineClient } from '../../features/rotation/engineClient';
import { updateMember } from '../../features/rotation/teamOps';

export interface SimResult {
  dps: number;
  /** Dano do personagem na rotação. */
  damage: number;
  /** Ausente quando o build atual é o genérico (sem peças reais). */
  build?: Pick<OptimizedBuild, 'setLabel' | 'pieces'>;
}

export const resultOf = (b: OptimizedBuild): SimResult => ({ dps: b.report.dps, damage: b.report.memberAvg, build: { setLabel: b.setLabel, pieces: b.pieces } });

export interface SimInput {
  project: RotationProject;
  member: number;
  data: LoadedData;
  good: Good;
}

/** O time com o membro trocado por `patch`, avaliando arma e set como ligados (o que o usuário desligou continua desligado). */
export async function prepare(client: EngineClient, { project, member, data, good }: SimInput, patch: Partial<MemberRef>) {
  const next = Object.keys(patch).length ? updateMember(project, member, patch) : project;
  const resolved = resolveProject(next, data.game, data.effects);
  const team = {
    ...resolved.team,
    disabled: (resolved.team.disabled ?? []).filter((id) => !resolved.gearIds.includes(id) || resolved.condIds.includes(id) || next.disabled.includes(id)),
  };
  const analyze = (t: typeof resolved.team) => client.request<AnalysisBundle>({ type: 'analyze', input: { team: t, actions: resolved.actions, flatEffects: resolved.flatEffects, ampCoefficient: resolved.ampCoefficient } });
  const ref = next.members[member];
  const run = {
    good,
    characterKey: good.characters.find((c) => norm(c.key) === norm(ref.character))?.key ?? ref.character,
    // Filtros padrão; só a melhor build de cada arma interessa.
    config: { ...DEFAULT_CONFIG, topN: 1 },
    member,
    rolls: (await analyze(resolved.team)).optimization.rolls,
    ref,
    resolved: { team, actions: resolved.actions, flatEffects: resolved.flatEffects, ampCoefficient: resolved.ampCoefficient, autoBlocked: resolved.autoBlocked },
    planilha: next.compat === 'planilha',
    flatStacks: next.flatStacks,
    game: data.game,
    effects: data.effects,
  };
  return { run, ref, analyze: () => analyze(team) };
}

/** Build atual do membro, pelo mesmo avaliador da busca. Sem peças reais, vale o build que o time calcula (genérico). */
export async function currentBuild(client: EngineClient, input: SimInput): Promise<SimResult> {
  const { run, ref, analyze } = await prepare(client, input, {});
  const own = ref.pieces?.length ? evaluateEquipped(run, ref.pieces as GoodArtifact[]) : null;
  if (own) return resultOf(own);
  const { result } = (await analyze()).optimization;
  return { dps: result.totals.dps, damage: result.members[input.member].avg };
}
