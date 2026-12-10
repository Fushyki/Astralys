/** Card (/card/:id): personaliza e exporta a imagem do time (Pôster 4:5, 16:9 ou 9:16, ou Faixa). Sai dos mesmos números do projeto. */
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppHeader } from '../app/AppHeader';
import '../design/design.css';
import { CharacterAvatar, Segmented, StateCard } from '../design/primitives';
import type { RotationProject } from '../engine';
import { ACCENTS, DEFAULT_ACCENT, DEFAULT_BADGE, bandLead, buildCardModel, hitTypeLookup } from '../features/card/cardModel';
import { teamNames, useGameData } from '../features/rotation/data';
import { SAMPLE_ID, loadProject, loadVaultCardFormat, saveProject, saveVaultCardFormat } from '../features/rotation/persistence';
import { useAnalysis } from '../features/rotation/useAnalysis';
import { toast } from '../app/toast';
import { BAND_SIZE, BandImage } from './card/BandCard';
import { copyCardImage, DOWNLOADED_INSTEAD, saveCardImage } from './card/copyCard';
import { POSTER_LABEL, PosterCard, ScaledPoster, type PosterFormat } from './card/PosterCard';
import { StyleField, type CardStyle } from './card/StyleField';
import './cardpage.css';

const BADGES = ['Theorycraft', 'F2P', 'Investimento baixo', 'Investimento alto', 'Meta'];
const FORMATS = (Object.keys(POSTER_LABEL) as PosterFormat[]).map((f) => ({ value: f, label: POSTER_LABEL[f] }));

export default function Card() {
  const { id = SAMPLE_ID } = useParams();
  const [project, setProject] = useState<RotationProject | null>(() => loadProject(id));
  const { data } = useGameData(teamNames(project));
  const [format, setFormat] = useState<PosterFormat>('portrait');
  const [vaultFormat, setVaultFormat] = useState(loadVaultCardFormat);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const viewRef = useRef<HTMLDivElement>(null);
  const analysis = useAnalysis(project, data);

  const model = useMemo(
    () => (project && data && analysis.status === 'ready' ? buildCardModel(project, analysis.bundle, data.game.characters, hitTypeLookup(analysis.resolved), data.game.artifacts, data.game.weapons) : null),
    [project, data, analysis],
  );

  const setCard = (patch: NonNullable<RotationProject['meta']['card']>) => {
    if (!project) return;
    const next: RotationProject = { ...project, meta: { ...project.meta, card: { ...project.meta.card, ...patch }, updatedAt: new Date().toISOString() } };
    setProject(next);
    saveProject(next);
  };

  const exportImage = async (mode: 'copy' | 'save') => {
    setBusy(true);
    try {
      const isBand = project?.meta.card?.style === 'band';
      const el = viewRef.current?.querySelector<HTMLElement>(isBand ? '.bd-export' : '.pc');
      if (!el) throw new Error('O card ainda não está pronto.');
      const size = isBand ? BAND_SIZE : format;
      if (mode === 'save') await saveCardImage(el, size, 'astralys-faixa');
      else toast((await copyCardImage(el, size)) ? 'Imagem copiada.' : DOWNLOADED_INSTEAD);
    } catch (e) {
      toast(`Não foi possível gerar a imagem: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!project) {
    return (
      <StateCard title="Projeto não encontrado">
        <p>Não existe um projeto salvo com o id “{id}” neste navegador.</p>
        <Link className="dz-btn" to="/vault">Ir aos Times</Link>
      </StateCard>
    );
  }

  const card = project.meta.card ?? {};
  const accent = model?.accent ?? card.accent ?? DEFAULT_ACCENT;
  const band = card.style === 'band';
  const lead = model && bandLead({ members: model.members, band: card });
  const ranking = `/card/ranking?de=${encodeURIComponent(project.id)}`;
  const pickStyle = (style: CardStyle) => (style === 'ranking' ? navigate(ranking) : setCard({ style }));
  const check = (key: 'showPos' | 'showWeapon' | 'showSet' | 'showDpr', label: string) => (
    <label className="dz-check">
      <input type="checkbox" checked={card[key] ?? true} onChange={(e) => setCard({ [key]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <div className="dz">
      <AppHeader />
      <main className="dz-page">
        <section className="dz-pagehead">
          <div className="titles">
            <span className="lbl">Projeto · {project.name}</span>
            <h1 className="h1">Card</h1>
          </div>
          <div className="actions">
            <Link className="dz-btn" to={`/projeto/${project.id}/rotacao`}>Voltar à rotação</Link>
          </div>
        </section>

        <div className="cd-layout">
          <aside className="dz-panel cd-form" aria-label="Personalizar o card">
            <h2 className="cd-title">Personalizar</h2>
            <StyleField value={band ? 'band' : 'poster'} onPick={pickStyle} />
            {band ? (
              <>
                <div className="dz-field">
                  <span>Personagem em destaque</span>
                  <div className="cd-leads" role="group" aria-label="Personagem em destaque">
                    {model?.members.map((m) => (
                      <button key={m.name} type="button" aria-pressed={m === lead} onClick={() => setCard({ lead: m.name })}>
                        <CharacterAvatar name={m.name} icon={m.icon} color={m.color} size={40} />
                        <span>{m.name}</span>
                      </button>
                    ))}
                  </div>
                  <p className="note">Padrão: quem dá mais dano. A arte alta e o elemento da faixa seguem este personagem; os outros 3 viram os retratos.</p>
                </div>
                <div className="dz-field cd-seg">
                  <span>Fundo da arte</span>
                  <Segmented<'element' | 'night'> label="Fundo da arte" value={card.artBg ?? 'element'} onChange={(artBg) => setCard({ artBg })} options={[{ value: 'element', label: 'Cor do elemento' }, { value: 'night', label: 'Noite' }]} />
                </div>
                <div className="dz-field" role="group" aria-label="Mostrar na faixa">
                  <span>Mostrar na faixa</span>
                  {check('showPos', 'Número de posição')}
                  {(card.showPos ?? true) && (
                    <label className="cd-pos">
                      Posição
                      <input
                        type="number" className="dz-input" min={1} max={99} defaultValue={card.pos ?? 1}
                        onChange={(e) => { const pos = Number(e.target.value); if (Number.isInteger(pos) && pos >= 1 && pos <= 99) setCard({ pos }); }}
                        onBlur={(e) => { e.target.value = String(card.pos ?? 1); }}
                      />
                    </label>
                  )}
                  {check('showWeapon', 'Armas com refinamento (destaque e suportes)')}
                  {check('showSet', 'Set de artefatos')}
                  {check('showDpr', 'Dano por rotação (DPR)')}
                </div>
              </>
            ) : (
              <>
                <label className="dz-field">
                  <span>Título</span>
                  <input value={card.title ?? ''} placeholder={project.name} maxLength={60} onChange={(e) => setCard({ title: e.target.value })} />
                </label>
                <label className="dz-field">
                  <span>Selo</span>
                  <input value={card.badge ?? DEFAULT_BADGE} maxLength={40} list="card-badges" onChange={(e) => setCard({ badge: e.target.value })} />
                  <datalist id="card-badges">{BADGES.map((b) => <option key={b} value={b} />)}</datalist>
                </label>
                <label className="dz-field">
                  <span>Etiqueta (versão, meta…)</span>
                  <input value={card.tag ?? ''} placeholder="Ex.: Meta 7.1" maxLength={40} onChange={(e) => setCard({ tag: e.target.value })} />
                </label>
              </>
            )}
            <label className="dz-field">
              <span>Seu apelido</span>
              <input value={card.nick ?? ''} placeholder="Aparece como “por …”" maxLength={30} onChange={(e) => setCard({ nick: e.target.value })} />
            </label>
            {!band && (
              <>
                <div className="dz-field">
                  <span>Cor de destaque</span>
                  <div className="cd-accents" role="group" aria-label="Cor de destaque">
                    {ACCENTS.map((c) => (
                      <button key={c.color} type="button" className="cd-swatch" style={{ background: c.color }} title={c.name} aria-pressed={accent === c.color} aria-label={`Cor ${c.name}`} onClick={() => setCard({ accent: c.color })} />
                    ))}
                  </div>
                </div>
                <div className="dz-field">
                  <span>Formato</span>
                  <Segmented<PosterFormat> label="Formato" value={format} onChange={setFormat} options={FORMATS} />
                  <button type="button" className="dz-btn" disabled={vaultFormat === format} onClick={() => { saveVaultCardFormat(format); setVaultFormat(format); }}>{vaultFormat === format ? `${POSTER_LABEL[format]} é o card de todos os times` : `Usar ${POSTER_LABEL[format]} em todos os times`}</button>
                </div>
              </>
            )}
            <div className="cd-acts">
              <button type="button" className="dz-btn gold" disabled={!model || busy} onClick={() => void exportImage('copy')}>Copiar imagem</button>
              {band && <button type="button" className="dz-btn" disabled={!model || busy} onClick={() => void exportImage('save')}>Baixar PNG</button>}
            </div>
            <p className="note">O card usa os números do projeto. Mude a build ou a rotação lá e volte aqui.</p>
          </aside>

          <div className={band ? 'cd-view cd-band' : 'cd-view'} ref={viewRef}>
            {!model ? (
              analysis.status === 'error' ? <p className="dz-error" role="alert">{analysis.message}</p> : <p className="note" role="status">Calculando o card…</p>
            ) : band ? (
              <>
                <div className="cd-previewhead"><span>Prévia · {BAND_SIZE.w} × {BAND_SIZE.h}</span><small>Imagem exportada em tamanho real</small></div>
                <ScaledPoster format="wide" size={BAND_SIZE}>
                  <BandImage model={model} />
                </ScaledPoster>
                <p className="note">A faixa é a mesma peça do <Link to={ranking}>Ranking</Link>: uma linha por time, com a arte alta do destaque, a arma, o DPR/DPS, o set, os outros 3 retratos (moldura dourada = 5★, lilás = 4★) e o elemento à direita.</p>
              </>
            ) : (
              <ScaledPoster format={format}>
                <PosterCard model={model} format={format} />
              </ScaledPoster>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
