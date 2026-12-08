/**
 * Roda uma otimização por vez, a primeira de `wanted` sem resultado. Se ela muda (parou, desmarcou), a atual é interrompida.
 * Os resultados ficam guardados na memória da sessão, por chave.
 */
import { useEffect, useRef, useState } from 'react';
import { startOptimizerJob, type OptimizerJob } from '../../features/optimizer/client';
import { EngineClient } from '../../features/rotation/engineClient';
import type { RotationProject } from '../../engine';
import { prepare, resultOf, type SimInput, type SimResult } from './engine';

export const SIM_CACHE = new Map<string, SimResult>();

export interface SimJob {
  key: string;
  /** O time com o membro e a rotação desta simulação. */
  project: RotationProject;
  /** Busca completa (exata e demorada) no lugar da rápida. */
  full: boolean;
}

export function useQueue(wanted: readonly SimJob[], input: SimInput | null) {
  const [, setDone] = useState(0);
  const [percent, setPercent] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const next = wanted.find((j) => !SIM_CACHE.has(j.key) && !errors[j.key]);
  const latest = useRef({ next, input });
  latest.current = { next, input };

  useEffect(() => {
    const { next, input } = latest.current;
    if (!next || !input) return;
    let cancelled = false;
    let job: OptimizerJob | undefined;
    const client = new EngineClient();
    setPercent(0);
    (async () => {
      const { run } = await prepare(client, input, next.project);
      if (cancelled) return;
      job = startOptimizerJob({ ...run, config: { ...run.config, fast: !next.full } }, (p) => !cancelled && setPercent(p.patterns ? p.patternsDone / p.patterns : 0));
      const result = await job.promise;
      if (cancelled) return;
      if (!result.builds[0]) throw new Error('Nenhuma build completa encontrada.');
      SIM_CACHE.set(next.key, resultOf(result.builds[0]));
      setDone((n) => n + 1);
    })().catch((e) => !cancelled && setErrors((all) => ({ ...all, [next.key]: e instanceof Error ? e.message : String(e) })));
    return () => {
      cancelled = true;
      job?.stop();
      client.dispose();
    };
  }, [next?.key]);

  return { next, percent, errors, clearErrors: () => setErrors({}) };
}
