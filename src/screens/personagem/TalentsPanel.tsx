/**
 * Aba Talentos e constelações (guia visual v2): coluna da constelação (mapa de estrelas + C1 a C6), três talentos com os
 * golpes em grupos e três passivas. As condições (checkbox + valor + efeitos) são os buffs curados do personagem:
 * ligar ou desligar muda o cálculo do time inteiro na hora.
 */
import { StackInput } from './StackInput';
import { useDamageView } from '../../features/character/damageView';
import { useEffect, useMemo, useState } from 'react';
import type { ProjectView } from '../../app/ProjectContext';
import { Button } from '../../design/Button';
import { elementColor } from '../../design/elements';
import { DamageLegend, FamilyBadge, damageColor } from '../../design/damageFamily';
import { Segmented, StarIcon } from '../../design/primitives';
import type { CharacterBuff, CharacterInfo } from '../../effects/schema';
import { KIT_INFUSIONS, MAX_BASE_TALENT, assembleTeam, characterBuffDelta, scaleBuffStacks, stacksOf } from '../../engine';
import type { MemberRef, ReactionChoice } from '../../engine';
import { REACTION_LABEL, characterReactions, memberBuffCards, reactionOptions, type MoveLine } from '../../features/character/characterModel';
import { buffHome, conditionIds, paramRows, shredRows, skillIconUrl, splitChip, useTalents, type CharacterTalents, type TalentText } from '../../features/character/talents';
import { supportOf, type SupportRow } from '../../features/character/support';
import { useRotationStore } from '../../features/rotation/store';
import { deltaChips } from '../../features/team/teamModel';
import { formatDecimal, formatHits, formatInt } from '../../ui/format';
import { useDamageGroups } from './MainColumn';
import '../talentos.css';

type Crit = 'noCrit' | 'avg' | 'crit';
const CRIT_OPTIONS: { value: Crit; label: string }[] = [{ value: 'noCrit', label: 'Não crítico' }, { value: 'avg', label: 'Médio' }, { value: 'crit', label: 'Crítico' }];
const INFUSIONS = ['Pyro', 'Hydro', 'Electro', 'Cryo', 'Anemo', 'Geo', 'Dendro'] as const;
/** Personagens com dois Supremos diferentes (o especial troca o normal por um tempo): o segundo ganha grupo próprio. */
const BURST_FORMS: Record<string, { base: string; title: string; match: RegExp }> = {
  Flins: { base: 'Ritual Antigo: Visita Noturna', title: 'Sinfonia Trovejante (Supremo especial, após a Lança Tempestuosa)', match: /Thunderous Symphony/ },
};

const TALENT_TYPE = { normal: 'Ataque normal', skill: 'Habilidade elemental', burst: 'Supremo' } as const;
const UNLOCK: Record<string, string> = { p1: 'Ascensão 1', p2: 'Ascensão 4' };
/** Pontos do mapa de estrelas (viewBox 250 × 120) e a ramificação final. */
const NODES: [number, number][] = [[22, 96], [66, 58], [114, 74], [150, 26], [200, 42], [228, 100]];

export function Icon({ name, color }: { name: string; color?: string }) {
  const [failed, setFailed] = useState(false);
  return name && !failed ? <img src={skillIconUrl(name)} decoding="async" width={128} height={128} alt="" loading="lazy" crossOrigin="anonymous" onError={() => setFailed(true)} style={color ? { borderColor: color } : undefined} /> : <StarIcon size={20} color={color} />;
}

/** Título de seção do texto do jogo: linha curta, sem ponto final. */
const isHeading = (line: string) => line.length <= 44 && !/[.!?:]$/.test(line.trim());

/** Texto completo do jogo em parágrafos, com os títulos de seção em destaque. */
function FullText({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim());
  return (
    <div className="tl-full">
      {lines.map((l, i) => (l ? (isHeading(l) && i > 0 ? <h3 key={i}>{l}</h3> : <p key={i}>{l}</p>) : null))}
      {lines.some((l) => /(\.\.\.|…)$/.test(l)) && <p className="tl-cut">Os trechos que terminam em "..." já vêm cortados do Lunaris; o Astralys não tem a continuação.</p>}
    </div>
  );
}

/** Descrição (até 8 linhas; 5 nas constelações); "ver tudo" só aparece quando o texto não cabe e abre o texto completo, com rolagem. */
export function OneLine({ title, text, limit = 360 }: { title: string; text: string; limit?: number }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  // A prévia leva só as frases (sem os títulos de seção, que no texto corrido ficariam colados na frase seguinte).
  const flat = text.split('\n').map((l) => l.trim()).filter((l) => l && !isHeading(l)).join(' ') || text.replace(/\s*\n+\s*/g, ' ');
  return (
    <div className="tl-desc">
      <p>{flat}</p>
      {flat.length > limit && <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>ver tudo</Button>}
      {open && (
        <div className="dz-modal" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="dz-dialog wide tl-dialog" role="dialog" aria-modal="true" aria-label={title}>
            <header>
              <h2 className="h2">{title}</h2>
              <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>Fechar</Button>
            </header>
            <FullText text={text} />
          </div>
        </div>
      )}
    </div>
  );
}

export function Stepper({ label, value, text, onDec, onInc, decOff, incOff }: { label: string; value: number; text: string; onDec: () => void; onInc: () => void; decOff?: boolean; incOff?: boolean }) {
  return (
    <div className="step" role="group" aria-label={label} data-value={value}>
      <button type="button" aria-label={`Diminuir: ${label}`} onClick={onDec} disabled={decOff}>−</button>
      <span className="num">{text}</span>
      <button type="button" aria-label={`Aumentar: ${label}`} onClick={onInc} disabled={incOff}>+</button>
    </div>
  );
}

function ratio(rows: { name: string; value: string }[]) {
  return rows;
}

interface CondProps {
  /** Teto de acúmulos que o time permite (`stackPerMate`). */
  cap?: number;
  buff: CharacterBuff;
  index: number;
  constellation: number;
  disabled: string[];
  chips: string[];
  /** O buff já com time, nível e stacks (para o valor da redução de RES/DEF). */
  now?: CharacterBuff;
  onToggle: (ids: string[], enabled: boolean) => void;
  /** Stacks escolhidos (undefined = o máximo) e como mudar, se o buff tem stacks. */
  chosen?: number;
  onStacks?: (n: number) => void;
  /** Stats finais do dono (para mostrar quanto vale o dano fixo na build atual). */
  stats?: { atk: number; hp: number; def: number; em: number };
  /** Fator do nível do talento nos buffs que crescem com ele (`level`). */
  scale?: number;
}

const FLAT_STAT = { ATK: ['atk', 'do ATK'], HP: ['hp', 'do HP'], DEF: ['def', 'da DEF'], EM: ['em', 'da Proficiência'], BaseATK: ['atk', 'do ATK base'] } as const;

/** Linhas do dano fixo do buff: "120% do ATK" e, com os stats do dono, o valor por golpe na build atual. */
function flatRows(buff: CharacterBuff, stats?: CondProps['stats'], scale = 1): { name: string; value: string }[] {
  return (buff.flat ?? []).map((raw) => {
    const f = { ...raw, perPoint: raw.perPoint * scale };
    const [key, of] = FLAT_STAT[f.sourceStat];
    const base = `${formatDecimal(f.perPoint * 100, 1).replace(/,0$/, '')}% ${of}`;
    const now = stats && f.sourceStat !== 'BaseATK' ? Math.min(f.perPoint * stats[key], f.capPerHit ?? Infinity) : undefined;
    return { name: f.name, value: now === undefined ? base : `${base} ≈ ${formatInt(now)}` };
  });
}

/** Condição: caixa dourada com o checkbox, o texto, o valor em destaque e os efeitos que ela dá. */
function Condition({ buff, now, index, constellation, disabled, chips, onToggle, chosen, onStacks, stats, scale = 1, cap }: CondProps) {
  const ids = conditionIds(index, buff);
  const locked = buff.minConstellation > constellation;
  const active = !locked && !ids.some((id) => disabled.includes(id));
  const fallback = buff.stats ? deltaChips(characterBuffDelta(scaleBuffStacks(buff, chosen).stats, !!buff.forElements)) : [];
  const n = stacksOf(buff, chosen);
  const mult = buff.moveMult ? [{ name: 'dano base dos golpes afetados', value: `×${formatDecimal(1 + scaleBuffStacks(buff, chosen).moveMult!.extra * scale, 2)}` }] : [];
  const rows = ratio([...(chips.length ? chips : fallback).map(splitChip), ...mult, ...flatRows(buff, stats, scale), ...shredRows(buff, now)]);
  return (
    <div className="tl-cond" data-active={active} data-locked={locked}>
      <label>
        <input type="checkbox" checked={active} disabled={locked} onChange={(e) => onToggle(ids, e.target.checked)} aria-label={buff.label} />
        <span className="txt" title={buff.note}>{buff.label}{locked ? ` · libera na C${buff.minConstellation}` : buff.timed ? '' : ' · sempre'}</span>
        {rows[0] && <span className="dz-badge gold num">{rows[0].value || rows[0].name}</span>}
      </label>
      {buff.stacks && onStacks && !(buff.stacks.decayRest && buff.decay?.noDecayFrom !== undefined && constellation >= buff.decay.noDecayFrom) && (
        <div className="tl-stacks" role="group" aria-label={`Quantidade de ${buff.stacks.unit ?? 'stacks'} de ${buff.label}`}>
          <span>{buff.stacks.unit ?? 'Stacks'}</span>
          <StackInput value={n} max={cap ?? buff.stacks.max} step={buff.stacks.step} disabled={locked} label={`${buff.stacks.unit ?? 'Stacks'} de ${buff.label}`} onChange={onStacks} />
        </div>
      )}
      <div className="rows">
        {rows.map((r) => (
          <div className="r" key={r.name + r.value}><span className="k">{r.name}</span><span className="v num">{r.value}</span></div>
        ))}
        {rows.length === 0 && <div className="r"><span className="k">{buff.convert ? 'Calculado a partir dos stats dele' : 'Efeito sem número fixo'}</span></div>}
      </div>
    </div>
  );
}

function KitLegend() {
  return (
    <span className="kit-legend" role="group" aria-label="Legenda dos números do kit">
      <span className="dz-badge gold">no cálculo</span>
      <span className="dz-badge">só informativo</span>
      <span className="dz-badge warn">pendente</span>
    </span>
  );
}

function InfoRows({ list }: { list: CharacterInfo[] }) {
  if (!list.length) return null;
  return (
    <div className="rows">
      {list.map((i) => (
        <div className="r" key={i.label + i.text}><span className="k">{i.label} <span className="dz-badge">só informativo</span></span><span className="v">{i.text}</span></div>
      ))}
    </div>
  );
}

/** Cura e escudo do talento, passiva ou constelação, já com o Bônus de Cura e a Força do Escudo da build. */
function SupportRows({ list }: { list: SupportRow[] }) {
  if (!list.length) return null;
  return (
    <div className="grp tl-support" role="group" aria-label="Cura e escudo">
      <div className="gh">Cura e escudo</div>
      {list.map((r) => (
        <div className="r" key={r.id} data-kind={r.kind} title={r.note}>
          <span className="k">{r.name}{r.note ? ' *' : ''}</span>
          <span className="v num">{formatInt(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function TalentsPanel({ v, index }: { v: ProjectView; index: number }) {
  const setSourceEnabled = useRotationStore((s) => s.setSourceEnabled);
  const setCondition = useRotationStore((s) => s.setCondition);
  const updateMember = useRotationStore((s) => s.updateMember);
  const setMemberPoints = useRotationStore((s) => s.setMemberPoints);
  const ref: MemberRef = v.project.members[index];
  const member = v.resolved.team.members[index];
  const character = member.character;
  const constellation = ref.constellation ?? 0;
  const eff = v.resolved.team.members[index].talents;
  const { crit, setCrit, reaction, setReaction } = useDamageView(v.id, ref.character);
  const teamElements = v.resolved.team.members.map((m) => m.character.element);
  const options = reactionOptions(character.element, teamElements);
  const activeReaction = options.includes(reaction) ? reaction : 'none';
  const groups = useDamageGroups(v, index, activeReaction);
  const color = elementColor(character.element);
  const tl: CharacterTalents | undefined = useTalents(character.id).data ?? undefined;
  const effects = v.data.effects.characters.find((c) => c.character === ref.character);
  const buffs = effects?.buffs ?? [];
  const notes = effects?.notes ?? [];
  const infoOf = (src: string) => (effects?.infos ?? []).filter((i) => i.src === src);
  const disabled = v.project.disabled;
  const cards = useMemo(() => memberBuffCards(v.project, v.resolved, v.bundle, index), [v.project, v.resolved, v.bundle, index]);
  const chipsOf = (b: CharacterBuff) => cards.find((c) => c.id === `cbuff-${index}-${b.id}` || c.id === `m${index}:cbuff-${b.id}`)?.chips ?? [];
  const assembly = useMemo(() => assembleTeam(v.resolved.team), [v.resolved.team]);
  const reactions = characterReactions({
    element: character.element,
    teamElements,
    em: v.bundle.memberStats[index].em,
    characterLevel: member.level ?? v.resolved.team.config.characterLevel,
    enemy: { level: v.resolved.team.config.enemyLevel, res: assembly.enemyRes, defRed: assembly.enemyDefRed, defIgnore: v.resolved.team.config.enemyDefIgnore },
    ampCoefficient: v.resolved.ampCoefficient,
    reactionBonus: v.bundle.memberStats[index].reactionBonus,
  });
  const infusable = character.weapon !== 'Catalyst' && character.weapon !== 'Bow' && v.resolved.team.config.elementMode === 'kit';
  const kitInfusion = KIT_INFUSIONS[ref.character];

  // Masque of the Red Death da Arlecchino: ligar o bônus liga a infusão Pyro junto, e sem a infusão o bônus fica desligado (os dois valem juntos no jogo).
  const masque = ref.character === 'Arlecchino' ? buffs.find((b) => b.id === 'normal') : undefined;
  const masqueId = masque ? conditionIds(index, masque)[0] : undefined;
  // O que depende do Masque (C1) liga e desliga junto com ele.
  const masqueExtra = masque ? buffs.filter((b) => b.stacks?.of === masque.id).flatMap((b) => conditionIds(index, b)) : [];
  const masqueOff = !!masqueId && !disabled.includes(masqueId) && ref.normalInfusion !== 'Pyro';
  useEffect(() => {
    if (masqueOff && masqueId) setSourceEnabled(masqueId, false);
  }, [masqueOff, masqueId, setSourceEnabled]);

  const support = supportOf({ member, ref, team: v.resolved.team.members, stats: v.bundle.memberStats[index], disabled });
  const supportFrom = (from: string) => support.rows.filter((r) => r.from === from);
  const bonusLines = ([['heal', 'Bônus de Cura'], ['shield', 'Força do Escudo']] as const).flatMap(([kind, label]) => {
    if (!support.rows.some((r) => r.kind === kind)) return [];
    const list = support[kind];
    return [{ label, total: list.reduce((s, b) => s + b.value, 0), detail: list.map((b) => `${b.name}: +${formatDecimal(b.value * 100, 1)}%`).join(' · ') || 'Nenhum bônus fixo nesta build' }];
  });

  if (!tl) return <p className="note" role="status">Carregando os textos dos talentos…</p>;

  const conds = (pred: (b: CharacterBuff) => boolean) =>
    buffs.filter(pred).map((b) => { const cap = b.team?.stackPerMate && teamElements.filter((e, i) => i !== index && b.team!.stackPerMate!.includes(e)).length; const picked = ref.stacks?.[b.stacks?.of ?? b.id]; const toggle = (ids: string[], on: boolean) => setCondition(ids, on, []); return <Condition key={b.id} now={member.characterEffect?.buffs.find((x) => x.id === b.id)} cap={cap === undefined ? undefined : Math.min(cap, b.stacks?.max ?? cap)} buff={b} index={index} constellation={constellation} disabled={disabled} chips={chipsOf(b)} stats={v.bundle.memberStats[index]} scale={b.level ? b.level.table[eff[b.level.talent] - 1] ?? 1 : 1} onToggle={b === masque ? (ids, on) => { updateMember(index, { normalInfusion: on ? 'Pyro' : undefined }); toggle([...ids, ...masqueExtra], on); } : toggle} chosen={cap === undefined ? picked : Math.min(stacksOf(b, picked), cap)} onStacks={(n) => updateMember(index, { stacks: { ...ref.stacks, [b.stacks?.of ?? b.id]: n } })} />; });
  const noteOf = (src: string) => notes.find((n) => n.src === src);
  const valueOf = (l: MoveLine) => formatHits(l[crit], l.result.hitShare);
  const rowsOf = (lines: MoveLine[]) => lines.map((l) => ({ key: l.id, name: l.name, value: valueOf(l), tone: damageColor(l.element, l.special), special: l.special }));
  const setTalent = (k: 'normal' | 'skill' | 'burst', d: number) => updateMember(index, { talents: { ...ref.talents, [k]: Math.max(1, Math.min(MAX_BASE_TALENT, ref.talents[k] + d)) } });
  const setCons = (n: number) => updateMember(index, { constellation: Math.max(0, Math.min(6, n)) || undefined });

  type Group = { title: string; rows: { key: string; name: string; value: string; tone?: string; special?: string }[] };
  const groupsOf = (talent: 'normal' | 'skill' | 'burst'): Group[] => {
    const lines = groups.find((g) => g.talent === talent)?.lines ?? [];
    const by = (types: string[]) => lines.filter((l) => types.includes(l.hitType));
    const out: Group[] = [];
    if (talent === 'normal') {
      out.push({ title: 'Ataque normal', rows: rowsOf(by(['normal'])) }, { title: 'Ataque carregado', rows: rowsOf(by(['charged'])) }, { title: 'Ataque imersivo', rows: rowsOf(by(['plunge'])) });
    } else {
      const basics = by(['normal', 'charged', 'plunge']);
      const extras = lines.filter((l) => l.id.includes(':proc:'));
      const rest = lines.filter((l) => !basics.includes(l) && !extras.includes(l));
      const form = talent === 'burst' ? BURST_FORMS[character.name] : undefined;
      const special = form ? rest.filter((l) => form.match.test(l.id)) : [];
      const main = rest.filter((l) => !special.includes(l));
      out.push({ title: form ? form.base : talent === 'skill' ? 'Habilidade' : 'Supremo', rows: rowsOf(main) });
      if (form && special.length) out.push({ title: form.title, rows: rowsOf(special) });
      if (basics.length) out.push({ title: 'Golpes de ataque normal neste modo', rows: rowsOf(basics) });
      if (extras.length) out.push({ title: 'Golpes de passivas e constelações', rows: rowsOf(extras) });
    }
    return out.filter((g) => g.rows.length > 0);
  };

  // Recurso dos golpes com bônus por ponto (como a condição do GO no cartão do talento).
  const pointMoves = member.characterEffect?.pointMoves ?? [];
  const point = pointMoves.find((p) => !p.cadinho);
  const points = point ? Math.min(point.max, ref.points ?? point.max) : 0;
  const takesPoints = (m: { talent: string; label: string }) => pointMoves.some((p) => !p.cadinho && p.talent === m.talent && p.labels.includes(m.label));
  const otherPoints = v.project.actions.filter((a) => a.member === index && takesPoints(a.move) && (a.points ?? 0) !== points).length;
  const pickPoints = (n: number) => setMemberPoints(index, n, takesPoints);
  // Segunda escolha (Navia): quantos dos tiros que saem acertam o alvo.
  const fired = point?.shots?.fired[points];
  const shots = fired ? Math.min(fired, ref.shots ?? fired) : 0;
  const pickShots = (n: number) => setMemberPoints(index, Math.max(1, n), (m) => m.talent === point!.talent && m.label === point!.shots!.label, 'shots');

  const talentCard = (t: CharacterTalents['skills'][number]) => {
    const k = t.talent;
    const level = eff[k];
    const params = paramRows(t.params, level);
    const mine = conds((b) => { const h = buffHome(b.id); return h.kind === 'talent' && h.talent === k; });
    const tone = k === 'normal' ? { bg: '#1e2a5a', fg: '#b9c6ff', ring: '#3a4680' } : k === 'skill' ? { bg: '#173a48', fg: '#a8ddeb', ring: color } : { bg: '#3a3016', fg: '#f1c96b', ring: '#6b5524' };
    return (
      <article className="tl-card" key={k} aria-label={t.name}>
        <header>
          <span className="ico"><Icon name={t.icon} color={tone.ring} /></span>
          <span className="who">
            <b>{t.name}</b>
            <span className="dz-badge" style={{ background: tone.bg, color: tone.fg }}>{TALENT_TYPE[k]}</span>
          </span>
          <Stepper label={`Nível de ${TALENT_TYPE[k]}`} value={ref.talents[k]} text={`Nv ${level}`} onDec={() => setTalent(k, -1)} onInc={() => setTalent(k, 1)} decOff={ref.talents[k] <= 1} incOff={ref.talents[k] >= MAX_BASE_TALENT} />
        </header>
        <OneLine title={t.name} text={t.description} />
        <div className="body">
          {groupsOf(k).map((g) => (
            <div className="grp" key={g.title}>
              <div className="gh">{g.title}</div>
              {g.rows.map((r) => (
                <div className="r" key={r.key}><span className="k" style={r.tone ? { color: r.tone } : undefined}>{r.name} <FamilyBadge special={r.special} /></span><span className="v num">{r.value}</span></div>
              ))}
            </div>
          ))}
          {params.length > 0 && (
            <div className="grp">
              <div className="gh">Duração e limites</div>
              {params.map((p) => <div className="r" key={p.label}><span className="k">{p.label}</span><span className="v num">{p.value}</span></div>)}
            </div>
          )}
          <SupportRows list={supportFrom(k)} />
          {point?.talent === k && (
            <div className="tl-cond" data-active={points > 0}>
              <div className="tl-stacks" role="group" aria-label={point.unit}>
                <span>{point.unit}</span>
                <StackInput value={points} max={point.max} label={point.unit} onChange={pickPoints} />
              </div>
              {fired && (
                <div className="tl-stacks" role="group" aria-label="Tiros que acertam">
                  <span>Tiros que acertam (saem {fired})</span>
                  <StackInput value={shots} max={fired} label="Tiros que acertam" onChange={pickShots} />
                </div>
              )}
              {otherPoints > 0 && (
                <div className="rows">
                  <div className="r"><span className="k">{otherPoints === 1 ? '1 golpe da rotação usa outro valor' : `${otherPoints} golpes da rotação usam outro valor`}</span><Button variant="secondary" size="sm" onClick={() => pickPoints(points)}>Aplicar {points}</Button></div>
                </div>
              )}
            </div>
          )}
          {mine}
        </div>
      </article>
    );
  };

  const passiveCard = (title: string, list: CharacterTalents['passives']) => (
    <article className="tl-card passive" key={title} aria-label={title}>
      {list.map((p, i) => {
        const mine = conds((b) => { const h = buffHome(b.id); return h.kind === 'passive' && h.id === p.id; });
        const note = noteOf(p.id);
        return (
          <section key={p.id} className="pas">
            <header>
              <span className="ico round"><Icon name={p.icon} color="#a8ddeb" /></span>
              <span className="who">
                <b>{p.name}</b>
                <span className="dz-badge" style={{ background: '#1e3324', color: '#b5e3a3' }}>{UNLOCK[p.id] ?? 'Talento passivo'}</span>
              </span>
            </header>
            <OneLine title={p.name} text={p.description} />
            <div className="body">
              {mine}
              <SupportRows list={supportFrom(p.id)} />
              <InfoRows list={infoOf(p.id)} />
              {mine.length === 0 && supportFrom(p.id).length === 0 && <span className="empty">{note?.kind === 'utility' ? `Sem efeito no dano: ${note.note}` : note ? `Pendente: ${note.note}` : 'Pendente: sem número cadastrado para este time.'}</span>}
            </div>
            {i < list.length - 1 && <hr />}
          </section>
        );
      })}
    </article>
  );

  const passives = tl.passives;
  const third = passives.filter((p) => p.id !== 'p1' && p.id !== 'p2');
  const a1 = passives.find((p) => p.id === 'p1');
  const a4 = passives.find((p) => p.id === 'p2');

  return (
    <div className="tl" style={{ ['--e' as string]: color }}>
      <div className="tl-bar">
        <DamageLegend />
        <KitLegend />
        <span className="grow" />
        <Segmented label="Crítico" value={crit} options={CRIT_OPTIONS} onChange={setCrit} />
        <Segmented label="Reação da tabela de dano" value={activeReaction} options={options.map((o) => ({ value: o, label: REACTION_LABEL[o] }))} onChange={setReaction} />
      </div>

      <section className="tl-reacts" aria-label={`Reações de ${ref.character}`}>
        <span className="lb"><StarIcon /> Reações de {ref.character}</span>
        {reactions.length === 0 && <span className="muted small">Nenhuma reação com os elementos deste time.</span>}
        {reactions.map((r) => (
          <span key={r.id} className="x"><span style={{ color }}>{r.name}</span><b className="num">{r.value.type === 'mult' ? `×${formatDecimal(r.value.amount, 2)}` : formatInt(r.value.amount)}</b></span>
        ))}
      </section>

      {infusable && (
        <section className="tl-infusion" aria-label="Infusão dos ataques normais">
          <div>
            <b>Infusão dos ataques normais</b>
            <p>
              {ref.character} usa {character.weapon === 'Sword' ? 'espada' : character.weapon === 'Claymore' ? 'montante' : 'lança'}: ataque normal, carregado e de queda são <b>Físicos</b>, a não ser com infusão.
              {kitInfusion && <> No jogo: {kitInfusion.element} {kitInfusion.when}.</>}
            </p>
          </div>
          <div className="dz-seg" role="group" aria-label="Elemento da infusão">
            <button type="button" aria-pressed={!ref.normalInfusion} onClick={() => updateMember(index, { normalInfusion: undefined })}>Nenhuma</button>
            {INFUSIONS.map((e) => (
              <button key={e} type="button" aria-pressed={ref.normalInfusion === e} onClick={() => updateMember(index, { normalInfusion: e })} style={{ ['--c' as string]: elementColor(e) }}>{e}</button>
            ))}
          </div>
          {kitInfusion && ref.normalInfusion !== kitInfusion.element && (
            <Button variant="secondary" size="sm" onClick={() => updateMember(index, { normalInfusion: kitInfusion.element as NonNullable<MemberRef['normalInfusion']> })}>Ligar a infusão do kit ({kitInfusion.element})</Button>
          )}
        </section>
      )}

      {bonusLines.length > 0 && (
        <section className="tl-reacts" aria-label={`Cura e escudo de ${ref.character}`}>
          <span className="lb"><StarIcon /> Cura e escudo</span>
          {bonusLines.map((b) => (
            <span key={b.label} className="x" title={b.detail}><span>{b.label}</span><b className="num">+{formatDecimal(b.total * 100, 1)}%</b></span>
          ))}
          <span className="muted small">Só aparecem aqui; a rotação não soma cura nem escudo. Linhas com * têm uma observação.</span>
        </section>
      )}

      <section className="tl-grid">
        <aside className="tl-card cons" aria-label="Constelação">
          <header className="bar">
            <StarIcon />
            <h2 className="h2">Constelação</h2>
            <Stepper label="Constelação" value={constellation} text={`C${constellation}`} onDec={() => setCons(constellation - 1)} onInc={() => setCons(constellation + 1)} decOff={constellation <= 0} incOff={constellation >= 6} />
          </header>
          <svg viewBox="0 0 250 120" role="group" aria-label={`Constelação de ${ref.character}, C${constellation}`}>
            <g fill="none" strokeWidth="1.3">
              {NODES.slice(1).map((n, i) => <line key={i} x1={NODES[i][0]} y1={NODES[i][1]} x2={n[0]} y2={n[1]} stroke={i + 2 <= constellation ? 'var(--gold)' : '#2e3a70'} />)}
              <line x1="114" y1="74" x2="140" y2="108" stroke="#2e3a70" />
            </g>
            {NODES.map(([x, y], i) => {
              const n = i + 1;
              const lit = n <= constellation;
              return (
                <g key={n} role="button" tabIndex={0} aria-pressed={lit} aria-label={`Constelação ${n}`} className="node" onClick={() => setCons(n === constellation ? n - 1 : n)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setCons(n === constellation ? n - 1 : n))}>
                  <circle cx={x} cy={y} r="10" fill={lit ? 'var(--gold)' : '#0c1128'} stroke={lit ? 'var(--gold)' : '#3a4680'} strokeWidth="1.2" />
                  <text x={x} y={y + 3.5} textAnchor="middle" fill={lit ? '#1a1405' : '#7e88b6'}>C{n}</text>
                </g>
              );
            })}
          </svg>
          <div className="list">
            {tl.constellations.map((c) => {
              const lit = c.n <= constellation;
              const mine = conds((b) => { const h = buffHome(b.id); return h.kind === 'const' && h.n === c.n; });
              const note = noteOf(`const${c.n}`);
              return (
                <div className="cst" key={c.n} data-lit={lit}>
                  <button type="button" className="head" aria-label={`Acender até a constelação ${c.n}`} onClick={() => setCons(c.n === constellation ? c.n - 1 : c.n)}>
                    <span className="ring num">C{c.n}</span>
                    <span className="t"><b>{c.name}</b></span>
                  </button>
                  <OneLine title={`C${c.n} · ${c.name}`} text={c.description} limit={230} />
                  {mine.length > 0 && <div className="body">{mine}</div>}
                  <SupportRows list={supportFrom(`const${c.n}`)} />
                  <InfoRows list={infoOf(`const${c.n}`)} />
                  {mine.length === 0 && lit && note && <span className="empty">{note.kind === 'utility' ? `Sem efeito no dano: ${note.note}` : `Pendente: ${note.note}`}</span>}
                </div>
              );
            })}
            <span className="empty">Apagadas = ainda não desbloqueadas. Clique para acender até ela.</span>
          </div>
        </aside>

        {tl.skills.map(talentCard)}
        {a1 && passiveCard(a1.name, [a1])}
        {a4 && passiveCard(a4.name, [a4])}
        {third.length > 0 && passiveCard('Talento passivo', third)}
      </section>
    </div>
  );
}
