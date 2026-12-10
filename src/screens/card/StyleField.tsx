/** Seletor "Estilo" do painel do card: Pôster e Faixa são do time; Ranking junta vários times (/card/ranking). */
import { Segmented } from '../../design/primitives';

export type CardStyle = 'poster' | 'band' | 'ranking';

const OPTIONS: { value: CardStyle; label: string; hint: string }[] = [
  { value: 'poster', label: 'Pôster', hint: 'O card de hoje, em 4:5, 16:9 ou 9:16.' },
  { value: 'band', label: 'Faixa', hint: 'Uma faixa horizontal por time, no estilo de ranking.' },
  { value: 'ranking', label: 'Ranking', hint: 'Vários times do Vault numa imagem só, uma faixa por time.' },
];

export function StyleField({ value, onPick }: { value: CardStyle; onPick: (v: CardStyle) => void }) {
  return (
    <div className="dz-field cd-seg">
      <span>Estilo</span>
      <Segmented<CardStyle> label="Estilo do card" value={value} onChange={onPick} options={OPTIONS} />
      <p className="note">{OPTIONS.find((o) => o.value === value)?.hint}</p>
    </div>
  );
}
