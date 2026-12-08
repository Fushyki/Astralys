/** A simulação de um personagem num time: cada arma marcada recebe a melhor build do inventário, na rotação do time. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../app/toast';
import { Button, ButtonLink } from '../../design/Button';
import { WEAPON_LABEL } from '../../design/CharacterPickerDialog';
import { elementColor } from '../../design/elements';
import { STAT_TAG } from '../../design/filtros';
import { weaponIconUrl } from '../../design/images';
import { CharacterAvatar, Panel } from '../../design/primitives';
import { artifactSig, norm, type GoodArtifact } from '../../features/good/goodImport';
import { loadGood } from '../../features/good/goodStore';
import { covers, teamNames, type LoadedData } from '../../features/rotation/data';
import { effectStatus } from '../../features/rotation/teamInfo';
import { EngineClient } from '../../features/rotation/engineClient';
import { listStoredProjects, saveProject } from '../../features/rotation/persistence';
import { updateMember, weaponsFor } from '../../features/rotation/teamOps';
import { MAX_WEAPONS, bestOwned, cacheKey, constellationRows, contextSig, hashOf, ownershipOf, rankByDps, refineFor, savedCopy, simRotation, toggleWeapon, type ExtraHits } from '../../features/simular/simularModel';
import { compact, formatDecimal, formatInt } from '../../ui/format';
import { RarityFilter, statusTag, useWeaponFilter } from '../personagem/WeaponPicker';
import { currentBuild, type SimResult } from './engine';
import { ExtraHitsPanel } from './ExtraHitsPanel';
import { SIM_CACHE, useQueue, type SimJob } from './useQueue';
import type { SimTeam } from './useSimTeam';

const mainsOf = (pieces: readonly GoodArtifact[]) =>
  (['sands', 'goblet', 'circlet'] as const).map((slot) => STAT_TAG[pieces.find((p) => p.slotKey === slot)?.mainStatKey ?? ''] ?? '—').join(' / ');
const buildText = (r: SimResult) => (r.build ? `${r.build.setLabel} · ${mainsOf(r.build.pieces)}` : 'Build genérico, sem peças reais');
const delta = (value: number, base: number) => {
  const d = (value / base - 1) * 100;
  return { text: `${d >= 0 ? '+' : '−'}${formatDecimal(Math.abs(d), 1)}%`, tone: d >= 0 ? 'good' : 'bad' };
};

function WeaponIcon({ icon, rarity, size }: { icon?: string; rarity: number; size: number }) {
  return (
    <span className="sm-icon" data-rarity={rarity} style={{ width: size, height: size }}>
      {icon ? <img src={weaponIconUrl(icon)} width={256} height={256} alt="" loading="lazy" decoding="async" crossOrigin="anonymous" /> : `${rarity}★`}
    </span>
  );
}

export function Builds({ team, member, data, onChange }: { team: SimTeam; member: number; data: LoadedData | undefined; onChange: () => void }) {
  const { project } = team;
  const ref = project.members[member];
  const character = data?.game.characters.find((c) => c.name === ref.character);
  const ready = data && covers(data, teamNames(project)) ? data : undefined;
  const [good] = useState(() => loadGood());
  const [extra, setExtra] = useState<ExtraHits>({ counts: {} });
  const effect = data?.effects.characters.find((c) => c.character === ref.character);
  const rotated = (p: typeof project) => simRotation(p, member, effect, data?.effects.weapons.find((w) => w.weapon === p.members[member].weapon), extra);
  const input = useMemo(() => (ready && good ? { project: rotated(project), member, data: ready, good } : null), [project, member, ready, good, extra]);

  const weapons = useMemo(() => (character && data ? weaponsFor(character, data.game.weapons) : []), [character, data]);
  const inventory = useMemo(() => new Set(weapons.filter((w) => good?.weapons.some((g) => norm(g.key) === norm(w.name))).map((w) => w.name)), [weapons, good]);
  const [marked, setMarked] = useState<string[]>([ref.weapon]);
  const [showing, setShowing] = useState<'minhas' | 'todas'>('todas');
  const filter = useWeaponFilter(weapons);
  const visible = filter.list.filter((w) => showing === 'todas' || inventory.has(w.name));
  const weaponOf = (name: string) => weapons.find((w) => w.name === name);
  const chosen = marked.filter((n) => weaponOf(n));

  const signature = useMemo(() => ({ team: team.key, character: ref.character, inventory: hashOf(good?.artifacts ?? []) }), [team.key, ref.character, good]);
  const [full, setFull] = useState(false);
  const jobOf = (weapon: string, constellation: number): SimJob => {
    const refinement = refineFor(weaponOf(weapon)?.rarity ?? 5);
    const next = rotated(updateMember(project, member, { weapon, refinement, constellation: constellation || undefined, noArtifacts: undefined }));
    // A rotação entra na chave: mudar um dano extra da C6 não descarta o que já foi calculado nas outras.
    // Cada tipo de busca guarda o seu resultado.
    return { key: cacheKey({ ...signature, weapon, refinement, constellation, context: `${contextSig(next, member)}${full ? '|completa' : ''}` }), project: next, full };
  };

  /** O que o usuário mandou otimizar (null = parado). Desmarcar tira da fila; o que terminou fica no cache. */
  const [plan, setPlan] = useState<{ weapons: string[]; cons: number[] } | null>(null);
  const [cons, setCons] = useState<number[]>([]);
  /** "Calcular com": vazio = a melhor do ranking. */
  const [calcWith, setCalcWith] = useState('');
  const constellation = ref.constellation ?? 0;
  const jobs = chosen.map((weapon) => ({ weapon, ...jobOf(weapon, constellation) }));
  const ranked = rankByDps(jobs.flatMap((j) => (SIM_CACHE.has(j.key) ? [{ weapon: j.weapon, ...SIM_CACHE.get(j.key)! }] : [])));
  const best = ranked[0];
  const calcOptions = ranked.filter((r) => inventory.has(r.weapon)).map((r) => r.weapon);
  const calcWeapon = calcOptions.includes(calcWith) ? calcWith : best?.weapon;
  const conJobs = calcWeapon ? [...cons].sort((a, b) => a - b).map((c) => ({ constellation: c, ...jobOf(calcWeapon, c) })) : [];
  // Armas primeiro, constelações depois.
  const queue = useQueue(plan ? [...jobs.filter((j) => plan.weapons.includes(j.weapon)), ...conJobs.filter((j) => plan.cons.includes(j.constellation))] : [], input);
  const { next } = queue;

  const conResult = (weapon: string, c: number) => SIM_CACHE.get(jobOf(weapon, c).key);
  const shown = useRef<Record<number, string>>({});
  const conRows = constellationRows(cons, calcWeapon, (w, c) => !!conResult(w, c), shown.current);
  for (const r of conRows) if (!r.stale && r.weapon) shown.current[r.constellation] = r.weapon;
  const conTop = Math.max(1, ...conRows.map((r) => (r.weapon ? conResult(r.weapon, r.constellation)?.dps ?? 0 : 0)));
  const planned = conJobs.filter((j) => plan?.cons.includes(j.constellation));
  const conRunning = planned.some((j) => j.key === next?.key);

  const [current, setCurrent] = useState<SimResult | string | null>(null);
  useEffect(() => {
    if (!input) return;
    let cancelled = false;
    const client = new EngineClient();
    currentBuild(client, input)
      .then((r) => !cancelled && setCurrent(r))
      .catch((e) => !cancelled && setCurrent(e instanceof Error ? e.message : String(e)))
      .finally(() => client.dispose());
    return () => {
      cancelled = true;
    };
  }, [input]);
  const now = current && typeof current !== 'string' ? current : null;

  // A rápida tem poucas etapas: a porcentagem ficaria parada em 0%.
  const running = full ? `calculando · ${Math.round(queue.percent * 100)}%` : 'calculando…';
  const pending = jobs.filter((j) => !SIM_CACHE.has(j.key));
  const owned = bestOwned(ranked, inventory);
  const swaps = (r: SimResult) => {
    if (!r.build || !now?.build) return '';
    const mine = new Set(now.build.pieces.map(artifactSig));
    const n = r.build.pieces.filter((p) => !mine.has(artifactSig(p))).length;
    return n ? ` · troca ${n} ${n === 1 ? 'peça' : 'peças'}` : ' · com as peças atuais';
  };
  const save = (r: SimResult & { weapon: string }) => {
    if (!r.build) return;
    const copy = savedCopy(project, member, { weapon: r.weapon, refinement: refineFor(weaponOf(r.weapon)!.rarity), pieces: r.build.pieces }, listStoredProjects().map((p) => p.name), !!team.author);
    if (saveProject(copy)) toast(`Time salvo: ${copy.name}`, 'ok', { to: `/projeto/${copy.id}`, label: 'Abrir' });
    else toast('Não foi possível salvar o time neste navegador.', 'error');
  };
  const runs = chosen.length + cons.length;
  const from = team.author ? `time da Comunidade: ${team.name} (por ${team.author})` : team.name;
  // Só para o e2e conferir que os outros membros chegam como o autor publicou.
  const gear = project.members.map((m) => `${m.character}:${m.weapon}:R${m.refinement ?? 1}`).join('|');

  const kpi = (title: string, r: (SimResult & { weapon: string }) | undefined, extra: string, className: string) => (
    <div className={`dz-panel sm-kpi ${className}`}>
      <span className="sm-lb">{title}</span>
      <b className="num">{r ? formatInt(r.dps) : '—'} {r && now && <small data-tone={delta(r.dps, now.dps).tone}>{delta(r.dps, now.dps).text}</small>}</b>
      <span className="note">{r ? `${r.weapon} · ${extra}` : 'Otimize para ver.'}</span>
    </div>
  );

  return (
    <>
      <section className="dz-pagehead">
        <div className="titles">
          <span className="sm-lb">Simular › {ref.character} › {from}</span>
          <h1 className="h1">Qual a build mais forte de {ref.character}?</h1>
          <span className="muted">Cada arma recebe a melhor build feita com os seus artefatos, calculada na rotação deste time.</span>
        </div>
        <div className="actions"><Button onClick={onChange}>Trocar personagem ou time</Button></div>
      </section>

      <section className="dz-panel sm-who" data-gear={gear}>
        <CharacterAvatar name={ref.character} icon={character?.icon} color={elementColor(character?.element)} size={56} />
        <div>
          <b>{ref.character}</b>
          {character && <span className="note">{character.element} · {WEAPON_LABEL[character.weapon] ?? character.weapon} · C{constellation} · Nv {ref.level ?? project.config.characterLevel}</span>}
        </div>
        <div>
          <span className="sm-lb">Refino</span>
          <span className="dz-badge">Até 4★ no R5 · 5★ no R1 (fixo)</span>
        </div>
        {good && (
          <div>
            <span className="sm-lb">Artefatos</span>
            <span className="dz-badge">Inventário · {good.artifacts.length} peças · sem as de outros personagens</span>
          </div>
        )}
      </section>

      {!good ? (
        <Panel title="Inventário">
          <p className="note">Importe o inventário (arquivo do Genshin Optimizer ou UID) para simular as builds.</p>
          <ButtonLink variant="primary" to="/inventario">Importar o inventário</ButtonLink>
        </Panel>
      ) : (
        <>
          <Panel bar title="O que otimizar" badge={<span className="dz-badge num">{chosen.length} {chosen.length === 1 ? 'arma' : 'armas'} · {cons.length} {cons.length === 1 ? 'constelação' : 'constelações'}</span>}>
            <div className="sm-opt">
              <div className="sm-weapons">
                <div className="sm-row-head">
                  <span className="sm-lb">Armas · toque para marcar · <span className="num" data-full={chosen.length >= MAX_WEAPONS}>{chosen.length} de {MAX_WEAPONS}</span></span>
                  <div className="dz-seg" role="group" aria-label="Lista de armas">
                    <button type="button" aria-pressed={showing === 'minhas'} onClick={() => setShowing('minhas')}>Minhas armas</button>
                    <button type="button" aria-pressed={showing === 'todas'} onClick={() => setShowing('todas')}>Todas do jogo</button>
                  </div>
                </div>
                <div className="sm-find">
                  <input className="dz-input sm" type="search" placeholder="Nome da arma" aria-label="Buscar arma" value={filter.query} onChange={(e) => filter.setQuery(e.target.value)} />
                  <RarityFilter {...filter} />
                  <span className="note num">Mostrando {visible.length} de {weapons.length} armas</span>
                </div>
                <div className="sm-grid">
                  {visible.map((w) => {
                    const on = chosen.includes(w.name);
                    const own = ownershipOf(w.name, ref.weapon, inventory);
                    const tag = data ? statusTag(effectStatus(data.effects.weapons.find((e) => e.weapon === w.name))) : '';
                    return (
                      <button key={w.id} type="button" className="sm-weapon" aria-pressed={on} disabled={!on && chosen.length >= MAX_WEAPONS} onClick={() => setMarked(toggleWeapon(chosen, w.name))}>
                        <WeaponIcon icon={w.icon} rarity={w.rarity} size={36} />
                        <span><b>{w.name}</b><small data-own={own}>{w.rarity}★ · {own}{tag && ` · ${tag}`}</small></span>
                        <i aria-hidden="true">{on ? '✓' : ''}</i>
                      </button>
                    );
                  })}
                  {!visible.length && <p className="note">{showing === 'minhas' && !inventory.size ? 'Nenhuma arma deste tipo no inventário. Veja “Todas do jogo”.' : 'Nenhuma arma encontrada.'}</p>}
                </div>
              </div>
              <div className="sm-side">
              <span className="sm-lb">Constelações</span>
              <div className="sm-cons" role="group" aria-label="Constelações a otimizar">
                {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                  <button key={c} type="button" aria-pressed={cons.includes(c)} onClick={() => setCons(cons.includes(c) ? cons.filter((x) => x !== c) : [...cons, c])}>C{c}</button>
                ))}
              </div>
              <span className="note">Cada constelação marcada roda o otimizador de novo: as que mudam taxa, dano crítico ou atributos podem trocar a build.</span>
              <ExtraHitsPanel project={project} member={member} effect={effect} upTo={Math.max(constellation, ...cons)} extra={extra} onChange={setExtra} />
              <div className="sm-go">
                <b>{runs} {runs === 1 ? 'otimização' : 'otimizações'}</b>
                <span className="note">Uma por arma e uma por constelação. Até {MAX_WEAPONS} armas por vez; as já calculadas ficam guardadas.</span>
                <div className="dz-seg" role="group" aria-label="Tipo de busca">
                  <button type="button" aria-pressed={!full} onClick={() => setFull(false)}>Busca rápida</button>
                  <button type="button" aria-pressed={full} onClick={() => setFull(true)}>Busca completa</button>
                </div>
                <span className="sm-warn">{full ? 'Confere todas as combinações. Num DPS com inventário grande, pode levar muitos minutos por otimização.' : 'Leva segundos por otimização, mas não garante a melhor build possível.'}</span>
                <div>
                  <Button onClick={() => setPlan(null)} disabled={!next}>Parar</Button>
                  <Button variant="primary" disabled={!runs || !!next || !input} onClick={() => { queue.clearErrors(); setPlan({ weapons: chosen, cons }); }}>Otimizar {runs} {runs === 1 ? 'build' : 'builds'}</Button>
                </div>
              </div>
              </div>
            </div>
          </Panel>

          <section className="sm-kpis">
            <div className="dz-panel sm-kpi" data-testid="sim-atual">
              <span className="sm-lb">Build atual</span>
              <b className="num">{now ? formatInt(now.dps) : '…'} <small>DPS do time</small></b>
              <span className="note">{typeof current === 'string' ? current : now ? `${ref.weapon} R${ref.refinement ?? 1} · ${buildText(now)}` : 'Calculando'}</span>
            </div>
            {kpi('Melhor encontrada', best, best ? buildText(best) : '', 'gold')}
            {kpi('Melhor que você já tem', owned, owned ? `${buildText(owned)}${swaps(owned)}` : '', '')}
          </section>

          <div className="sm-results">
          <Panel bar title="Ranking de armas" badge={<span className="dz-badge num">{ranked.length} de {jobs.length} calculadas</span>}>
            <div className="sm-scroll">
              <table className="sm-rank">
                <thead>
                  <tr><th>#</th><th>Arma</th><th>Melhor build (seus artefatos)</th><th>Dano de {ref.character}</th><th>DPS do time</th><th>vs atual</th><th aria-label="Em relação à 1ª" /><th aria-label="Salvar" /></tr>
                </thead>
                <tbody>
                  {ranked.map((r, i) => {
                    const w = weaponOf(r.weapon)!;
                    const own = ownershipOf(r.weapon, ref.weapon, inventory);
                    const d = now ? delta(r.dps, now.dps) : null;
                    return (
                      <tr key={r.weapon} data-weapon={r.weapon} data-equipped={own === 'equipada'}>
                        <td className="num">{i + 1}</td>
                        <td>
                          <div className="sm-name">
                            <WeaponIcon icon={w.icon} rarity={w.rarity} size={40} />
                            <span><b>{r.weapon}</b><small data-own={own}>{w.rarity}★ · R{refineFor(w.rarity)} · {own}</small></span>
                          </div>
                        </td>
                        <td>{buildText(r)}</td>
                        <td className="num">{compact(r.damage)}</td>
                        <td className="num dps">{formatInt(r.dps)}</td>
                        <td className="num" data-tone={d?.tone}>{d?.text ?? '…'}</td>
                        <td><span className="sm-bar" data-first={i === 0}><span style={{ width: `${(r.dps / best.dps) * 100}%` }} /></span></td>
                        <td><Button size="sm" onClick={() => save(r)} aria-label={`Salvar como novo time: ${r.weapon}`} title="Salvar como novo time">Salvar</Button></td>
                      </tr>
                    );
                  })}
                  {pending.map((j) => (
                    <tr key={j.weapon} className="wait">
                      <td>—</td>
                      <td>{j.weapon}</td>
                      <td colSpan={4} role="status">{queue.errors[j.key] ?? (next?.key === j.key ? running : plan?.weapons.includes(j.weapon) ? 'na fila' : 'marcada, ainda não calculada')}</td>
                      <td>{full && next?.key === j.key && <span className="sm-bar"><span style={{ width: `${queue.percent * 100}%` }} /></span>}</td>
                      <td />
                    </tr>
                  ))}
                </tbody>
              </table>
              {!jobs.length && <p className="note">Marque ao menos uma arma.</p>}
            </div>
          </Panel>

          <Panel bar title="Constelações" badge={conRunning ? <span className="dz-badge num">recalculando {planned.filter((j) => SIM_CACHE.has(j.key)).length + 1} de {planned.length}</span> : undefined}>
            <label className="dz-field">
              <span>Calcular com</span>
              <select value={calcOptions.includes(calcWith) ? calcWith : ''} onChange={(e) => setCalcWith(e.target.value)} aria-label="Calcular com">
                <option value="">Melhor do ranking{best ? ` · ${best.weapon}` : ''}</option>
                {calcOptions.map((w) => <option key={w} value={w}>{w} (você tem)</option>)}
              </select>
            </label>
            {conRunning && conRows.some((r) => r.stale) && <p className="sm-moved" role="status">A melhor arma mudou: as constelações estão sendo recalculadas com ela. As antigas ficam apagadas até terminar.</p>}
            <ul className="sm-conrows">
              {conRows.map((r) => {
                const result = r.weapon ? conResult(r.weapon, r.constellation) : undefined;
                const c0 = r.weapon ? conResult(r.weapon, 0) : undefined;
                const job = conJobs.find((j) => j.constellation === r.constellation);
                const gain = r.constellation === 0 ? 'base' : result && c0 ? delta(result.dps, c0.dps).text : result ? 'sem C0' : '';
                return (
                  <li key={r.constellation} data-c={r.constellation} data-stale={r.stale}>
                    <b>C{r.constellation}</b>
                    {result ? (
                      <span className="sm-bar" title={`${formatInt(result.dps)} DPS do time · ${buildText(result)}`}><span style={{ width: `${(result.dps / conTop) * 100}%` }} /></span>
                    ) : (
                      <small>{job && (queue.errors[job.key] ?? (next?.key === job.key ? running : plan?.cons.includes(r.constellation) ? 'na fila' : 'ainda não calculada'))}</small>
                    )}
                    <span className="num">{gain}</span>
                  </li>
                );
              })}
            </ul>
            {!cons.length && <p className="note">Marque constelações em “O que otimizar”.</p>}
            {!!cons.length && !calcWeapon && <p className="note">Calcule ao menos uma arma para comparar as constelações.</p>}
            {!!cons.length && !cons.includes(0) && <p className="note">Marque a C0 para ver o ganho sobre ela.</p>}
            <p className="note sm-foot">Ganho de DPS do time sobre a C0.</p>
          </Panel>
          </div>
        </>
      )}
    </>
  );
}
