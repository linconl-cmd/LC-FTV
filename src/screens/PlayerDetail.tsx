import { useMemo, useState } from 'react';
import { FILTER_LABELS, type DateFilter } from '../domain/dateFilters';
import { formatDateTime } from '../domain/format';
import { playerReport } from '../domain/playerStats';
import { WIN_POINTS } from '../domain/standings';
import type { MatchRecord } from '../domain/record';
import { sharePng } from '../services/share';
import { renderPlayerCard } from '../services/shareImage';

interface Props {
  records: readonly MatchRecord[];
  playerId: string;
  name: string;
  filter: DateFilter;
  onFilter: (f: DateFilter) => void;
  onBack: () => void;
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Desempenho de um jogador: totais, com quem jogou e a lista das partidas dele. */
export function PlayerDetail({ records, playerId, name, filter, onFilter, onBack }: Props) {
  const now = useMemo(() => Date.now(), [filter, records]);
  const report = useMemo(() => playerReport(records, playerId, filter, now), [records, playerId, filter, now]);
  const { summary: s, games, partners } = report;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setMessage(null);
    try {
      const blob = await renderPlayerCard({ name, filterLabel: FILTER_LABELS[filter], report, now: Date.now() });
      const r = await sharePng(blob, `lc-ftv-${playerId}.png`, `LC-FTV · ${name}`);
      if (r === 'downloaded') setMessage('Imagem baixada.');
    } catch {
      setMessage('Não foi possível gerar a imagem.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <button className="btn" onClick={onBack}>
        ← Classificação
      </button>
      <h1 className="logo">{name}</h1>

      <div className="chips" role="group" aria-label="Período">
        {(Object.keys(FILTER_LABELS) as DateFilter[]).map((f) => (
          <button key={f} className={filter === f ? 'seg on' : 'seg'} aria-pressed={filter === f} onClick={() => onFilter(f)}>
            {FILTER_LABELS[f]}
          </button>
        ))}
      </div>

      {games.length === 0 && <p>Sem partidas terminadas deste jogador neste período.</p>}

      {games.length > 0 && (
        <>
          <section className="card stat-grid" aria-label="Totais">
            <div>
              <strong>{s.games}</strong>
              <span>jogos</span>
            </div>
            <div>
              <strong>{s.wins}</strong>
              <span>vitórias</span>
            </div>
            <div>
              <strong>{s.losses}</strong>
              <span>derrotas</span>
            </div>
            <div>
              <strong className="pts">{s.score}</strong>
              <span>pontos</span>
            </div>
            <div>
              <strong>{s.pointsFor}</strong>
              <span>pts feitos</span>
            </div>
            <div>
              <strong>{s.pointsAgainst}</strong>
              <span>pts sofridos</span>
            </div>
            <div>
              <strong>{signed(s.diff)}</strong>
              <span>saldo</span>
            </div>
          </section>
          <p className="legend">
            Pontos: vitória = {WIN_POINTS} para cada um da dupla, derrota = 0. Pts feitos e sofridos são os do placar da dupla
            em cada partida.
          </p>

          {partners.length > 0 && (
            <>
              <h2 className="card-title">Com quem jogou</h2>
              <div className="table-wrap">
                <table className="standings">
                  <thead>
                    <tr>
                      <th scope="col" className="left">Parceiro</th>
                      <th scope="col" title="Jogos">J</th>
                      <th scope="col" title="Vitórias">V</th>
                      <th scope="col" title="Derrotas">D</th>
                    </tr>
                  </thead>
                  <tbody>
                    {partners.map((p) => (
                      <tr key={p.key}>
                        <td className="left name">{p.name}</td>
                        <td>{p.games}</td>
                        <td>{p.wins}</td>
                        <td>{p.losses}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <h2 className="card-title">Partidas</h2>
          <ul className="game-list">
            {games.map((g) => (
              <li key={g.id} className={g.won ? 'game win' : 'game loss'}>
                <div className="game-score">
                  <span className="game-result">{g.won ? 'V' : 'D'}</span>
                  <strong>
                    {g.pointsFor} × {g.pointsAgainst}
                  </strong>
                </div>
                <div className="game-info">
                  <span>{g.partner ? `com ${g.partner.name}` : 'sem parceiro'}</span>
                  <span>contra {g.opponents}</span>
                  <small>{formatDateTime(g.endedAt)}</small>
                </div>
              </li>
            ))}
          </ul>
          {message && <p role="status" className="info">{message}</p>}
          <button className="btn btn-primary btn-wide" disabled={busy} onClick={() => void share()}>
            Compartilhar desempenho
          </button>
        </>
      )}
    </main>
  );
}
