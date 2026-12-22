import { readableText } from '../domain/colors';

interface Props {
  label: string;
  players: readonly [string, string];
  points: number;
  color: string;
  serving: boolean;
  disabled: boolean;
  onTap: () => void;
}

export function TeamHalf({ label, players, points, color, serving, disabled, onTap }: Props) {
  return (
    <button
      type="button"
      className="half"
      style={{ background: color, color: readableText(color) }}
      aria-label={`Somar ponto para ${players[0]} e ${players[1]}. ${points} pontos`}
      aria-disabled={disabled}
      onClick={onTap}
    >
      <span className="half-head">
        {serving && <span className="serve-dot" role="img" aria-label="Sacando" />}
        <span className="half-names">
          <span>{players[0]}</span>
          <span>{players[1]}</span>
        </span>
      </span>
      {/* key força a animação de destaque a cada ponto */}
      <span className="half-score" key={points}>
        {points}
      </span>
      <span className="half-label">{label}</span>
    </button>
  );
}
