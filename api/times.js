// Lista da galeria servida pela Vercel (que não dorme): o CDN guarda a resposta e, com stale-while-revalidate,
// devolve a velha na hora enquanto a API do Render (plano gratuito, dorme após 15 min) acorda e atualiza por trás.
const UPSTREAM = process.env.VITE_API_URL || 'https://astralys-api.onrender.com';
const PARAMS = ['q', 'personagem', 'versao', 'limit', 'offset'];

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ detail: 'Método não permitido.' });
  }
  const qs = new URLSearchParams();
  for (const k of PARAMS) if (typeof req.query[k] === 'string') qs.set(k, req.query[k]);
  try {
    const up = await fetch(`${UPSTREAM}/times?${qs}`, { signal: AbortSignal.timeout(55_000) });
    const body = await up.text();
    res.setHeader('Content-Type', 'application/json');
    // shortcut: 30 s fresco e 1 dia de velha; quem publica/remove passa `t` na URL para furar o cache.
    res.setHeader('Cache-Control', up.ok ? 'public, s-maxage=30, stale-while-revalidate=86400' : 'no-store');
    return res.status(up.status).send(body);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(504).json({ detail: 'O servidor da galeria está acordando.' });
  }
}
