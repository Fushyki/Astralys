/**
 * "Importar pelo UID": traz o build real do personagem da vitrine do jogo (arma, refino, constelação, talentos, nível e as 5
 * peças). As peças também entram no inventário da base do time; sem isso o projeto as descartaria na próxima abertura.
 */
import { useEffect, useState } from 'react';
import { buildFromEnka, enkaToGood, mergeGood } from '../../features/enka/enkaImport';
import { databaseOfProject, loadGood, saveGood } from '../../features/good/goodStore';
import type { LoadedData } from '../../features/rotation/data';
import { useRotationStore } from '../../features/rotation/store';
import { fetchEnka, UID_PATTERN } from '../../online/enka';

export function UidImportDialog({ data, index, character, projectId, onClose }: { data: LoadedData; index: number; character: string; projectId: string; onClose: () => void }) {
  const update = useRotationStore((s) => s.updateMember);
  const [uid, setUid] = useState(() => {
    try {
      return localStorage.getItem('astralys.uid') ?? '';
    } catch {
      return '';
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const imported = enkaToGood(await fetchEnka(uid), data.game);
      const merged = mergeGood(loadGood(projectId), imported.good);
      const out = buildFromEnka(imported, merged, { character }, data.game);
      if ('error' in out) {
        setError(out.error);
        return;
      }
      if (!saveGood(merged, databaseOfProject(projectId) ?? undefined)) throw new Error('Não foi possível guardar as peças: o armazenamento do navegador está cheio ou bloqueado.');
      update(index, out.patch);
      try {
        localStorage.setItem('astralys.uid', uid.trim());
      } catch {
        /* sem armazenamento: o UID não fica lembrado */
      }
      setDone([`Build real de ${character} importado${imported.nickname ? ` de ${imported.nickname}` : ''}: ${out.patch.weapon ?? 'arma atual'}, C${out.patch.constellation ?? 0}, ${out.patch.pieces?.length ?? 0} peças.`, ...out.notes]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dz-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dz-dialog" role="dialog" aria-modal="true" aria-label={`Importar o build de ${character} pelo UID`}>
        <header>
          <h2 className="h2">Importar {character} pelo UID</h2>
          <button type="button" className="dz-btn sm" onClick={onClose}>Fechar</button>
        </header>
        <form className="pc-dialog-body" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <p className="muted small">Traz do jogo a arma, a constelação, os talentos, o nível e os 5 artefatos que {character} usa na sua vitrine. Ele precisa estar na vitrine, com os detalhes visíveis.</p>
          <div className="pc-uid">
            <input className="dz-input" inputMode="numeric" autoFocus placeholder="UID" aria-label="UID do jogo" value={uid} onChange={(e) => setUid(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            <button type="submit" className="dz-btn gold" disabled={busy || !UID_PATTERN.test(uid.trim())}>{busy ? 'Buscando…' : 'Importar'}</button>
          </div>
          {error && <p className="dz-error" role="alert">{error}</p>}
          {done && (
            <div role="status">
              {done.map((n) => <p key={n} className="note">{n}</p>)}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
