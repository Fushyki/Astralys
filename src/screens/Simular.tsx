/**
 * Simular builds (`/simular?personagem=&time=|comunidade=`). A URL guarda o estado: sem personagem e time, a entrada;
 * com os dois, a simulação.
 */
import { useSearchParams } from 'react-router-dom';
import { AppHeader } from '../app/AppHeader';
import '../design/design.css';
import { useGameData, teamNames } from '../features/rotation/data';
import { Builds } from './simular/Builds';
import { Entrada } from './simular/Entrada';
import { useSimTeam } from './simular/useSimTeam';
import './simular.css';

export default function Simular() {
  const [params, setParams] = useSearchParams();
  const character = params.get('personagem') ?? '';
  const timeId = params.get('time') ?? '';
  const communityId = params.get('comunidade') ?? '';
  const { team, error } = useSimTeam(timeId, communityId);
  const { data } = useGameData(teamNames(team?.project));
  const member = team ? team.project.members.findIndex((m) => m.character === character) : -1;
  const openParams: Record<string, string> = timeId ? { time: timeId } : communityId ? { comunidade: communityId } : {};

  return (
    <div className="dz">
      <AppHeader />
      <main className="dz-page">
        {error && <p className="dz-error" role="alert">{error}</p>}
        {(timeId || communityId) && !team && !error ? (
          <p className="muted" role="status">Abrindo o time…</p>
        ) : team && member >= 0 ? (
          <Builds key={`${team.key}:${character}`} team={team} member={member} data={data} onChange={() => setParams({})} />
        ) : (
          <Entrada
            characters={data?.game.characters ?? []}
            picked={team ? '' : character}
            open={team ? { name: team.name, members: team.project.members.map((m) => m.character) } : null}
            openParams={openParams}
            go={setParams}
          />
        )}
      </main>
    </div>
  );
}
