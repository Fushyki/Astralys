/** Anti-robô do diálogo de publicar (Cloudflare Turnstile). Sem `VITE_TURNSTILE_SITE_KEY` não existe: nada é desenhado nem baixado. */
import { useEffect, useRef, useState } from 'react';

const SITE_KEY = ((import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ?? '').trim();
export const TURNSTILE_ENABLED = SITE_KEY.length > 0;
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface Api {
  render: (box: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}
const api = () => (window as { turnstile?: Api }).turnstile;

let loading: Promise<void> | null = null;
/** O script só é pedido quando o diálogo abre; se falhar, a próxima abertura tenta de novo. */
function loadScript(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = SCRIPT;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      loading = null;
      el.remove();
      reject(new Error('turnstile'));
    };
    document.head.appendChild(el);
  });
  return loading;
}

/** `onToken` recebe o token quando a verificação passa e `''` quando ele vence, falha ou o diálogo fecha. Precisa ser estável. */
export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!TURNSTILE_ENABLED) return;
    let id: string | undefined;
    let closed = false;
    loadScript().then(
      () => {
        if (closed || !box.current) return;
        id = api()?.render(box.current, {
          sitekey: SITE_KEY,
          theme: 'dark',
          size: 'flexible',
          language: 'pt-br',
          callback: (token: string) => { setFailed(false); onToken(token); },
          'expired-callback': () => onToken(''),
          'error-callback': () => { setFailed(true); onToken(''); },
        });
      },
      () => { if (!closed) setFailed(true); },
    );
    return () => {
      closed = true;
      if (id !== undefined) api()?.remove(id);
      onToken('');
    };
  }, [onToken]);

  if (!TURNSTILE_ENABLED) return null;
  return (
    <>
      <div ref={box} />
      {failed && <p className="dz-error" role="alert">A verificação anti-robô não funcionou. Confira a conexão ou o bloqueador de anúncios e abra este diálogo de novo.</p>}
    </>
  );
}
