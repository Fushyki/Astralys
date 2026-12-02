/** O que o card da galeria mostra de um time publicado: números e sequência da rotação. Função pura, calculada no navegador de quem publica. */
import { z } from 'zod';
import type { RotationProject } from '../../engine';
import type { CardHit } from '../card/cardModel';

export interface TeamSummary {
  dps: number;
  dpr: number;
  duration: number;
  shares: number[];
  members: { character: string; weapon: string; constellation: number; set?: string }[];
  /** Golpes em ordem de tempo, juntando repetições seguidas do mesmo golpe (`times` = quantas vezes). */
  sequence: { member: number; label: string; times: number; /** instante do primeiro golpe, em s (ausente em times publicados antes do plano de combate) */ time?: number }[];
  actionCount: number;
  /** Golpes da rotação como no card (instante de 0 a 1, tamanho, Supremo, letra); ausente em times publicados antes do card da galeria. */
  hits?: CardHit[];
}

export const MAX_SEQUENCE = 30;

const r3 = (x: number) => Math.round(x * 1000) / 1000;
export const MAX_TICKS = 30;
const MAX_LABEL = 200; // o servidor recusa nomes de golpe maiores

const num = z.number().finite();
const member = num.int().min(0).max(3);
const CardHitSchema = z.object({
  at: num, to: num.optional(), ticks: z.array(num).max(MAX_TICKS).optional(), member, weight: num, burst: z.boolean(), letter: z.string(), count: num.int(),
});
/** O resumo vem de quem publicou: a galeria só desenha o que passa aqui (campos desconhecidos são descartados). */
export const TeamSummarySchema: z.ZodType<TeamSummary, z.ZodTypeDef, unknown> = z.object({
  dps: num,
  dpr: num,
  duration: num,
  shares: z.array(num).max(4),
  members: z.array(z.object({ character: z.string(), weapon: z.string(), constellation: num.int().min(0).max(6), set: z.string().optional() })).max(4),
  sequence: z.array(z.object({ member, label: z.string(), times: num.int(), time: num.optional() })).max(MAX_SEQUENCE),
  actionCount: num.int(),
  hits: z.array(CardHitSchema).max(300).optional(),
});

/** Só os times com resumo válido; os outros são avisados no console e não aparecem. */
export function validTeams<T extends { id: string; resumo: unknown }>(teams: readonly T[]): (T & { resumo: TeamSummary })[] {
  return teams.flatMap((t) => {
    const parsed = TeamSummarySchema.safeParse(t.resumo);
    if (parsed.success) return [{ ...t, resumo: parsed.data }];
    console.warn(`Time ${t.id} escondido: resumo inválido.`, parsed.error.issues[0]);
    return [];
  });
}

export function buildSummary(p: RotationProject, n: { dps: number; dpr: number; duration: number; shares: number[]; hits?: CardHit[] }): TeamSummary {
  const sequence: TeamSummary['sequence'] = [];
  for (const a of [...p.actions].sort((x, y) => x.time - y.time)) {
    const label = (a.displayName || a.move.label).slice(0, MAX_LABEL);
    const last = sequence[sequence.length - 1];
    if (last && last.member === a.member && last.label === label) last.times += Math.max(1, Math.round(a.executions));
    else if (sequence.length < MAX_SEQUENCE) sequence.push({ member: a.member, label, times: Math.max(1, Math.round(a.executions)), time: Math.round(a.time * 10) / 10 });
  }
  const { hits, ...rest } = n;
  const out: TeamSummary = {
    ...rest,
    ...(hits ? { hits: hits.map((h) => ({ ...h, at: r3(h.at), weight: r3(h.weight), ...(h.to !== undefined ? { to: r3(h.to) } : {}), ...(h.ticks ? { ticks: h.ticks.slice(0, MAX_TICKS).map(r3) } : {}) })) } : {}),
    members: p.members.map((m) => ({ character: m.character, weapon: m.weapon, constellation: m.constellation ?? 0, set: m.primarySet })),
    sequence,
    actionCount: p.actions.length,
  };
  // O servidor recusa resumo acima de ~20 KB: sem os instantes de cada execução dos golpes contínuos o card ainda funciona.
  if (out.hits && JSON.stringify(out).length > 17000) out.hits = out.hits.map(({ ticks: _t, ...h }) => h);
  return out;
}
