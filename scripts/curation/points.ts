/**
 * Golpes cujo dano soma "% do ATK por ponto" de um recurso que o usuário escolhe (ex.: Espírito Lutador da Mavuika). O valor por
 * ponto sai da linha de multiplicadores do Lunaris no nível do talento indicado; o número de pontos é escolha do usuário no golpe.
 */
export interface PointMoveCur {
  /** Golpes que ganham o bônus (talento e rótulo do Lunaris). */
  talent: 'normal' | 'skill' | 'burst';
  labels: string[];
  /** Talento cuja linha de multiplicadores traz o valor por ponto e cujo nível o escolhe. */
  kitTalent: 'normal' | 'skill' | 'burst';
  /** Linha de multiplicadores (ex.: "Sunfell Slice DMG Bonus", valores como "2.88% ATK per Fighting Spirit"). */
  key: string;
  unit: string;
  max: number;
  maxBy?: { constellation: number; max: number };
  /** Qual porcentagem da linha vale (ex.: Raiden, "7% Initial/1.31% ATK DMG Per Stack"). */
  part?: number;
  /** Linha com o bônus extra no teto de pontos. */
  fullKey?: string;
  /** O valor por ponto vale por acerto: multiplica pelo número de acertos do golpe. */
  times?: number;
  /** Duração (s) da janela em que o golpe usa os pontos do Supremo lançado antes (Cadinho da Vida e da Morte). */
  cadinho?: number;
  /** Ver `PointMove.shots` e `PointMove.bonus` (src/effects/schema.ts). */
  shots?: { label: string; fired: number[]; mult: number[] };
  bonus?: { stat: 'dmg' | 'critRate' | 'critDmg'; per: number; above: number; upTo: number; minConstellation?: number; onlyShot?: boolean }[];
}

export const POINT_MOVES: Record<string, PointMoveCur[]> = {
  // Como no Genshin Optimizer (Navia/index.tsx): tiros por acúmulo, dano somado por tiro que acerta, +15% por acúmulo acima de 3
  // (vale para a habilidade toda), C2 e C6 só no disparo.
  Navia: [{
    talent: 'skill', labels: ['Rosula Shardshot Base DMG', 'Surging Blade DMG'], kitTalent: 'skill', key: 'Rosula Shardshot Base DMG', unit: 'Crystal Shrapnel gastos', max: 6,
    shots: { label: 'Rosula Shardshot Base DMG', fired: [5, 7, 9, 11, 11, 11, 11], mult: [0, 0.05, 0.1, 0.15, 0.2, 0.36, 0.4, 0.6, 0.66, 0.9, 1] },
    bonus: [
      { stat: 'dmg', per: 0.15, above: 3, upTo: 6 },
      { stat: 'critRate', per: 0.12, above: 0, upTo: 3, minConstellation: 2, onlyShot: true },
      { stat: 'critDmg', per: 0.45, above: 3, upTo: 6, minConstellation: 6, onlyShot: true },
    ],
  }],
  Lyney: [{ talent: 'skill', labels: ['Skill DMG'], kitTalent: 'skill', key: 'Skill DMG Bonus', unit: 'Prop Surplus', max: 5 }],
  'Shikanoin Heizou': [{ talent: 'skill', labels: ['Skill DMG'], kitTalent: 'skill', key: 'Declension DMG Bonus', fullKey: 'Conviction DMG Bonus', unit: 'Declension', max: 4 }],
  'Raiden Shogun': [
    { talent: 'burst', labels: ['Musou no Hitotachi Base DMG'], kitTalent: 'burst', key: 'Resolve Bonus', unit: 'Resolve', max: 60, times: 1 },
    { talent: 'burst', labels: ['1-Hit DMG','2-Hit DMG','3-Hit DMG','5-Hit DMG','Plunge DMG','Low/High Plunge DMG'], kitTalent: 'burst', key: 'Resolve Bonus', part: 1, unit: 'Resolve', max: 60, times: 1 },
    { talent: 'burst', labels: ['4-Hit DMG','Charged Attack DMG'], kitTalent: 'burst', key: 'Resolve Bonus', part: 1, unit: 'Resolve', max: 60, times: 2 },
  ],
  Skirk: [
    { talent: 'burst', labels: ['Slash DMG'], kitTalent: 'burst', key: "Serpent's Subtlety Bonus", unit: "Serpent's Subtlety acima de 50", max: 12, maxBy: { constellation: 2, max: 22 }, times: 5 },
    { talent: 'burst', labels: ['Final Slash DMG'], kitTalent: 'burst', key: "Serpent's Subtlety Bonus", unit: "Serpent's Subtlety acima de 50", max: 12, maxBy: { constellation: 2, max: 22 } },
  ],
  Mavuika: [
    { talent: 'burst', labels: ['Skill DMG'], kitTalent: 'burst', key: 'Sunfell Slice DMG Bonus', unit: 'Espírito Lutador', max: 200 },
    {
      talent: 'skill',
      labels: ['Flamestrider Normal Attack 1-Hit DMG', 'Flamestrider Normal Attack 2-Hit DMG', 'Flamestrider Normal Attack 3-Hit DMG', 'Flamestrider Normal Attack 4-Hit DMG', 'Flamestrider Normal Attack 5-Hit DMG'],
      kitTalent: 'burst', key: 'Flamestrider Normal Attack DMG Bonus', unit: 'Espírito Lutador', max: 200, cadinho: 7,
    },
    { talent: 'skill', labels: ['Flamestrider Charged Attack Cyclic DMG', 'Flamestrider Charged Attack Final DMG'], kitTalent: 'burst', key: 'Flamestrider Charged Attack DMG Bonus', unit: 'Espírito Lutador', max: 200, cadinho: 7 },
  ],
};
