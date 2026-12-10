/**
 * Barra superior fixa, igual em todas as telas: Times · Personagens · Inventário · Recarga · Simular (e, dentro de um time, Armas e Card).
 * Dentro de um time aparece uma faixa com as 3 telas dele: Equipe, Personagens e Rotação e buffs.
 */
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import '../design/design.css';
import { ONLINE_ENABLED } from '../online/config';
import { ButtonLink } from '../design/Button';
import { Menu } from '../design/Menu';
import { Segmented } from '../design/primitives';
import type { CardTitle } from '../design/elements';
import { POSTER_LABEL, type PosterFormat } from '../screens/card/PosterCard';
import { useSettings, type CardBg } from './settings';
import type { VaultCardFormat } from '../features/rotation/persistence';
import type { ModoLeve } from './modoLeve';
import { TeamName } from './TeamName';

/** Marca do Astralys: um A de traço simples com uma estrela de quatro pontas no topo. Ver `public/favicon.svg`. */
export function StarMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#E9C46A" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 21.5L12 7l7.5 14.5" />
      <path d="M8.2 16h7.6" />
      <path d="M12 .8l1.1 3.1 3.1 1.1-3.1 1.1L12 9.2 10.9 6.1 7.8 5l3.1-1.1z" fill="#E9C46A" stroke="none" />
    </svg>
  );
}

export interface AppHeaderProps {
  /** Dentro de um time, a faixa do time aparece. */
  projectId?: string;
  /** Personagem aberto no time (para o atalho do Otimizador). */
  memberName?: string;
  /** Nome do time, para a faixa. */
  projectName?: string;
  /** Cor do nome do time (opção "Estilizado" das Configurações). */
  nameColor?: string;
  /** Com ele, o nome na faixa vira editável com um clique. */
  onRename?: (name: string) => void;
  favorite?: boolean;
  onToggleFavorite?: () => void;
}

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Engrenagem no cabeçalho: reúne as escolhas de visual para não ocupar espaço nas telas. */
function SettingsMenu() {
  const { modoLeve, setModoLeve, cardTitle, setCardTitle, cardBg, setCardBg, cardFormat, setCardFormat, cardWeapon, cardGear, setCardShow, adminCode, setAdminCode } = useSettings();
  const adminOk = useSettings((s) => s.adminOk);
  return (
    <>
    {adminOk && <span className="dz-adm" title="Modo administrador ativo" role="status">ADM</span>}
    <Menu label={<GearIcon />} ariaLabel="Configurações" className="dz-cfgbtn" align="right">
      {() => (
        <div className="dz-settings">
          <h2 className="dz-settings-title">Configurações</h2>
          <div className="dz-settings-group">
            <span>Fundo dos cards</span>
            <Segmented<CardBg> label="Fundo dos cards" value={cardBg} onChange={setCardBg} options={[{ value: 'plain', label: 'Padrão' }, { value: 'color', label: 'Estilizado' }]} />
          </div>
          <div className="dz-settings-group">
            <span>Cor do título dos cards</span>
            <Segmented<CardTitle> label="Cor do título dos cards" value={cardTitle} onChange={setCardTitle} options={[{ value: 'padrao', label: 'Padrão' }, { value: 'estilizado', label: 'Estilizado' }]} />
          </div>
          <div className="dz-settings-group">
            <span>Card dos times</span>
            <Segmented<VaultCardFormat> label="Card dos times" value={cardFormat} onChange={setCardFormat} options={[...(Object.keys(POSTER_LABEL) as PosterFormat[]).map((f) => ({ value: f, label: POSTER_LABEL[f] })), { value: 'ranking', label: 'Ranking' }]} />
          </div>
          <div className="dz-settings-group" role="group" aria-label="Retratos dos cards">
            <span>Retratos dos cards</span>
            <label className="dz-check"><input type="checkbox" checked={cardWeapon} onChange={(e) => setCardShow('cardWeapon', e.target.checked)} />Mostrar armas</label>
            <label className="dz-check"><input type="checkbox" checked={cardGear} onChange={(e) => setCardShow('cardGear', e.target.checked)} />Mostrar artefatos</label>
          </div>
          <div className="dz-settings-group">
            <span>Modo leve</span>
            <Segmented<ModoLeve> label="Modo leve" value={modoLeve} onChange={setModoLeve} options={[{ value: 'auto', label: 'Automático' }, { value: 'on', label: 'Ligado' }, { value: 'off', label: 'Desligado' }]} />
          </div>
          <div className="dz-settings-group">
            <label htmlFor="cfg-codigo">Código</label>
            <input id="cfg-codigo" className="dz-input" type="password" autoComplete="off" value={adminCode} onChange={(e) => setAdminCode(e.target.value)} />
          </div>
        </div>
      )}
    </Menu>
    </>
  );
}

export function AppHeader({ projectId, memberName, projectName, nameColor, onRename, favorite, onToggleFavorite }: AppHeaderProps) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  const base = projectId ? `/projeto/${projectId}` : '';
  const nav: { to: string; label: string; on: boolean }[] = [
    { to: '/vault', label: 'Times', on: pathname.startsWith('/vault') || pathname.startsWith('/novo') || pathname.startsWith('/card') || (pathname.startsWith('/projeto') && !pathname.startsWith(`${base}/armas`) && !pathname.startsWith(`${base}/recarga`)) },
    { to: '/comunidade', label: 'Comunidade', on: pathname.startsWith('/comunidade') || pathname.startsWith('/p/') },
    { to: '/personagens', label: 'Personagens', on: pathname.startsWith('/personagens') },
    { to: '/inventario', label: 'Inventário', on: pathname.startsWith('/inventario') },
    { to: projectId ? `${base}/recarga` : '/recarga', label: 'Recarga', on: pathname.endsWith('/recarga') },
    { to: projectId ? `/simular?time=${projectId}` : '/simular', label: 'Simular', on: pathname.startsWith('/simular') },
    ...(projectId
      ? [
          { to: `${base}/armas`, label: 'Armas', on: pathname.startsWith(`${base}/armas`) },
          { to: `/card/${projectId}`, label: 'Card', on: pathname.startsWith('/card') },
        ]
      : []),
  ];
  const tabs = projectId
    ? [
        { to: base, label: 'Equipe', on: pathname === base },
        { to: memberName ? `${base}/personagem/${encodeURIComponent(memberName)}` : base, label: 'Personagens', on: pathname.startsWith(`${base}/personagem`) },
        { to: `${base}/rotacao`, label: 'Rotação e buffs', on: pathname.startsWith(`${base}/rotacao`) },
      ]
    : [];

  return (
    <>
      <header className="dz-header">
        <Link to="/" className="dz-brand" aria-label="Astralys, página inicial">
          <StarMark />
          <span>ASTRALYS</span>
        </Link>
        <button type="button" className="dz-burger" aria-label="Menu" aria-expanded={open} aria-controls="dz-mainnav" onClick={() => setOpen(!open)}><span aria-hidden="true">{open ? '✕' : '☰'}</span></button>
        <nav id="dz-mainnav" className="dz-nav" data-open={open} aria-label="Navegação principal">
          {nav.map((t) => (
            <Link key={t.label} to={t.to} aria-current={t.on ? 'page' : undefined}>{t.label}</Link>
          ))}
        </nav>
        <SettingsMenu />
      </header>
      {pathname.startsWith('/simular') && (
        <div className="dz-subnav">
          <nav aria-label="Telas de Simular">
            <Link to="/simular" aria-current={pathname === '/simular' ? 'page' : undefined}>Simular builds</Link>
            <Link to="/simular/times" aria-current={pathname === '/simular/times' ? 'page' : undefined}>Comparar times</Link>
          </nav>
        </div>
      )}
      {projectId && (
        <div className="dz-subnav" aria-label="Telas do time">
          <ButtonLink variant="ghost" size="sm" to="/vault">‹ Times</ButtonLink>
          {onRename && projectName ? <TeamName key={projectId} name={projectName} color={nameColor} onRename={onRename} /> : <span className="name" title={projectName} style={{ color: nameColor }}>{projectName}</span>}
          <nav aria-label="Telas do time">
            {tabs.map((t, i) => (
              <Link key={t.label} to={t.to} aria-current={t.on ? 'page' : undefined}>
                {i + 1} · {t.label}
              </Link>
            ))}
          </nav>
          {onToggleFavorite && (
            <button type="button" className="dz-btn" onClick={onToggleFavorite} aria-pressed={favorite}>
              <span aria-hidden="true" className="star">{favorite ? '★' : '☆'}</span>
              <span className="lbl">{favorite ? 'Salvo nos Times' : 'Salvar nos Times'}</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}
