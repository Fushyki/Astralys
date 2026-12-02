/** Montar um time (/novo): quatro vagas vazias; a primeira escolha cria o time e abre a Equipe, onde as outras vagas se completam. */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AppHeader } from '../app/AppHeader';
import { CharacterPickerDialog } from '../design/CharacterPickerDialog';
import '../design/design.css';
import { MAX_TEAM_SIZE } from '../engine';
import { covers, useGameData } from '../features/rotation/data';
import { buildNewTeam } from '../features/rotation/newTeam';
import { saveProject } from '../features/rotation/persistence';
import { ONLINE_ENABLED } from '../online/config';
import './equipe.css';

export default function NovoTime() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const created = useRef(false);
  const { data } = useGameData(chosen ? [chosen] : []);
  const characters = data?.game.characters ?? [];

  // Com os golpes do escolhido carregados, o time nasce (sem arma, sem artefatos, com E e Q na rotação) e a Equipe abre.
  useEffect(() => {
    if (!chosen || !data || !covers(data, [chosen]) || created.current) return;
    created.current = true;
    try {
      const project = buildNewTeam({ characters: [chosen], gameVersion: data.meta.gameVersion }, data.game, data.effects);
      saveProject(project);
      navigate(`/projeto/${project.id}`, { replace: true });
    } catch (e) {
      created.current = false;
      setChosen(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [chosen, data, navigate]);

  return (
    <div className="dz">
      <AppHeader />
      <main className="dz-page">
        <section className="dz-pagehead">
          <div className="titles">
            <h1 className="h1">Montar um time</h1>
            <span className="muted">Escolha o primeiro personagem: o time abre na hora e você completa as outras vagas na Equipe.</span>
          </div>
          <div className="actions"><Link className="dz-btn" to="/vault">Cancelar</Link></div>
        </section>

        {ONLINE_ENABLED && params.get('origem') === 'uid' && (
          <p className="note" role="note">Para trazer o seu build real, abra o personagem do time e use "Importar pelo UID" em Ajustar build.</p>
        )}
        {error && <p className="dz-error" role="alert">{error}</p>}
        {chosen && <p className="muted" role="status">Abrindo o time…</p>}

        <section className="dz-grid c4" aria-label="Vagas do time">
          {Array.from({ length: MAX_TEAM_SIZE }, (_, i) => (
            <button type="button" key={i} className="eq-add" disabled={!data || !!chosen} onClick={() => setPicking(true)} aria-label={`Escolher o personagem ${i + 1}`}>
              <span className="silhouette" aria-hidden="true">?</span>
              <span className="t">{i === 0 ? 'Escolher o principal' : 'Personagem vazio'}</span>
              <span className="s">Toque para escolher</span>
            </button>
          ))}
        </section>

        {picking && data && (
          <CharacterPickerDialog
            title="Escolher personagem"
            characters={characters}
            exclude={[]}
            onPick={(name) => { setPicking(false); setChosen(name); }}
            onClose={() => setPicking(false)}
          />
        )}
      </main>
    </div>
  );
}
