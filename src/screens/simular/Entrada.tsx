/** Entrada do Simular: pelo personagem (e então um time com ele) ou pelo time (e então um dos 4). */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Character } from '../../data/schema';
import { ButtonLink } from '../../design/Button';
import { elementColor } from '../../design/elements';
import { CharacterAvatar, Panel } from '../../design/primitives';
import { validTeams } from '../../features/community/teamSummary';
import { listProjects } from '../../features/rotation/persistence';
import { teamsWith } from '../../features/simular/simularModel';
import { listTeams, onServerWaking, type CommunityTeam } from '../../online/api';
import { ONLINE_ENABLED } from '../../online/config';
import { compact } from '../../ui/format';

const PAGE = 24;

interface Props {
  characters: Character[];
  /** Personagem já escolhido (mostra o passo "Em qual time?"). */
  picked: string;
  /** Time já aberto por `?time=` ou `?comunidade=`, sem personagem. */
  open: { name: string; members: string[] } | null;
  /** Troca os parâmetros da URL. */
  go: (params: Record<string, string>) => void;
  openParams: Record<string, string>;
}

export function Entrada({ characters, picked, open, go, openParams }: Props) {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'meus' | 'comunidade'>('meus');
  const of = (name: string) => characters.find((c) => c.name === name);
  const face = (name: string, size: number) => <CharacterAvatar name={name} icon={of(name)?.icon} color={elementColor(of(name)?.element)} size={size} />;

  const q = query.trim().toLowerCase();
  const list = characters
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.namePt.toLowerCase().includes(q))
    .sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
  const mine = picked ? teamsWith(listProjects(), picked) : [];
  const community = useCommunity(source === 'comunidade' ? picked : '');

  const card = (key: string, name: string, sub: string, members: string[], params: Record<string, string>) => (
    <li key={key}>
      <button type="button" className="sm-team" onClick={() => go({ personagem: picked, ...params })}>
        <span className="faces">{members.map((m) => <span key={m} title={m}>{face(m, 32)}</span>)}</span>
        <span className="t"><b>{name}</b><small>{sub}</small></span>
        <span className="go" aria-hidden="true">Abrir ›</span>
      </button>
    </li>
  );

  return (
    <>
      <section className="dz-pagehead">
        <div className="titles">
          <h1 className="h1">Simular builds</h1>
          <span className="muted">Escolha quem você quer simular e em qual time. O dano depende do time e da rotação.</span>
        </div>
      </section>

      <div className="sm-entry">
        <Panel bar title="Pelo personagem">
          <div className="sm-step">
            <span className="n" aria-hidden="true">1</span>
            <b>Escolha o personagem</b>
            <input className="dz-input sm" type="search" aria-label="Buscar personagem" placeholder="Buscar…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="sm-chars">
            {list.map((c) => (
              <button key={c.id} type="button" className="sm-char" aria-pressed={picked === c.name} aria-label={c.name} onClick={() => go({ personagem: c.name })}>
                {face(c.name, 52)}
                <span>{c.name}</span>
              </button>
            ))}
            {characters.length > 0 && list.length === 0 && <p className="note">Nenhum personagem encontrado.</p>}
          </div>

          {picked && (
            <>
              <div className="sm-step">
                <span className="n" aria-hidden="true">2</span>
                <b>Em qual time? <i>Só times com {picked}</i></b>
                <div className="dz-seg" role="group" aria-label="De onde vem o time">
                  <button type="button" aria-pressed={source === 'meus'} onClick={() => setSource('meus')}>Meus times ({mine.length})</button>
                  <button type="button" aria-pressed={source === 'comunidade'} disabled={!ONLINE_ENABLED} onClick={() => setSource('comunidade')}>Comunidade</button>
                </div>
              </div>
              {!ONLINE_ENABLED && <p className="note">A galeria precisa do servidor do Astralys, que não está configurado neste site.</p>}
              {source === 'meus' ? (
                <ul className="sm-teams" aria-label="Meus times">
                  {mine.map((p) => card(p.id, p.name, p.updatedAt ? `editado em ${new Date(p.updatedAt).toLocaleDateString('pt-BR')}` : p.members.join(' · '), p.members, { time: p.id }))}
                  {mine.length === 0 && <li className="note">Nenhum time seu tem {picked}. <Link to="/novo">Monte um time</Link>.</li>}
                </ul>
              ) : (
                <>
                  <ul className="sm-teams" aria-label="Times da Comunidade">
                    {community.teams.map((t) => card(t.id, t.nome, [`por ${t.author || 'anônimo'}`, `DPS ${compact(t.resumo.dps)}`, t.version].filter(Boolean).join(' · '), t.members, { comunidade: t.id }))}
                  </ul>
                  {community.loading && <p className="note" role="status">{community.waking ? 'Acordando o servidor da galeria (ele dorme quando fica sem uso). Pode levar até 1 minuto…' : 'Carregando…'}</p>}
                  {community.error && <p className="dz-error" role="alert">{community.error}</p>}
                  {!community.loading && !community.error && community.teams.length === 0 && <p className="note">Nenhum time publicado tem {picked}.</p>}
                  {community.more && <button type="button" className="dz-btn" onClick={community.loadMore}>Carregar mais</button>}
                </>
              )}
            </>
          )}
        </Panel>

        <Panel bar title="Pelo time">
          {open ? (
            <div className="sm-open">
              <span className="sm-lb">Time aberto</span>
              <b>{open.name}</b>
              <span className="note">Toque em quem você quer simular.</span>
              <div className="sm-members">
                {open.members.map((m) => (
                  <button key={m} type="button" className="sm-char" aria-label={m} onClick={() => go({ personagem: m, ...openParams })}>
                    {face(m, 48)}
                    <span>{m}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="note">Dentro de um time, o atalho Simular já abre com o time escolhido. Falta só dizer quem.</p>
          )}
          <div className="sm-other">
            <span className="sm-lb">Dois times inteiros lado a lado</span>
            <span className="note">Fica na aba Comparar times, dentro de Simular.</span>
            <ButtonLink to="/simular/times">Comparar times</ButtonLink>
          </div>
        </Panel>
      </div>
    </>
  );
}

/** Times publicados com o personagem (vazio enquanto a aba Comunidade não for aberta). */
function useCommunity(character: string) {
  const [state, setState] = useState<{ of: string; items: CommunityTeam[]; more: boolean; error: string; loading: boolean }>({ of: '', items: [], more: false, error: '', loading: false });
  const [page, setPage] = useState({ of: '', offset: 0 });
  const offset = page.of === character ? page.offset : 0;
  const [waking, setWaking] = useState(false);
  useEffect(() => onServerWaking(setWaking), []);
  useEffect(() => {
    if (!character || !ONLINE_ENABLED) return;
    let cancelled = false;
    setState((s) => ({ of: character, items: offset && s.of === character ? s.items : [], more: false, error: '', loading: true }));
    listTeams({ q: '', personagem: character, versao: '', offset, limit: PAGE })
      .then((r) => !cancelled && setState((s) => ({ of: character, items: [...s.items, ...r], more: r.length === PAGE, error: '', loading: false })))
      .catch((e: Error) => !cancelled && setState((s) => ({ ...s, error: e.message, loading: false })));
    return () => {
      cancelled = true;
    };
  }, [character, offset]);
  const current = state.of === character;
  return {
    teams: current ? teamsWith(validTeams(state.items), character) : [],
    more: current && state.more,
    loading: current && state.loading,
    error: current ? state.error : '',
    waking,
    loadMore: () => setPage({ of: character, offset: state.items.length }),
  };
}
