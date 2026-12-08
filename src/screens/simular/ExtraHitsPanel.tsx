/** Danos extras de passiva/constelação: pôr ou tirar da rotação só nesta simulação. */
import type { CharacterEffect } from '../../effects/schema';
import type { RotationProject } from '../../engine';
import { anchorOf, usesOf, type ExtraHits } from '../../features/simular/simularModel';
import { formatDecimal } from '../../ui/format';

export function ExtraHitsPanel({ project, member, effect, upTo, extra, onChange }: {
  project: RotationProject;
  member: number;
  effect: CharacterEffect | undefined;
  /** Maior constelação simulada: golpes acima dela não aparecem. */
  upTo: number;
  extra: ExtraHits;
  onChange: (next: ExtraHits) => void;
}) {
  const hits = (effect?.procs ?? []).filter((p) => p.minConstellation <= upTo).sort((a, b) => a.minConstellation - b.minConstellation);
  if (!hits.length) return null;
  const anchors = project.actions.filter((a) => a.member === member && a.move.talent !== 'proc' && a.move.talent !== 'reaction').sort((a, b) => a.time - b.time);
  const countOf = (key: string) => extra.counts[key] ?? usesOf(project, member, key);
  const set = (key: string, n: number) => onChange({ ...extra, counts: { ...extra.counts, [key]: Math.max(0, n) } });
  // Só os que a rotação não tinha precisam de um lugar.
  const added = hits.some((p) => !usesOf(project, member, `char:${p.id}`) && countOf(`char:${p.id}`) > 0);
  return (
    <div className="sm-extra" role="group" aria-label="Danos extras nesta simulação">
      <span className="sm-lb">Danos extras nesta simulação</span>
      <ul>
        {hits.map((p) => {
          const key = `char:${p.id}`;
          const n = countOf(key);
          const c = p.minConstellation;
          return (
            <li key={key} data-extra={key}>
              <span><b>{p.label}</b>{p.note && <small>{p.note}</small>}</span>
              <span className="sm-count">
                <button type="button" aria-label={`Menos ${p.label}`} disabled={!n} onClick={() => set(key, n - 1)}>−</button>
                <output className="num" aria-label={`Vezes na rotação: ${p.label}`}>{formatDecimal(n, 0)}×</output>
                <button type="button" aria-label={`Mais ${p.label}`} onClick={() => set(key, n + 1)}>+</button>
              </span>
              {!n && c > 0 && (
                <p className="sm-warn" role="status">
                  Adicione a nova instância de dano para a C{c} contar por inteiro: ela não está na rotação, então {c < 6 ? `a C${c} e as acima são calculadas` : 'a C6 é calculada'} sem esse dano.
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {added && anchors.length > 0 && (
        <label className="dz-field">
          <span>O dano novo entra junto de (recebe os mesmos buffs)</span>
          <select value={anchorOf(project, member, extra.anchor)?.id} onChange={(e) => onChange({ ...extra, anchor: e.target.value })}>
            {anchors.map((a) => <option key={a.id} value={a.id}>{formatDecimal(a.time, 1)} s · {a.displayName ?? a.move.label}</option>)}
          </select>
        </label>
      )}
      <span className="note">Vale só aqui: o time salvo não muda. Golpe de constelação acima da simulada não conta.</span>
    </div>
  );
}
