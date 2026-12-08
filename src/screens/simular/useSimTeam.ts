/** Abre o time do Simular: um salvo (`?time=`) ou um da Comunidade (`?comunidade=`), este só na memória. */
import { useEffect, useMemo, useState } from 'react';
import { parseProject, type RotationProject } from '../../engine';
import { loadGood } from '../../features/good/goodStore';
import { withInventoryPieces } from '../../features/good/inventoryPieces';
import { loadProject } from '../../features/rotation/persistence';
import { getPublic } from '../../online/api';
import { ONLINE_ENABLED } from '../../online/config';

export interface SimTeam {
  project: RotationProject;
  name: string;
  /** Identifica o time no cache da sessão. */
  key: string;
  /** Autor, quando o time é da Comunidade. */
  author?: string;
}

export function useSimTeam(timeId: string, communityId: string): { team: SimTeam | null; error: string } {
  const mine = useMemo(() => {
    if (!timeId) return null;
    const p = loadProject(timeId);
    // Como a tela do time abre: com as peças do inventário (sem gravar nada).
    return p ? { project: withInventoryPieces(p, loadGood(timeId)), name: p.name, key: timeId } : null;
  }, [timeId]);

  const [community, setCommunity] = useState<{ id: string; team: SimTeam | null; error: string }>({ id: '', team: null, error: '' });
  useEffect(() => {
    if (!communityId || !ONLINE_ENABLED) return;
    let cancelled = false;
    getPublic(communityId)
      .then((meta) => {
        // Sem `withoutGear`: aqui os outros membros ficam como o autor publicou (regra do Davi, só no Simular).
        const project = parseProject(meta.dados);
        if (!cancelled) setCommunity({ id: communityId, team: { project, key: `comunidade:${communityId}`, name: meta.nome, author: meta.author || 'anônimo' }, error: '' });
      })
      .catch((e: Error) => !cancelled && setCommunity({ id: communityId, team: null, error: e.name === 'ZodError' ? 'Este time foi salvo num formato que esta versão do Astralys não abre.' : e.message }));
    return () => {
      cancelled = true;
    };
  }, [communityId]);

  if (timeId) return { team: mine, error: mine ? '' : 'Time não encontrado neste navegador.' };
  if (!communityId) return { team: null, error: '' };
  if (!ONLINE_ENABLED) return { team: null, error: 'A galeria precisa do servidor do Astralys, que não está configurado neste site.' };
  return community.id === communityId ? community : { team: null, error: '' };
}
