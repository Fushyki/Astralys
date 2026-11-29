/**
 * Efeitos que o Genshin Optimizer calcula e faltavam aqui (comparação de 28/11/2026). Texto conferido no Lunaris 7.2.0.
 * Itto C6 (o cadastro já separa o Carregado), Arlecchino C1, Charlotte A4, as Radiâncias de Beidou C6, Cyno C1/C2 e
 * Alyosha C6, e as notas de Mona que ficaram velhas.
 */
import characters from '../../../src/data/generated/characters.json';
import type { BuffCuration, NoteCuration } from '../characters';
import type { Lote } from './index';

const x = (note: string): NoteCuration => ({ kind: 'partial', note });
const FONTAINE = ['Lynette', 'Lyney', 'Freminet', 'Wriothesley', 'Neuvillette', 'Charlotte', 'Furina', 'Chevreuse', 'Navia', 'Sigewinne', 'Clorinde', 'Emilie', 'Escoffier'];
const NOT_FONTAINE = characters.map((c) => c.name).filter((n) => !FONTAINE.includes(n));

const buffs: Record<string, BuffCuration[]> = {
  'Arataki Itto': [
    {
      id: 'c6', label: 'Itto C6', src: 'const6', scope: 'self', timed: false, stats: { critDmgByType: { charged: { p: 0 } } },
      expect: 'Charged Attacks deal +70% CRIT DMG',
      note: '+70% de Dano Crítico nos Carregados (Arataki Kesagiri e Saichimonji Slash), sempre.',
    },
  ],
  Arlecchino: [
    {
      id: 'c1', label: 'Arlecchino C1', src: 'const1', scope: 'self', timed: false, stacks: { of: 'normal', max: 40, step: 5, default: 20, unit: '% de Vínculo' },
      flat: [{ name: 'Arlecchino C1 por Vínculo', sourceStat: 'ATK', perPoint: { p: 0, x: 2 }, hitTypes: ['normal'], decay: { rate: 0.075, floorPct: 30, maxPct: 200 } }],
      expect: 'the value of the increase is 100%',
      note: 'O Masque of the Red Death ganha mais 100% do ATK × Vínculo em cada acerto de Normal (como no Genshin Optimizer). Usa o mesmo Vínculo escolhido no Masque.',
    },
  ],
  Charlotte: [
    {
      id: 'a4', label: 'Charlotte A4', src: 'p2', scope: 'self', timed: false, forElements: ['Cryo'], stats: { dmgPct: { lit: 1 } },
      team: { scale: { of: { names: NOT_FONTAINE }, table: [{ p: 0 }, { p: 0, x: 2 }, { p: 0, x: 3 }] } },
      expect: 'non-Fontainians, Charlotte gains a 5%/10%/15% Cryo DMG Bonus',
      note: '+5%, +10% ou +15% de DMG Cryo com 1, 2 ou 3 aliados que não são de Fontaine. Sempre ativo.',
    },
  ],
  Beidou: [
    {
      id: 'c6rad', label: 'Beidou C6 (Radiância)', src: 'const6', scope: 'team', timed: true, resShred: { value: { p: 1 }, elements: ['Cryo'] }, stats: { em: { p: 2 } },
      expect: 'The Cryo RES of nearby opponents is decreased by 15%',
      note: 'Radiância: Condução Estelar, durante o Stormbreaker: -15% de RES Cryo do inimigo e +200 de Maestria do personagem em campo. Ligue a janela só se o time estiver no Campo da Estrela Polar.',
    },
  ],
  Cyno: [
    {
      id: 'c1rad', label: 'Cyno C1: Together We Rise (Radiância)', src: 'const1', scope: 'team', timed: true, stats: { em: { p: 2 } },
      expect: 'Elemental Mastery is increased by 200',
      note: 'Radiância: Condução Estelar: +200 de Maestria no Cyno e em quem entra em campo enquanto o efeito dura. Ligue a janela.',
    },
    {
      id: 'c2rad', label: 'Cyno C2: Together We Rise (Radiância)', src: 'const2', scope: 'team', timed: true, stacks: { max: 5, unit: 'acúmulos', default: 5 }, stats: { reactionBonus: { stellarconduct: { p: 4, x: 5 } } },
      expect: 'their Stellar-Conduct DMG dealt is increased by 16%',
      note: 'Com o Together We Rise, +16% de dano de Condução Estelar por acúmulo (até 5) dos Normais e Carregados. Ligue a janela e escolha os acúmulos.',
    },
  ],
  Alyosha: [
    {
      id: 'c6p', label: 'Alyosha C6 (2 acúmulos, Radiância)', src: 'const6', scope: 'team', timed: true, stats: { reactionBonus: { stellarconduct: { lit: 0.2 } } },
      expect: 'can now stack, max 2 stacks',
      note: 'Com 2 acúmulos do Hunter\'s Precision, o +20% de Condução Estelar da passiva vale em dobro (Genshin Optimizer). Soma ao da passiva: ligue as duas janelas.',
    },
  ],
};

export const LOTE: Lote = {
  buffs,
  notes: {
    'Arataki Itto': { const6: x('Entra o +70% de Dano Crítico dos Carregados. A chance de 50% de não gastar stacks não entra.') },
    Arlecchino: { const1: x('Entra o +100% do Masque of the Red Death. A resistência a interrupção não muda o dano.') },
    Charlotte: { p2: x('Entra o DMG Cryo por aliado que não é de Fontaine. O Bônus de Cura aparece na cura da aba Talentos.') },
    Beidou: { const6: x('Entram a RES Electro e, numa janela à parte, a Radiância (RES Cryo -15% e +200 de Maestria no Campo da Estrela Polar).') },
    Cyno: {
      const1: x('Entra a Maestria +200 do Together We Rise (Radiância, janela). A velocidade de ataque é só utilidade.'),
      const2: x('Entram +10% de DMG Electro por stack (até 5, janela) e +16% de Condução Estelar por stack do Together We Rise (Radiância, janela).'),
    },
    Alyosha: { const6: x('Entram +100 de Maestria e o dobro do bônus de Condução Estelar com 2 acúmulos (janelas). Pendente: o texto não diz se o ATK do Hunter\'s Precision dobra com 2 acúmulos.') },
    Mona: {
      p4: x('Entra o +15% de Vaporizar dos outros (3 acúmulos de Astral Glow of Mercury, Hexerei). A extensão do Presságio (+2 s) é utilidade.'),
      const1: x('Entram Vaporizar, Eletrocarregado, Lunar-Carregado e Lunar-Cristalizar +15% (janela). Pendente: o Redemoinho Hydro e o reforço para 160% fora de campo.'),
    },
  },
};
