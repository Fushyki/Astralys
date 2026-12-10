/** Ranking (/card/ranking): vários times do Vault numa imagem só, uma faixa por time, do maior DPS para o menor. */
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AppHeader } from '../app/AppHeader';
import { toast } from '../app/toast';
import '../design/design.css';
import type { CardModel } from '../features/card/cardModel';
import { rankingRules } from '../features/card/rankingRules';
import { teamNames, useGameData } from '../features/rotation/data';
import { listProjects, loadProject, saveProject } from '../features/rotation/persistence';
import { useProjectCards } from '../features/rotation/useProjectCards';
import { formatInt } from '../ui/format';
import { RankingImage, rankingSize } from './card/BandCard';
import { copyCardImage, DOWNLOADED_INSTEAD, saveCardImage } from './card/copyCard';
import { ScaledPoster } from './card/PosterCard';
import { StyleField, type CardStyle } from './card/StyleField';
import './cardpage.css';

const MAX_TEAMS = 10;
const DEFAULT_TEAMS = 5;

export default function CardRanking() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [items] = useState(() => listProjects());
  const projects = useMemo(() => new Map(items.map((i) => [i.id, loadProject(i.id)])), [items]);
  const { data } = useGameData(useMemo(() => teamNames(...projects.values()), [projects]));
  const cards = useProjectCards(items.map((i) => i.id), data, items.map((i) => i.id + i.updatedAt).join());
  const [title, setTitle] = useState('Top 5 equipes');
  const [nickTyped, setNick] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);

  const modelOf = (id: string): CardModel | undefined => {
    const c = cards[id];
    return c === 'error' ? undefined : c;
  };
  const sorted = [...items].sort((a, b) => (modelOf(b.id)?.dps ?? -1) - (modelOf(a.id)?.dps ?? -1));
  // Sem escolha do usuário, os 5 de maior DPS.
  const selected = picked ?? sorted.filter((i) => modelOf(i.id)).slice(0, DEFAULT_TEAMS).map((i) => i.id);
  const teams = sorted.flatMap((i) => {
    const model = selected.includes(i.id) ? modelOf(i.id) : undefined;
    return model ? [{ id: i.id, model }] : [];
  });
  const rules = data ? rankingRules(teams.flatMap((t) => projects.get(t.id) ?? []), data.game.characters, data.game.weapons) : [];
  const nick = nickTyped ?? teams.find((t) => t.model.nick)?.model.nick ?? '';
  const size = rankingSize(teams.length);
  const ready = teams.length > 0 && teams.length === selected.length;

  // De onde o usuário veio (ou o time mais recente): é para lá que Pôster e Faixa voltam.
  const origin = params.get('de') ?? items[0]?.id;
  const pickStyle = (style: CardStyle) => {
    const project = origin ? loadProject(origin) : null;
    if (style === 'ranking' || !project) return;
    saveProject({ ...project, meta: { ...project.meta, card: { ...project.meta.card, style }, updatedAt: new Date().toISOString() } });
    navigate(`/card/${encodeURIComponent(project.id)}`);
  };

  const exportImage = async (mode: 'copy' | 'save') => {
    setBusy(true);
    try {
      const el = viewRef.current?.querySelector<HTMLElement>('.bd-export');
      if (!el) throw new Error('O card ainda não está pronto.');
      if (mode === 'save') await saveCardImage(el, size, 'astralys-ranking');
      else toast((await copyCardImage(el, size, 'astralys-ranking')) ? 'Imagem copiada.' : DOWNLOADED_INSTEAD);
    } catch (e) {
      toast(`Não foi possível gerar a imagem: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dz">
      <AppHeader />
      <main className="dz-page">
        <section className="dz-pagehead">
          <div className="titles">
            <span className="lbl">Times do Vault</span>
            <h1 className="h1">Card</h1>
          </div>
          <div className="actions">
            <Link className="dz-btn" to="/vault">Voltar aos Times</Link>
          </div>
        </section>

        <div className="cd-layout">
          <aside className="dz-panel cd-form" aria-label="Personalizar o card">
            <h2 className="cd-title">Personalizar</h2>
            <StyleField value="ranking" onPick={pickStyle} />
            <label className="dz-field">
              <span>Título</span>
              <input value={title} maxLength={40} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div className="dz-field" role="group" aria-label="Times do Vault">
              <span>Times do Vault (até {MAX_TEAMS})</span>
              {sorted.map((i) => {
                const on = selected.includes(i.id);
                const model = modelOf(i.id);
                return (
                  <label key={i.id} className="cd-teams">
                    <input type="checkbox" checked={on} disabled={!on && (!model || selected.length >= MAX_TEAMS)} onChange={() => setPicked(on ? selected.filter((x) => x !== i.id) : [...selected, i.id])} />
                    <span title={i.name}>{i.name}</span>
                    <b>{model ? formatInt(model.dps) : cards[i.id] === 'error' ? 'erro' : '…'}</b>
                  </label>
                );
              })}
              <p className="note">Ordenados pelo DPS. Cada time vira uma faixa com as opções dele.</p>
            </div>
            <label className="dz-field">
              <span>Seu apelido</span>
              <input value={nick} placeholder="Aparece como “por …”" maxLength={30} onChange={(e) => setNick(e.target.value)} />
            </label>
            <div className="cd-acts">
              <button type="button" className="dz-btn gold" disabled={!ready || busy} onClick={() => void exportImage('copy')}>Copiar imagem</button>
              <button type="button" className="dz-btn" disabled={!ready || busy} onClick={() => void exportImage('save')}>Baixar PNG</button>
            </div>
            <p className="note">O card usa os números de cada projeto. Mude a build ou a rotação lá e volte aqui.</p>
          </aside>

          <div className="cd-view cd-rank" ref={viewRef}>
            {teams.length ? (
              <ScaledPoster format="portrait" size={size}>
                <RankingImage title={title} teams={teams} rules={rules} nick={nick.trim()} />
              </ScaledPoster>
            ) : (
              <p className="note" role="status">{!items.length ? 'Não há times no Vault.' : picked && !picked.length ? 'Marque pelo menos um time.' : 'Calculando o ranking…'}</p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
