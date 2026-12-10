/** As "regras do cálculo" do Ranking, tiradas dos próprios times escolhidos (nada fixo: se um time foge do padrão, a imagem diz). */
import type { Character, Weapon } from '../../data/schema';
import type { RotationProject } from '../../engine';
import { norm } from '../good/goodImport';

/** "C0" ou, quando os times diferem, "C0–C2". */
const range = (values: number[], prefix = '') => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? `${prefix}${min}` : `${prefix}${min}–${prefix}${max}`;
};

export function rankingRules(projects: readonly RotationProject[], characters: readonly Character[], weapons: readonly Weapon[]): string[] {
  const members = projects.flatMap((p) => p.members.map((m) => ({ ...m, level: m.level ?? p.config.characterLevel })));
  if (!members.length) return [];
  type Member = (typeof members)[number];
  const byRarity = (rarityOf: (m: Member) => number | undefined, value: (m: Member) => number, prefix: string) =>
    [5, 4, 3]
      .flatMap((r) => {
        const values = members.filter((m) => rarityOf(m) === r).map(value);
        return values.length ? [`${r}★ ${range(values, prefix)}`] : [];
      })
      .join(' · ');
  const cons = byRarity((m) => characters.find((c) => c.name === m.character)?.rarity, (m) => m.constellation ?? 0, 'C');
  const refs = byRarity((m) => weapons.find((w) => norm(w.name) === norm(m.weapon))?.rarity, (m) => m.refinement ?? 1, 'R');
  const talents = members.flatMap((m) => [m.talents.normal, m.talents.skill, m.talents.burst]);
  const real = members.filter((m) => m.pieces?.length).length;
  const kqm = members.every((m) => !m.pieces?.length && !m.noArtifacts && !m.manualRolls && m.totalRolls === undefined);
  return [
    cons,
    refs && `Arma ${refs}`,
    Math.min(...talents) === Math.max(...talents) ? `Talentos no nível ${talents[0]}` : `Talentos nos níveis ${range(talents)}`,
    kqm ? 'Subs no padrão KQM' : real === members.length ? 'Artefatos reais do inventário' : 'Subs de cada build',
    `Nv ${range(members.map((m) => m.level))} vs inimigo ${range(projects.map((p) => p.config.enemyLevel))}`,
    'Rotação de cada time no Astralys',
  ].filter(Boolean);
}
