/**
 * Cura e escudo do kit, como o Genshin Optimizer calcula (só na aba Talentos; a rotação não os soma):
 * cura = (stat × talento + fixo) × (1 + Bônus de Cura); escudo = (stat × talento + fixo) × (1 + Força do Escudo).
 * Números em `effects/support.json` (gerado da extração do GO). Bônus que dependem de condição não entram.
 */
import support from '../../effects/support.json';
import { ascensionAt } from '../../data/levels';
import { MAIN_STAT_VALUES, mainStatOf, resonanceEffects, type MemberInput, type MemberRef } from '../../engine';

type PerLevel = number | number[];
interface Variant { c: number; a: number; atk?: PerLevel; hp?: PerLevel; def?: PerLevel; em?: PerLevel; flat?: PerLevel; cap?: { stat: string; at: number } }
interface Entry {
  id: string;
  kind: string;
  name: string;
  /** Onde aparece: `normal`, `skill`, `burst`, `p1`…`p3` ou `const1`…`const6`. */
  from: string;
  talent?: string;
  minConstellation?: number;
  minAscension?: number;
  conditional?: boolean;
  variants: Variant[];
  note?: string;
}

export interface SupportBonus { name: string; value: number }
export interface SupportRow { id: string; from: string; kind: 'heal' | 'shield'; name: string; value: number; note?: string }
export interface Support { rows: SupportRow[]; heal: SupportBonus[]; shield: SupportBonus[] }

/** Conjuntos de 2 peças e armas com Bônus de Cura ou Força do Escudo o tempo todo (por refinamento). */
const SET_HEAL: Record<string, number> = { 'Maiden Beloved': 0.15, 'Ocean-Hued Clam': 0.15, 'Song of Days Past': 0.15 };
const SET_SHIELD: Record<string, number> = { 'Retracing Bolide': 0.35 };
const WEAPON_HEAL: Record<string, number[]> = { 'Everlasting Moonglow': [0.1, 0.125, 0.15, 0.175, 0.2], 'Hymn of the Maelstrom': [0.04, 0.05, 0.06, 0.07, 0.08] };
const SHIELD_WEAPON = [0.2, 0.25, 0.3, 0.35, 0.4];
const WEAPON_SHIELD: Record<string, number[]> = { 'Memory of Dust': SHIELD_WEAPON, 'Summit Shaper': SHIELD_WEAPON, 'The Unforged': SHIELD_WEAPON, 'Vortex Vanquisher': SHIELD_WEAPON };

function bonuses(member: MemberInput, ref: MemberRef, team: MemberInput[], off: readonly string[]): { heal: SupportBonus[]; shield: SupportBonus[] } {
  const heal: SupportBonus[] = [];
  const shield: SupportBonus[] = [];
  const add = (list: SupportBonus[], name: string, value: number | undefined) => value && list.push({ name, value });
  const name = member.character.name;
  const ascension = ascensionAt(member.level ?? 90);
  if (member.character.ascension?.stat === 'Healing') add(heal, 'Ascensão', member.character.ascension.value);
  if (ref.pieces?.length) {
    const circlet = ref.pieces.find((p) => p.slotKey === 'circlet' && p.mainStatKey === 'heal_');
    if (circlet) add(heal, 'Tiara', mainStatOf(circlet).value);
  } else if (!ref.noArtifacts && member.artifacts.circlet === 'Healing') {
    add(heal, 'Tiara', MAIN_STAT_VALUES.circlet.Healing[member.artifacts.rarity.circlet === 5 ? 0 : 1]);
  }
  for (const set of [member.primarySet?.name, member.secondarySet?.name]) {
    if (!set) continue;
    add(heal, `${set} (2 peças)`, SET_HEAL[set]);
    add(shield, `${set} (2 peças)`, SET_SHIELD[set]);
  }
  const refinement = Math.min(5, Math.max(1, member.refinement ?? 1)) - 1;
  add(heal, member.weapon.name, WEAPON_HEAL[member.weapon.name]?.[refinement]);
  add(shield, member.weapon.name, WEAPON_SHIELD[member.weapon.name]?.[refinement]);
  if (name === 'Sangonomiya Kokomi') add(heal, 'Estratégia Impecável', 0.25);
  if (name === 'Charlotte' && ascension >= 4) add(heal, 'Passiva A4 (Fontaine no time)', 0.05 * (team.filter((m) => support.fontaine.includes(m.character.name)).length - 1));
  if (resonanceEffects(team).some((r) => r.element === 'Geo') && !off.includes('resonance-geo')) add(shield, 'Ressonância Geo', 0.15);
  return { heal, shield };
}

export function supportOf(args: { member: MemberInput; ref: MemberRef; team: MemberInput[]; stats: { atk: number; hp: number; def: number; em: number }; disabled?: readonly string[] }): Support {
  const { member, ref, team, stats } = args;
  const bonus = bonuses(member, ref, team, args.disabled ?? []);
  const total = { heal: bonus.heal.reduce((s, b) => s + b.value, 0), shield: bonus.shield.reduce((s, b) => s + b.value, 0) };
  const constellation = member.constellation ?? 0;
  const ascension = ascensionAt(member.level ?? 90);
  const list = (support.characters as unknown as Record<string, Entry[]>)[member.character.name] ?? [];
  const rows = list.flatMap((e): SupportRow[] => {
    if (constellation < (e.minConstellation ?? 0) || ascension < (e.minAscension ?? 0)) return [];
    const best = (key: 'c' | 'a', have: number) => Math.max(...e.variants.map((v) => v[key]).filter((n) => n <= have), -1);
    const c = best('c', constellation);
    const a = best('a', ascension);
    const v = e.variants.find((x) => x.c === c && x.a === a) ?? e.variants[0];
    const level = e.talent ? member.talents[e.talent as 'normal' | 'skill' | 'burst'] : 1;
    const at = (x: PerLevel | undefined) => (Array.isArray(x) ? x[Math.min(15, Math.max(1, Math.round(level))) - 1] : x ?? 0);
    const em = v.cap?.stat === 'em' ? Math.min(stats.em, v.cap.at) : stats.em;
    const base = at(v.atk) * stats.atk + at(v.hp) * stats.hp + at(v.def) * stats.def + at(v.em) * em + at(v.flat);
    const kind = e.kind === 'shield' ? 'shield' : 'heal';
    const note = [e.note, e.conditional ? 'Sem os bônus que dependem de condição ou do time.' : ''].filter(Boolean).join(' ');
    return [{ id: e.id, from: e.from, kind, name: e.name, value: base * (1 + total[kind]), ...(note ? { note } : {}) }];
  });
  return { rows, ...bonus };
}

/** Nomes usados nas tabelas acima: o teste confere se ainda existem nos dados. */
export const SUPPORT_WEAPONS = [...Object.keys(WEAPON_HEAL), ...Object.keys(WEAPON_SHIELD)];
export const SUPPORT_SETS = [...Object.keys(SET_HEAL), ...Object.keys(SET_SHIELD)];