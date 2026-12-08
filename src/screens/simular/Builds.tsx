/** A simulação de um personagem num time. */
import { Button } from '../../design/Button';
import { WEAPON_LABEL } from '../../design/CharacterPickerDialog';
import { elementColor } from '../../design/elements';
import { CharacterAvatar } from '../../design/primitives';
import type { LoadedData } from '../../features/rotation/data';
import type { SimTeam } from './useSimTeam';

export function Builds({ team, member, data, onChange }: { team: SimTeam; member: number; data: LoadedData | undefined; onChange: () => void }) {
  const ref = team.project.members[member];
  const character = data?.game.characters.find((c) => c.name === ref.character);
  const from = team.author ? `time da Comunidade: ${team.name} (por ${team.author})` : team.name;
  // Só para o e2e conferir que os outros membros chegam como o autor publicou.
  const gear = team.project.members.map((m) => `${m.character}:${m.weapon}:R${m.refinement ?? 1}`).join('|');

  return (
    <>
      <section className="dz-pagehead">
        <div className="titles">
          <span className="sm-lb">Simular › {ref.character} › {from}</span>
          <h1 className="h1">Qual a build mais forte de {ref.character}?</h1>
        </div>
        <div className="actions"><Button onClick={onChange}>Trocar personagem ou time</Button></div>
      </section>

      <section className="dz-panel sm-who" data-gear={gear}>
        <CharacterAvatar name={ref.character} icon={character?.icon} color={elementColor(character?.element)} size={56} />
        <div>
          <b>{ref.character}</b>
          {character && <span className="note">{character.element} · {WEAPON_LABEL[character.weapon] ?? character.weapon} · C{ref.constellation ?? 0} · Nv {ref.level ?? team.project.config.characterLevel}</span>}
        </div>
      </section>
    </>
  );
}
