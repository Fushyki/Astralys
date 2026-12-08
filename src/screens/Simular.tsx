/** Simular builds (`/simular`). Por enquanto só o lugar da aba; a entrada (personagem e time) é a parte 2. */
import { AppHeader } from '../app/AppHeader';
import '../design/design.css';

export default function Simular() {
  return (
    <div className="dz">
      <AppHeader />
      <main className="dz-page">
        <section className="dz-pagehead">
          <div className="titles">
            <h1 className="h1">Simular builds</h1>
            <span className="muted">Em construção. Para comparar dois times, use a aba Comparar times.</span>
          </div>
        </section>
      </main>
    </div>
  );
}
