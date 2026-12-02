/** Times que ESTE navegador publicou: guarda o token que permite despublicar (o servidor só guarda o hash). */
const KEY = 'astralys.publicados';
const AUTHOR = 'astralys.autor';

type Map = Record<string, { id: string; token: string }>;

function read(): Map {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Map;
  } catch {
    return {};
  }
}

/** Id público -> id do projeto local, só dos times que ESTE navegador publicou. */
export const ownedPublic = (publicId: string): { projectId: string; token: string } | null => {
  const hit = Object.entries(read()).find(([, v]) => v.id === publicId);
  return hit ? { projectId: hit[0], token: hit[1].token } : null;
};

export const publishedOf = (projectId: string) => read()[projectId] ?? null;

export function rememberPublished(projectId: string, id: string, token: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [projectId]: { id, token } }));
  } catch {
    /* sem armazenamento: o time fica publicado, mas não dá para despublicar daqui */
  }
}

export function forgetPublished(projectId: string): void {
  const { [projectId]: _, ...rest } = read();
  try {
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* nada a fazer */
  }
}

export const savedAuthor = (): string => {
  try {
    return localStorage.getItem(AUTHOR) ?? '';
  } catch {
    return '';
  }
};
export const saveAuthor = (name: string): void => {
  try {
    localStorage.setItem(AUTHOR, name);
  } catch {
    /* ignora */
  }
};

const REPORTED = 'astralys.denunciados';
/** Times que este navegador denunciou: ficam escondidos aqui, mesmo antes de o servidor os esconder para todos. */
export const reportedTeams = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(REPORTED) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
export function rememberReported(id: string): void {
  try {
    localStorage.setItem(REPORTED, JSON.stringify([...new Set([...reportedTeams(), id])]));
  } catch {
    /* sem armazenamento: escondido só até recarregar */
  }
}

const ADMIN = 'astralys.admin';
/** Código do dono do site (campo "Código" das Configurações), guardado só até fechar a aba; o servidor confere com `ADMIN_TOKEN`. */
export const adminToken = (): string => {
  try {
    localStorage.removeItem(ADMIN); // versões antigas guardavam o código para sempre: apaga, sem migrar
    return sessionStorage.getItem(ADMIN) ?? '';
  } catch {
    return '';
  }
};
export function setAdminToken(t: string): void {
  try {
    if (t) sessionStorage.setItem(ADMIN, t);
    else sessionStorage.removeItem(ADMIN);
  } catch {
    /* sem armazenamento: o modo admin não persiste */
  }
}

