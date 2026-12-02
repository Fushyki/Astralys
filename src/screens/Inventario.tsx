/** Inventário (/inventario): artefatos e armas importados do Genshin Optimizer (arquivo GOOD) ou da vitrine do jogo (UID). */
import { useMemo, useRef, useState } from 'react';
import { AppHeader } from '../app/AppHeader';
import '../design/design.css';
import { pieceIconUrl, weaponIconUrl } from '../design/images';
import { mainStatValue, pieceLevel } from '../engine';
import { Chip, Segmented } from '../design/primitives';
import { enkaToGood, mergeGood } from '../features/enka/enkaImport';
import { norm, parseGood, type Good, type GoodArtifact } from '../features/good/goodImport';
import { activeDatabaseId, listDatabases, loadGood, saveGood } from '../features/good/goodStore';
import { procRange, type SubKey } from '../features/good/artifactProcs';
import { AddArtifact } from './inventario/AddArtifact';
import { BaseBar, ImportPreview } from './inventario/Bases';
import { useGameData } from '../features/rotation/data';
import { ONLINE_ENABLED } from '../online/config';
import { fetchEnka, UID_PATTERN } from '../online/enka';
import { MAIN_LABEL, SUB_LABEL, characterDisplayName, formatMain, formatSub } from '../features/good/labels';
import { formatInt } from '../ui/format';
import './otimizador.css';
import './inventario.css';

const SLOTS = [
  { key: 'flower', label: 'Flor' }, { key: 'plume', label: 'Pluma' }, { key: 'sands', label: 'Areia' }, { key: 'goblet', label: 'Cálice' }, { key: 'circlet', label: 'Tiara' },
] as const;
const PAGE = 48;

type Tab = 'artefatos' | 'armas';
type Who = 'todos' | 'livres' | 'equipados';

export default function Inventario() {
  const { data } = useGameData([]);
  const [good, setGood] = useState<Good | null>(() => loadGood());
  const [activeId, setActiveId] = useState<string | null>(() => activeDatabaseId());
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<{ good: Good; name: string } | null>(null);
  const refresh = () => { setGood(loadGood()); setActiveId(activeDatabaseId()); setShown(PAGE); };
  const activeName = listDatabases().find((d) => d.id === activeId)?.name;
  const [tab, setTab] = useState<Tab>('artefatos');
  const [slots, setSlots] = useState<string[]>([]);
  const [set, setSet] = useState('');
  const [main, setMain] = useState('');
  const [who, setWho] = useState<Who>('todos');
  const [shown, setShown] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [uid, setUid] = useState(() => {
    try {
      return localStorage.getItem('astralys.uid') ?? '';
    } catch {
      return '';
    }
  });
  const [fetching, setFetching] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const onFile = async (f: File) => {
    setError(null);
    setNotes([]);
    try {
      setPending({ good: parseGood(JSON.parse(await f.text())), name: f.name });
    } catch (e) {
      setError(e instanceof SyntaxError ? 'O arquivo não é um JSON válido.' : e instanceof Error ? e.message : String(e));
    }
  };

  const fromGame = async () => {
    if (!data) return;
    setError(null);
    setNotes([]);
    setFetching(true);
    try {
      const enka = await fetchEnka(uid);
      const r = enkaToGood(enka, data.game);
      if (!r.characters.length) {
        setError(r.notes[0] ?? 'Nenhum personagem importável na vitrine deste jogador.');
        return;
      }
      const merged = mergeGood(loadGood(), r.good);
      if (!saveGood(merged)) throw new Error('Não foi possível guardar o inventário: o armazenamento do navegador está cheio ou bloqueado.');
      try {
        localStorage.setItem('astralys.uid', uid.trim());
      } catch {
        /* sem armazenamento: o UID não fica lembrado */
      }
      refresh();
      setNotes([`${r.nickname ? `${r.nickname} (UID ${r.uid})` : `UID ${r.uid}`}: ${r.characters.length} personagens da vitrine (${r.characters.join(', ')}).`, ...r.notes]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  };

  const setName = (key: string) => data?.game.artifacts.find((x) => norm(x.name) === norm(key));
  const sets = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of good?.artifacts ?? []) m.set(a.setKey, (m.get(a.setKey) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [good]);
  const mains = useMemo(() => [...new Set((good?.artifacts ?? []).map((a) => a.mainStatKey))].sort(), [good]);

  const artifacts = useMemo(
    () =>
      (good?.artifacts ?? []).filter(
        (a) => (!slots.length || slots.includes(a.slotKey)) && (!set || a.setKey === set) && (!main || a.mainStatKey === main) && (who === 'todos' || (who === 'livres' ? !a.location : !!a.location)),
      ),
    [good, slots, set, main, who],
  );
  const weapons = useMemo(() => [...(good?.weapons ?? [])].sort((a, b) => (b.level ?? 0) - (a.level ?? 0)), [good]);

  return (
    <div className="dz">
      <AppHeader />
      <main className="dz-page inv">
        <section className="inv-hero">
          <div>
            <span className="k">{good ? `Artefatos${activeName ? ` · ${activeName}` : ''}` : 'Inventário'}</span>
            <b className={`big${good ? ' num' : ' txt'}`}>{good ? formatInt(good.artifacts.length) : 'Suas peças'}</b>
          </div>
          {good ? (
            <div className="kpis">
              <div><b className="v num">{formatInt(good.weapons.length)}</b><span className="l">armas</span></div>
              <div><b className="v num">{formatInt(good.characters.length)}</b><span className="l">personagens</span></div>
              <div><b className="v num">{formatInt(good.artifacts.filter((x) => !x.location).length)}</b><span className="l">peças livres</span></div>
              {sets[0] && <div><b className="v">{setName(sets[0][0])?.name ?? sets[0][0]}</b><span className="l">set mais comum · {sets[0][1]} peças</span></div>}
            </div>
          ) : (
            <div className="kpis empty">
              <svg className="inv-const" viewBox="0 0 360 90" role="img" aria-label="As cinco posições de artefato ligadas como uma constelação">
                <path d="M24 62 L96 30 L180 52 L264 22 L336 56" fill="none" stroke="#f1c96b" strokeOpacity=".4" />
                {[[24, 62, 'Flor'], [96, 30, 'Pluma'], [180, 52, 'Areia'], [264, 22, 'Cálice'], [336, 56, 'Tiara']].map(([x, y, n]) => (
                  <g key={String(n)}>
                    <path d="M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z" transform={`translate(${x} ${y})`} fill="#f1c96b" />
                    <text x={Number(x)} y={Number(y) + 26} textAnchor="middle" style={{ fontSize: 'var(--fs-1)' }} fill="#8f98c4">{n}</text>
                  </g>
                ))}
              </svg>
              <span className="l">Importe uma vez e use no Otimizador e na tela de cada personagem. Fica só neste navegador.</span>
            </div>
          )}
        </section>

        <BaseBar activeId={activeId} onChange={refresh} />

        <section className="inv-imp" aria-label={good ? 'Inventário importado' : 'Importar'}>
          <h2 className="inv-h">{good ? 'Importar para a base' : 'Importar'}</h2>
          <div className="inv-import">
            <div className="opt">
              <b>Arquivo do Genshin Optimizer</b>
              <span className="muted small">No Genshin Optimizer: Configurações › Baixar dados. Escolha o arquivo .json aqui.</span>
              <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} />
              <button type="button" className="dz-btn gold" onClick={() => file.current?.click()}>Escolher arquivo</button>
            </div>
            <div className="opt">
              <b>Adicionar um artefato</b>
              <span className="muted small">Por print (leitura automática) ou preenchendo à mão, com os procs de cada substat.</span>
              <button type="button" className="dz-btn gold" disabled={!data} onClick={() => setAdding(true)}>Adicionar artefato</button>
            </div>
            {ONLINE_ENABLED && (
              <div className="opt">
                <b>Vitrine do jogo (UID)</b>
                <span className="muted small">Traz os personagens que estão na sua vitrine, com arma e as 5 peças.</span>
                <form className="row" onSubmit={(e) => { e.preventDefault(); void fromGame(); }}>
                  <input className="dz-input" inputMode="numeric" placeholder="UID" value={uid} onChange={(e) => setUid(e.target.value.replace(/\D/g, '').slice(0, 10))} aria-label="UID do jogo" />
                  <button type="submit" className="dz-btn" disabled={fetching || !data || !UID_PATTERN.test(uid.trim())}>{fetching ? 'Buscando…' : 'Buscar pelo UID'}</button>
                </form>
              </div>
            )}
            {good && (
              <div className="opt now">
                <b>{formatInt(good.artifacts.length)} artefatos · {formatInt(good.weapons.length)} armas · {formatInt(good.characters.length)} personagens</b>
              </div>
            )}
          </div>
          {error && <p className="dz-error" role="alert">{error}</p>}
          {notes.map((n) => <p key={n} className="note">{n}</p>)}
        </section>

        {adding && data && <AddArtifact sets={data.game.artifacts} onClose={() => setAdding(false)} onSaved={refresh} />}

        {pending && (
          <ImportPreview
            incoming={pending.good}
            fileName={pending.name}
            activeId={activeId}
            onCancel={() => setPending(null)}
            onDone={(msg) => { setPending(null); refresh(); setNotes([msg]); }}
          />
        )}

        {good && (
          <>
            <div className="inv-tools">
              <Segmented label="O que ver" value={tab} options={[{ value: 'artefatos', label: `Artefatos (${good.artifacts.length})` }, { value: 'armas', label: `Armas (${good.weapons.length})` }]} onChange={(t) => { setTab(t); setShown(PAGE); }} />
              {tab === 'artefatos' && (
                <>
                  <div className="ot-chips" role="group" aria-label="Posição">
                    {SLOTS.map((s) => (
                      <button key={s.key} type="button" className="ot-chip" aria-pressed={slots.includes(s.key)} onClick={() => { setSlots(slots.includes(s.key) ? slots.filter((k) => k !== s.key) : [...slots, s.key]); setShown(PAGE); }}>{s.label}</button>
                    ))}
                  </div>
                  <select className="dz-input" aria-label="Set" value={set} onChange={(e) => { setSet(e.target.value); setShown(PAGE); }}>
                    <option value="">Todos os sets</option>
                    {sets.map(([k, n]) => <option key={k} value={k}>{setName(k)?.name ?? k} ({n})</option>)}
                  </select>
                  <select className="dz-input" aria-label="Main stat" value={main} onChange={(e) => { setMain(e.target.value); setShown(PAGE); }}>
                    <option value="">Qualquer main stat</option>
                    {mains.map((k) => <option key={k} value={k}>{MAIN_LABEL[k] ?? k}</option>)}
                  </select>
                  <Segmented label="Quem usa" value={who} options={[{ value: 'todos', label: 'Todas' }, { value: 'livres', label: 'Livres' }, { value: 'equipados', label: 'Equipadas' }]} onChange={(w) => { setWho(w); setShown(PAGE); }} />
                </>
              )}
            </div>

            {tab === 'artefatos' ? (
              <>
                <p className="muted small">{formatInt(artifacts.length)} peças</p>
                <div className="inv-grid arts">
                  {artifacts.slice(0, shown).map((a, i) => <ArtifactTile key={i} a={a} setInfo={setName(a.setKey)}  characters={data?.game.characters} />)}
                </div>
                {artifacts.length > shown && <button type="button" className="dz-btn" onClick={() => setShown(shown + PAGE)}>Mostrar mais ({artifacts.length - shown})</button>}
              </>
            ) : (
              <div className="inv-grid weapons">
                {weapons.slice(0, shown).map((w, i) => {
                  const info = data?.game.weapons.find((x) => norm(x.name) === norm(w.key));
                  return (
                    <div className="inv-weapon" key={i} data-rarity={info?.rarity ?? 4}>
                      <span className="art">{info?.icon ? <img src={weaponIconUrl(info.icon)} decoding="async" width={256} height={256} alt="" loading="lazy" crossOrigin="anonymous" /> : <b className="ph" />}</span>
                      <span className="n">{info?.name ?? w.key}</span>
                      <span className="num sub">Nv {w.level ?? '?'} · R{w.refinement ?? 1}</span>
                      {w.location && <Chip>de {characterDisplayName(w.location, data?.game.characters)}</Chip>}
                    </div>
                  );
                })}
                {weapons.length > shown && <button type="button" className="dz-btn" onClick={() => setShown(shown + PAGE)}>Mostrar mais ({weapons.length - shown})</button>}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

const procOf = (s: { key: string; value: number }, rarity: number) => procRange(s.key as SubKey, s.value, rarity === 4 ? 4 : 5)?.min;

function ArtifactTile({ a, setInfo, characters }: { a: GoodArtifact; setInfo?: { name: string; id: number }; characters?: readonly { name: string }[] }) {
  const [failed, setFailed] = useState(false);
  const level = pieceLevel(a);
  const slot = SLOTS.find((x) => x.key === a.slotKey)?.label ?? a.slotKey;
  const mainKey = a.slotKey === 'flower' ? 'hp' : a.slotKey === 'plume' ? 'atk' : a.mainStatKey;
  const mainValue = formatMain(mainKey, mainStatValue(mainKey, a.rarity, level));
  return (
    <article className="inv-art" data-rarity={a.rarity}>
      <header>
        <span className="slot">{slot}</span>
        <span className="lvl num">+{level}</span>
      </header>
      <div className="face">
        <span className="art">{setInfo && !failed ? <img src={pieceIconUrl(setInfo.id, a.slotKey as 'flower')} decoding="async" width={256} height={256} alt="" loading="lazy" crossOrigin="anonymous" onError={() => setFailed(true)} /> : <b className="ph" />}</span>
        <div className="mainstat">
          <span className="k">{MAIN_LABEL[mainKey] ?? mainKey}</span>
          <b className="v num">{mainValue}</b>
          <span className="stars" aria-label={`${a.rarity} estrelas`}>{'★'.repeat(a.rarity)}</span>
        </div>
      </div>
      <ul className="subs">
        {a.substats.map((s) => (
          <li key={s.key} data-crit={s.key === 'critRate_' || s.key === 'critDMG_'}><span>{SUB_LABEL[s.key] ?? s.key}</span><b className="num">{formatSub(s.key, s.value)}</b>{procOf(s, a.rarity) && <i className="proc num" title="Procs: quantos rolls esse valor tem">×{procOf(s, a.rarity)}</i>}</li>
        ))}
      </ul>
      <footer>
        <span className="set" title={setInfo?.name ?? a.setKey}>{setInfo?.name ?? a.setKey}</span>
        {a.location && <span className="loc">{characterDisplayName(a.location, characters)}</span>}
      </footer>
    </article>
  );
}
