/** Buffs com stacks ou pontos: os números do JSON valem para o máximo; a escolha do usuário escala o que depende dos stacks. */
import type { CharacterBuff, CharacterEffect } from '../effects/schema';

const scaleNumbers = <T,>(value: T, k: number): T => {
  if (typeof value === 'number') return (value * k) as unknown as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, scaleNumbers(v, k)])) as T;
  return value;
};

/** Quantos stacks valem para o buff (entre 0 e o máximo; sem escolha, o máximo). */
export const stacksOf = (b: Pick<CharacterBuff, 'stacks'>, chosen: number | undefined): number =>
  b.stacks ? Math.min(b.stacks.max, Math.max(0, Math.round(chosen ?? b.stacks.default ?? b.stacks.max))) : 0;

/** Fração do valor máximo para `n` stacks: a tabela do efeito (10/20/30/48%) ou em linha reta (n / max). */
/** Segundos que faltam de um buff `decayRest` (a escolha em passos de `step`); undefined se o buff não é assim ou já está inteiro. */
export function restOf(b: Pick<CharacterBuff, 'stacks' | 'decay'>, constellation: number | undefined): number | undefined {
  if (!b.stacks?.decayRest || !b.decay || (b.decay.noDecayFrom !== undefined && (constellation ?? 0) >= b.decay.noDecayFrom)) return undefined;
  const seconds = stacksOf(b, undefined) * (b.stacks.step ?? 1);
  return seconds >= b.decay.duration ? undefined : Math.max(0, seconds);
}

export const stackFraction = (stacks: NonNullable<CharacterBuff['stacks']>, n: number): number => stacks.table?.[n] ?? n / stacks.max;

/** Escala tudo que depende dos stacks: os stats, a conversão por ponto, o dano fixo por ponto e a redução de RES/DEF. */
export function scaleBuffStacks(b: CharacterBuff, chosen: number | undefined): CharacterBuff {
  // `decayRest` não escala os números: o tempo que falta entra na montagem do time (`TeamBuff.rest`).
  if (!b.stacks || b.stacks.decayRest) return b;
  const n = stacksOf(b, chosen);
  // O recurso que o dano fixo gasta por acerto começa no valor escolhido (em %).
  const withStart = (b2: CharacterBuff): CharacterBuff => b2.flat?.some((f) => f.decay) ? { ...b2, flat: b2.flat.map((f) => (f.decay ? { ...f, decay: { ...f.decay, startPct: n * (b.stacks!.step ?? 1) } } : f)) } : b2;
  if (n === b.stacks.max) return withStart(b);
  const k = stackFraction(b.stacks, n);
  return withStart({
    ...b,
    ...(b.stats ? { stats: scaleNumbers(b.stats, k) } : {}),
    ...(b.convert ? { convert: { ...b.convert, perPoint: b.convert.perPoint * k, ...(b.stacks.scalesCap && b.convert.cap !== undefined ? { cap: b.convert.cap * k } : {}) } } : {}),
    // O teto por golpe (capPerHit) não muda com os stacks: é o máximo do efeito inteiro.
    ...(b.flat?.length ? { flat: b.flat.map((f) => ({ ...f, perPoint: f.perPoint * k })) } : {}),
    ...(b.resShred ? { resShred: { ...b.resShred, value: b.resShred.value * k } } : {}),
    ...(b.defShred ? { defShred: b.defShred * k } : {}),
    ...(b.moveMult ? { moveMult: { ...b.moveMult, extra: b.moveMult.extra * k } } : {}),
  });
}

/** Acúmulos compartilhados com os extras que o usuário escolheu (`pool:<pool>`). */
function withExtra(b: CharacterBuff, chosen: Record<string, number> | undefined): CharacterBuff {
  if (!b.flat?.some((f) => f.extra)) return b;
  return { ...b, flat: b.flat.map((f) => (f.extra && f.pool && f.stacks !== undefined ? { ...f, stacks: f.stacks + Math.min(f.extra.max, Math.max(0, chosen?.[`pool:${f.pool}`] ?? 0)) * f.extra.step } : f)) };
}

export function withStacks(effect: CharacterEffect | undefined, chosen: Record<string, number> | undefined): CharacterEffect | undefined {
  const key = (b: CharacterBuff) => b.stacks?.of ?? b.id;
  const changes = (b: CharacterBuff) => (!!b.stacks && (chosen?.[key(b)] !== undefined || b.stacks.default !== undefined)) || !!b.flat?.some((f) => f.extra && chosen?.[`pool:${f.pool}`]);
  if (!effect || !effect.buffs.some(changes)) return effect;
  // Com `stackPerMate` o teto depende do time: guarda a escolha e deixa a escala para `applyTeamRules`.
  return { ...effect, buffs: effect.buffs.map((b) => withExtra((b.team?.stackPerMate || b.stacks?.decayRest) && b.stacks ? { ...b, stacks: { ...b.stacks, default: chosen?.[key(b)] ?? b.stacks.default } } : scaleBuffStacks(b, chosen?.[key(b)]), chosen)) };
}
