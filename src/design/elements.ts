/** Cores dos elementos (tokens.css) e a variação escura para o segundo personagem do mesmo elemento. */
export const ELEMENT_COLORS: Record<string, string> = {
  Pyro: '#f08a5d',
  Cryo: '#8fd3e8',
  Electro: '#c49cf2',
  Hydro: '#5fa8f5',
  Anemo: '#6fd6b3',
  Geo: '#e7b75c',
  Dendro: '#a5cf5a',
  Physical: '#c9cfea',
};

const DARK: Record<string, string> = {
  Pyro: '#b85f3a',
  Cryo: '#5e9db0',
  Electro: '#8e6cc0',
  Hydro: '#3f7fc4',
  Anemo: '#4da58a',
  Geo: '#b08a3f',
  Dendro: '#7fa03f',
};

export const elementColor = (element: string | null | undefined): string => (element ? ELEMENT_COLORS[element] ?? '#e9c46a' : '#e9c46a');

/** Uma cor por membro: o segundo (e seguintes) do mesmo elemento ganha a variação escura. */
export function memberColors(elements: (string | null | undefined)[]): string[] {
  const seen = new Map<string, number>();
  return elements.map((el) => {
    const key = el ?? '';
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n === 0 ? elementColor(el) : DARK[key] ?? elementColor(el);
  });
}

export type CardTitle = 'padrao' | 'estilizado';

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Clareia a cor até ter 4,5:1 sobre o fundo (que é escuro). */
export function readableOn(color: string, background: string): string {
  let out = color;
  while (contrast(out, background) < 4.5 && out !== '#ffffff') {
    out = `#${channels(out).map((v) => Math.min(255, Math.ceil(v + (255 - v) * 0.2)).toString(16).padStart(2, '0')).join('')}`;
  }
  return out;
}

/** Cor do título de um time: no "Estilizado", a do elemento do 1º membro; no padrão, nenhuma (fica o branco de hoje). */
export const titleColor = (style: CardTitle, element: string | null | undefined, background = '#111733'): string | undefined =>
  style === 'estilizado' && element ? readableOn(elementColor(element), background) : undefined;
