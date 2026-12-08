import { describe, expect, it } from 'vitest';
import { ELEMENT_COLORS, contrast, readableOn, titleColor } from '../../src/design/elements';

describe('cor do título dos cards', () => {
  it('padrão não muda a cor; estilizado usa a do elemento do 1º membro', () => {
    expect(titleColor('padrao', 'Pyro')).toBeUndefined();
    expect(titleColor('estilizado', undefined)).toBeUndefined();
    expect(titleColor('estilizado', 'Pyro')).toBe(ELEMENT_COLORS.Pyro);
  });
  it('todo elemento tem 4,5:1 sobre o fundo do card; cor escura é clareada', () => {
    for (const el of Object.keys(ELEMENT_COLORS)) expect(contrast(titleColor('estilizado', el)!, '#111733')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(readableOn('#3f2f80', '#111733'), '#111733')).toBeGreaterThanOrEqual(4.5);
  });
});
