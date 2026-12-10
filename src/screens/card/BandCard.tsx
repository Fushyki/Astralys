/** A Faixa de um time (200 px de altura), a imagem exportada dela (1080×280) e a do Ranking (1080 de largura, uma faixa por time). */
import { useState } from 'react';
import { pieceIconUrl, weaponIconUrl } from '../../design/images';
import { faceIconUrl } from '../../design/primitives';
import { bandLead, type CardMember, type CardModel } from '../../features/card/cardModel';
import { formatDecimal } from '../../ui/format';
import { Icon, css, splashCrop, splashUrl, thousands } from './cardParts';
import { starPath } from './RotationLanes';
import './band.css';

export const BAND_SIZE = { w: 1080, h: 280 };
/** A faixa sozinha, na largura que ela tem dentro do Ranking. */
export const STRIP_SIZE = { w: 1000, h: 200 };
/** Até 5 times cabem em 1350; cada faixa a mais soma 200 px + 14 px de espaço. */
export const rankingSize = (teams: number) => ({ w: 1080, h: 1350 + Math.max(0, teams - 5) * 214 });

const slug = (element: string | null) => (element ?? 'physical').toLowerCase();

const Mark = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="var(--gold)" strokeWidth="1.6" aria-hidden="true"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" /></svg>
);

function Art({ member }: { member: CardMember }) {
  const [failed, setFailed] = useState(false);
  const { icon, name } = member;
  return icon && !failed
    ? <img className="bd-splash" style={splashCrop(icon)} src={splashUrl(icon)} loading="lazy" decoding="async" width={320} height={1024} alt="" crossOrigin="anonymous" onError={() => setFailed(true)} />
    : <b className="bd-initial">{name.charAt(0)}</b>;
}

function Portrait({ member }: { member: CardMember }) {
  const [failed, setFailed] = useState(false);
  return member.icon && !failed
    ? <img className="bd-face" src={faceIconUrl(member.icon)} loading="lazy" decoding="async" width={256} height={256} alt="" crossOrigin="anonymous" onError={() => setFailed(true)} />
    : <b className="bd-letter">{member.name.charAt(0)}</b>;
}

/** O ícone da arma com a moldura da raridade dela e o selo R{n}. */
function Weapon({ member }: { member: CardMember }) {
  if (!member.weaponIcon) return null;
  return (
    <span className="bd-weapon" data-r={member.weaponRarity}>
      <Icon key={member.weaponIcon} src={weaponIconUrl(member.weaponIcon)} />
      <b>R{member.refinement}</b>
    </span>
  );
}

/** `pos` ausente = sem o bloco de posição. As outras opções vêm de `model.band` (ausente = ligado). */
export function BandCard({ model, pos }: { model: CardModel; pos?: number }) {
  const lead = bandLead(model);
  if (!lead) return null;
  const { showWeapon = true, showSet = true, showDpr = true, artBg = 'element' } = model.band ?? {};
  const element = slug(lead.element);
  const bg = artBg === 'night' || !lead.element ? 'var(--panel-hd)' : `var(--el-${element}-bg)`;
  return (
    <div className="bd" style={css({ '--c': `var(--el-${element})`, '--eb': bg })}>
      {pos !== undefined && <div className="bd-pos">{pos}<small>º</small></div>}
      <div className="bd-art">
        <svg width="300" height="200" viewBox="0 0 300 200" aria-hidden="true">
          <path d="M-40 200 A 260 260 0 0 1 220 -20" fill="none" stroke="var(--c)" strokeOpacity=".35" />
          <path d="M10 220 A 260 260 0 0 1 300 30" fill="none" stroke="var(--c)" strokeOpacity=".2" />
          <path d={starPath(40, 52, 12)} fill="var(--gold)" opacity=".8" />
          <path d={starPath(250, 158, 8)} fill="var(--text-hi)" opacity=".5" />
        </svg>
        <Art key={lead.icon} member={lead} />
        <i className="bd-fade" />
        {showWeapon && <Weapon member={lead} />}
      </div>
      <div className="bd-info">
        <div className="bd-name">{lead.name}</div>
        <i className="bd-rule" />
        <div className="bd-numbers">
          {showDpr && <span className="bd-dpr"><b>DPR</b> {formatDecimal(model.dpr / 1e6, 2)} mi</span>}
          <span><b>DPS</b> {thousands(model.dps)} <small>({formatDecimal(model.duration, 1)} s)</small></span>
        </div>
        {showSet && lead.gear.length > 0 && (
          <div className="bd-set">
            <span className="ico"><Icon key={lead.gear[0].id} src={pieceIconUrl(lead.gear[0].id, 'flower')} /></span>
            <span className="nm">{lead.gear.map((g) => `${g.name} ${g.count}p`).join(' + ')}</span>
          </div>
        )}
      </div>
      <div className="bd-team">
        {model.members.filter((m) => m !== lead).map((m) => (
          <div key={m.name} className="bd-mate" style={css({ '--c': `var(--el-${slug(m.element)})` })}>
            <div className="bd-portrait" data-r={m.rarity}>
              <Portrait key={m.icon} member={m} />
              {showWeapon && <Weapon member={m} />}
            </div>
            <span>{m.name}</span>
          </div>
        ))}
      </div>
      <div className="bd-element">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--c)" strokeWidth="1.4" aria-hidden="true"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" /><circle cx="12" cy="12" r="2.4" /></svg>
        <span>{(lead.element ?? 'Físico').toUpperCase()}</span>
      </div>
    </div>
  );
}

export function BandImage({ model }: { model: CardModel }) {
  const { showPos = true, pos = 1 } = model.band ?? {};
  return (
    <article className="bd-export bd-single" style={{ width: BAND_SIZE.w, height: BAND_SIZE.h }} aria-label={`Card: ${model.title}`}>
      <header>
        <span className="bd-brand"><Mark size={22} />ASTRALYS</span>
        <span className="bd-sub">{[model.title, model.badge, `Nv ${model.characterLevel} vs ${model.enemyLevel}`].filter(Boolean).join(' · ')}</span>
        {model.nick && <span className="bd-nick">por {model.nick}</span>}
      </header>
      <BandCard model={model} pos={showPos ? pos : undefined} />
    </article>
  );
}

/** `teams` já vem na ordem (maior DPS primeiro). */
export function RankingImage({ title, teams, rules, nick }: { title: string; teams: { id: string; model: CardModel }[]; rules: string[]; nick: string }) {
  const { w, h } = rankingSize(teams.length);
  // "Top 5 equipes": o "Top N" sai em ouro.
  const [, top, rest] = /^(top\s*\d+)?\s*(.*)$/i.exec(title.trim()) ?? [];
  return (
    <article className="bd-export bd-ranking" style={{ width: w, height: h }} aria-label={`Ranking: ${title}`}>
      <svg className="bd-sky" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path d="M700 0 A 720 720 0 0 1 1080 620" fill="none" stroke="var(--border)" />
        <path d="M620 0 A 840 840 0 0 1 1080 760" fill="none" stroke="var(--divider)" />
        <path d={starPath(1000, 82, 12)} fill="var(--gold)" opacity=".85" />
      </svg>
      <header>
        <div>
          <span className="bd-brand"><Mark size={20} />ASTRALYS</span>
          <h2>{top && <em>{top} </em>}{rest}</h2>
        </div>
        <ul>{rules.map((r) => <li key={r}>{r}</li>)}</ul>
      </header>
      <div className="bd-list">
        {teams.map((t, i) => <BandCard key={t.id} model={t.model} pos={i + 1} />)}
      </div>
      <footer>
        <span>DPR = dano por rotação · DPS = dano por segundo</span>
        {nick && <span>Cálculos por <b>{nick}</b></span>}
      </footer>
    </article>
  );
}
