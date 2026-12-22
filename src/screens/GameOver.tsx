import { useState } from 'react';
import { readableText } from '../domain/colors';
import { formatDuration } from '../domain/format';
import { derive } from '../domain/match';
import type { Match } from '../domain/session';
import { teamLabel } from '../domain/speech';
import { sharePng } from '../services/share';
import { renderWinCard } from '../services/shareImage';

interface Props {
  match: Match;
  onUndo: () => void;
  onRematch: () => void;
  onNew: () => void;
  onHistory: () => void;
}

/** Tela 3: fim de jogo. */
export function GameOver({ match, onUndo, onRematch, onNew, onHistory }: Props) {
  const d = derive(match.rules);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!d.winner) return null;
  const color = match.colors[d.winner];
  const loser = d.winner === 'A' ? 'B' : 'A';
  const duration = (match.endedAt ?? Date.now()) - match.startedAt;

  async function share(winner: 'A' | 'B') {
    const other = winner === 'A' ? 'B' : 'A';
    setBusy(true);
    setMsg(null);
    try {
      const blob = await renderWinCard({
        winnerNames: match.names[winner],
        loserNames: match.names[other],
        winnerScore: d.score[winner],
        loserScore: d.score[other],
        color,
        endedAt: match.endedAt ?? Date.now(),
        durationMs: duration,
      });
      const r = await sharePng(blob, 'lc-ftv-vitoria.png', 'LC-FTV · Vitória');
      if (r === 'downloaded') setMsg('Imagem baixada.');
    } catch {
      setMsg('Não foi possível gerar a imagem.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="gameover" style={{ background: color, color: readableText(color) }}>
      <p className="go-kicker">Fim de jogo</p>
      <h1 className="go-winner">
        Vitória de
        <br />
        {teamLabel(match.names[d.winner])}
      </h1>
      <p className="go-score">
        {d.score[d.winner]} <span>x</span> {d.score[loser]}
      </p>
      <p className="go-loser">
        {teamLabel(match.names[loser])} · Duração: {formatDuration(duration)}
      </p>
      {msg && <p role="status" className="go-msg">{msg}</p>}
      <div className="go-actions">
        <button className="btn btn-share" disabled={busy} onClick={() => void share(d.winner as 'A' | 'B')}>
          Compartilhar vitória
        </button>
        <button className="btn" onClick={onUndo}>
          Desfazer último ponto
        </button>
        <button className="btn btn-primary" onClick={onRematch}>
          Revanche
        </button>
        <button className="btn" onClick={onNew}>
          Nova partida
        </button>
        <button className="btn" onClick={onHistory}>
          Histórico
        </button>
      </div>
    </main>
  );
}
