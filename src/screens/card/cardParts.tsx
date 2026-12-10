/** Peças compartilhadas pelos cards: retrato, faixa alta, rosca de participação e formatadores. */
import { useState, type CSSProperties } from 'react';
import { useSettings } from '../../app/settings';
import { pieceIconUrl, weaponIconUrl } from '../../design/images';
import { faceIconUrl } from '../../design/primitives';
import type { CardMember, CardSet } from '../../features/card/cardModel';
import { formatDecimal } from '../../ui/format';

export const css = (vars: Record<string, string | number>): CSSProperties => vars as CSSProperties;

export const thousands = (n: number) => formatDecimal(n, 0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Retrato redondo do personagem; sem imagem mostra a inicial na cor dele. */
export function Face({ name, icon, color }: { name: string; icon?: string; color: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="pc-face" style={css({ '--c': color })}>
      {icon && !failed ? <img src={faceIconUrl(icon)} loading="lazy" decoding="async" width={256} height={256} alt="" crossOrigin="anonymous" onError={() => setFailed(true)} /> : <b>{name.charAt(0)}</b>}
    </span>
  );
}

const GACHA = 'https://api.lunaris.moe/data/assets/gachaicon';
/** Arte alta do personagem (a mesma dos cards). */
/** O Viajante não tem a faixa alta no Lunaris (404): usa a arte inteira do Enka.Network, que libera CORS. */
export const splashUrl = (icon: string) => {
  const traveler = /Player(Boy|Girl)$/.exec(icon);
  return traveler ? `https://enka.network/ui/UI_Gacha_AvatarImg_Player${traveler[1]}.png` : `${GACHA}/${icon.replace('UI_AvatarIcon_', 'UI_Gacha_AvatarIcon_')}.webp`;
};

/** Corte da arte inteira do Viajante: do rosto até a cintura, como a faixa alta dos outros (inset: topo direita base esquerda). */
export const splashCrop = (icon: string): CSSProperties | undefined => {
  const t = /Player(Boy|Girl)$/.exec(icon);
  return t ? ({ objectViewBox: t[1] === 'Boy' ? 'inset(0 38% 40% 35%)' : 'inset(0 45% 42% 29%)' } as CSSProperties) : undefined;
};

/** Retrato alto do personagem (faixa de gacha do Lunaris); sem imagem mostra a inicial na cor dele. */
export function Strip({ name, icon, color }: { name: string; icon?: string; color: string }) {
  const [failed, setFailed] = useState(false);
  const src = icon ? splashUrl(icon) : '';
  return src && !failed ? <img className="pw-img" style={splashCrop(icon!)} src={src} loading="lazy" decoding="async" width={320} height={1024} alt="" crossOrigin="anonymous" onError={() => setFailed(true)} /> : <b className="pw-init" style={css({ '--c': color })}>{name.charAt(0)}</b>;
}

/** Rosca de participação no dano: um arco por personagem, começando no maior. */
export function Donut({ parts, size }: { parts: { share: number; color: string }[]; size: number }) {
  const r = size / 2 - 14;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth="22" />
      {parts.map((p, i) => {
        const len = Math.max(p.share, 0) * c;
        const el = <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth="22" strokeDasharray={`${Math.max(len - 2, 0)} ${c}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
        acc += len;
        return el;
      })}
    </svg>
  );
}

/** Imagem de arma ou set; some se não carregar. */
export function Icon({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <img src={src} loading="lazy" decoding="async" width={256} height={256} alt="" crossOrigin="anonymous" onError={() => setFailed(true)} />;
}

/** A arma do personagem: imagem com o refinamento ("R1") e o nome. Some se desligada nas configurações. */
export function WeaponLine({ member }: { member: CardMember }) {
  const show = useSettings((s) => s.cardWeapon);
  if (!show) return null;
  const { weapon, weaponIcon, refinement } = member;
  return (
    <span className="w" aria-label="Arma">
      {weaponIcon && (
        <span className="ico">
          <Icon key={weaponIcon} src={weaponIconUrl(weaponIcon)} />
          <b>R{refinement}</b>
        </span>
      )}
      <span className="nm">{weapon}</span>
    </span>
  );
}

/** Os artefatos do personagem: um item por set, com a imagem, o nome e as peças ("Obsidian Codex 4p"; "2p + 2p" quando são dois). */
export function GearLine({ gear }: { gear: readonly CardSet[] }) {
  const show = useSettings((s) => s.cardGear);
  if (!show) return null;
  if (gear.length === 0) return <span className="gl none">Sem set de artefatos</span>;
  return (
    <span className="gl" aria-label="Artefatos">
      {gear.map((g) => (
        <span className="it" key={g.id}>
          <Icon src={pieceIconUrl(g.id, 'flower')} />
          <span className="nm">{g.name}</span>
          <b>{g.count}p</b>
        </span>
      ))}
    </span>
  );
}
