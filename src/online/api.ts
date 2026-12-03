/** Cliente da API (FastAPI): galeria de times e Enka. Mensagens de erro já em português. */
import { API_URL } from './config';

/** O que o link público devolve (sem login). */
export interface PublicProject {
  id: string;
  nome: string;
  character_name: string;
  author: string;
  dados: unknown;
  atualizado_em: string;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const STATUS_TEXT: Record<number, string> = {
  403: 'Você não tem permissão para isso.',
  404: 'Não encontrado.',
  413: 'O time é grande demais para publicar.',
  429: 'Muitas tentativas. Espere um pouco e tente de novo.',
  503: 'O servidor está indisponível no momento.',
};

/** O FastAPI manda `detail` como texto ou como lista de erros de validação. */
export function messageOf(status: number, body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === 'string' && detail) return detail;
  if (Array.isArray(detail) && detail.length) {
    const first = detail[0] as { msg?: string };
    if (first?.msg) return first.msg.replace(/^Value error, /, '');
  }
  return STATUS_TEXT[status] ?? `Erro ${status} ao falar com o servidor.`;
}

/**
 * O backend roda no plano gratuito do Render: depois de ~15 min sem uso ele dorme e o primeiro pedido espera
 * ele acordar (30 s a 1 min, às vezes mais). Por isso: leituras (GET) tentam de novo sozinhas até `WAKE_BUDGET_MS`,
 * e quem escreve (POST/DELETE) acorda o servidor ANTES (`wakeServer`) para não repetir uma publicação.
 */
const REQUEST_TIMEOUT_MS = 20_000;
// Escrita com servidor já acordado: espera mais, porque cortar a espera NÃO cancela no servidor (o time seria
// publicado sem o navegador guardar o token, e só apareceria depois de um F5).
const WRITE_TIMEOUT_MS = 45_000;
const WAKE_BUDGET_MS = 100_000;
const RETRY_STATUS = new Set([0, 502, 503, 504]); // 0 = sem resposta; 50x = o proxy do Render enquanto o servidor sobe
const TIMEOUT_MSG = 'O servidor demorou demais para responder. Tente de novo em instantes.';

/** Avisos para a tela ("acordando o servidor…"). */
type WakeListener = (waking: boolean) => void;
const listeners = new Set<WakeListener>();
export const onServerWaking = (fn: WakeListener): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const notify = (waking: boolean) => listeners.forEach((fn) => fn(waking));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function once<T>(path: string, init: RequestInit, timeoutMs: number, base = API_URL): Promise<T> {
  const { headers, ...rest } = init;
  // AbortSignal.timeout não existe no Safari 15. O limite corta a espera se o servidor estiver fora do ar ou dormindo.
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      signal: timeout.signal,
      ...rest,
      // Sem corpo, sem Content-Type: ele faz o navegador mandar um OPTIONS antes de todo GET (uma viagem a mais, e no servidor dormindo, uma espera a mais).
      headers: { ...(rest.body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    });
  } catch (e) {
    clearTimeout(timer);
    if (timeout.signal.aborted) throw new ApiError(TIMEOUT_MSG, 0);
    throw new ApiError('Não consegui falar com o servidor. Verifique a conexão.', 0);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* resposta sem corpo */
  }
  clearTimeout(timer);
  if (!res.ok) throw new ApiError(messageOf(res.status, body), res.status);
  return body as T;
}

/** Tenta de novo enquanto o servidor acorda (só para pedidos que podem se repetir sem efeito colateral). */
export async function withWakeRetry<T>(run: () => Promise<T>, budgetMs = WAKE_BUDGET_MS, now = () => Date.now(), wait = sleep): Promise<T> {
  const start = now();
  let delay = 2_000;
  let retrying = false;
  try {
    for (;;) {
      try {
        return await run();
      } catch (e) {
        const retry = e instanceof ApiError && RETRY_STATUS.has(e.status) && now() - start + delay < budgetMs;
        if (!retry) {
          if (e instanceof ApiError && e.status === 0 && retrying) {
            throw new ApiError('O servidor não acordou a tempo. Tente de novo em alguns segundos.', 0);
          }
          throw e;
        }
        if (!retrying) notify((retrying = true));
        await wait(delay);
        delay = Math.min(delay * 2, 10_000);
      }
    }
  } finally {
    if (retrying) notify(false);
  }
}

async function call<T>(path: string, init: RequestInit = {}, base = API_URL): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  if (method === 'GET') return withWakeRetry(() => once<T>(path, init, REQUEST_TIMEOUT_MS, base));
  await wakeServer();
  return once<T>(path, init, WRITE_TIMEOUT_MS);
}

let waking: Promise<void> | null = null;
let awakeAt = 0;
/**
 * Acorda o servidor (GET / é leve, não toca no banco). Chamado ao abrir a Comunidade, o Vault e o link público,
 * e antes de publicar/despublicar. Pedidos ao mesmo tempo partilham a mesma espera.
 */
export function wakeServer(): Promise<void> {
  if (!API_URL || Date.now() - awakeAt < 5 * 60_000) return Promise.resolve();
  waking ??= withWakeRetry(() => once<unknown>('/', {}, REQUEST_TIMEOUT_MS))
    .then(() => {
      awakeAt = Date.now();
    })
    .finally(() => {
      waking = null;
    });
  return waking;
}

/** Time da galeria (sem conta). `resumo` é o `TeamSummary` calculado por quem publicou. */
export interface CommunityTeam {
  id: string;
  nome: string;
  author: string;
  version: string;
  members: string[];
  resumo: import('../features/community/teamSummary').TeamSummary;
  criado_em: string;
}

export const getPublic = async (id: string): Promise<PublicProject> => {
  const t = await call<CommunityTeam & { dados: unknown }>(`/times/${encodeURIComponent(id)}`);
  return { id: t.id, nome: t.nome, character_name: t.members[0] ?? '', author: t.author, dados: t.dados, atualizado_em: t.criado_em };
};

const PROD = import.meta.env.PROD;
const BUST_KEY = 'astralys:lista-t';
// Guardado no navegador: um F5 logo depois de publicar também precisa furar o cache.
let listBust = (() => {
  try {
    return Number(localStorage.getItem(BUST_KEY)) || 0;
  } catch {
    return 0;
  }
})();
const fresh = <T,>(r: T): T => {
  listBust = Date.now();
  try {
    localStorage.setItem(BUST_KEY, String(listBust));
  } catch {
    /* sem armazenamento: vale só até o F5 */
  }
  return r;
};

export const publishTeam = (body: { nome: string; author: string; version: string; members: string[]; resumo: unknown; dados: unknown; turnstile_token?: string }) =>
  call<{ id: string; edit_token: string }>('/times', { method: 'POST', body: JSON.stringify(body) }).then(fresh);

export const unpublishTeam = (id: string, auth: { editToken?: string; adminToken?: string }) =>
  call<{ mensagem: string }>(`/times/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'X-Edit-Token': auth.editToken ?? '', 'X-Admin-Token': auth.adminToken ?? '' },
  }).then(fresh);

/** Denuncia um time da galeria; com 3 denúncias de endereços diferentes o servidor o esconde. */
export const reportTeam = (id: string) => call<{ mensagem: string }>(`/times/${encodeURIComponent(id)}/denunciar`, { method: 'POST' });

export const listTeams = (f: { q: string; personagem: string; versao: string; offset: number; limit: number }) => {
  const qs = new URLSearchParams({ limit: String(f.limit), offset: String(f.offset) });
  if (f.q.trim()) qs.set('q', f.q.trim());
  if (f.personagem) qs.set('personagem', f.personagem);
  if (f.versao) qs.set('versao', f.versao);
  // Em produção a lista vem de `/api/times` (Vercel, com cache que não dorme); depois de publicar/remover, `t` fura o cache.
  if (listBust) qs.set('t', String(listBust));
  return call<CommunityTeam[]>(PROD ? `/api/times?${qs}` : `/times?${qs}`, {}, PROD ? '' : API_URL);
};


/** O código é o do dono do site? Resolve com true/false (erro de rede conta como false). */
export const verifyAdmin = (code: string): Promise<boolean> =>
  code ? call<{ admin: boolean }>('/admin/verificar', { headers: { 'X-Admin-Token': code } }).then((r) => r.admin, () => false) : Promise.resolve(false);
