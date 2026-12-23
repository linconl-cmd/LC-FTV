import { useEffect, useMemo, useState } from 'react';
import { FILTER_LABELS, type DateFilter } from '../domain/dateFilters';
import type { MatchRecord } from '../domain/record';
import { computeStandings, topRows, type StandingsKind } from '../domain/standings';
import { PlayerDetail } from './PlayerDetail';
import { sharePng } from '../services/share';
import { renderTableCard } from '../services/shareImage';
import type { Repo } from '../storage/repo';

interface Props {
  repo: Repo;
  refreshKey: number;
  onBack: () => void;
}

const KINDS: [StandingsKind, string][] = [
  ['pairs', 'Duplas'],
  ['players', 'Jogadores'],
];

/** Classificação calculada das partidas terminadas guardadas neste aparelho. */
export function Standings({ repo, refreshKey, onBack }: Props) {
  const [records, setRecords] = useState<MatchRecord[] | null>(null);
  const [kind, setKind] = useState<StandingsKind>('pairs');
  const [filter, setFilter] = useState<DateFilter>('today');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useMemo(() => Date.now(), [filter, kind, records]);

  useEffect(() => {
    let alive = true;
    repo
      .listMatches()
      .then((l) => alive && setRecords(l))
      .catch(() => alive && (setRecords([]), setMessage('Não foi possível ler as partidas salvas.')));
    return () => {
      alive = false;
    };
  }, [repo, refreshKey]);

  const [selected, setSelected] = useState<{ key: string; name: string } | null>(null);
  const rows = useMemo(() => computeStandings(records ?? [], kind, filter, now), [records, kind, filter, now]);
  const kindLabel = KINDS.find(([k]) => k === kind)?.[1] ?? '';

  async function share() {
    setBusy(true);
    setMessage(null);
    try {
      const blob = await renderTableCard({
        kindLabel,
        filterLabel: FILTER_LABELS[filter],
        rows: topRows(rows),
        now: Date.now(),
      });
      const r = await sharePng(blob, `lc-ftv-classificacao-${kind}.png`, 'LC-FTV · Classificação');
      if (r === 'downloaded') setMessage('Imagem baixada.');
    } catch {
      setMessage('Não foi possível gerar a imagem.');
    } finally {
      setBusy(false);
    }
  }

  if (selected && records) {
    return (
      <PlayerDetail
        records={records}
        playerId={selected.key}
        name={selected.name}
        filter={filter}
        onFilter={setFilter}
        onBack={() => setSelected(null)}
      />
    );
  }

  return (
    <main className="page">
      <button className="btn" onClick={onBack}>
        ← Voltar
      </button>
      <h1 className="logo">Classificação</h1>

      <div className="segmented tabs" role="tablist" aria-label="Tipo de classificação">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={kind === k}
            className={kind === k ? 'seg on' : 'seg'}
            onClick={() => setKind(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="chips" role="group" aria-label="Período">
        {(Object.keys(FILTER_LABELS) as DateFilter[]).map((f) => (
          <button
            key={f}
            className={filter === f ? 'seg on' : 'seg'}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {FILTER_LABELS[f]}
          </button>
        ))}
      </div>

      {records === null && <p>Carregando…</p>}
      {records !== null && rows.length === 0 && <p>Sem partidas terminadas neste período.</p>}

      {rows.length > 0 && (
        <div className="table-wrap">
          <table className="standings">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col" className="left">Nome</th>
                <th scope="col" title="Jogos">J</th>
                <th scope="col" title="Vitórias">V</th>
                <th scope="col" title="Derrotas">D</th>
                <th scope="col" title="Saldo de pontos">SG</th>
                <th scope="col" title="Pontuação">Pts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className={r.position === 1 ? 'first' : ''}>
                  <td>{r.position}</td>
                  <td className="left name">
                    {kind === 'players' ? (
                      <button className="name-btn" onClick={() => setSelected({ key: r.key, name: r.name })}>
                        {r.name} ›
                      </button>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td>{r.games}</td>
                  <td>{r.wins}</td>
                  <td>{r.losses}</td>
                  <td>{r.diff > 0 ? `+${r.diff}` : r.diff}</td>
                  <td className="pts">{r.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="legend">J jogos · V vitórias · D derrotas · SG saldo de pontos · Pts: vitória = 3, derrota = 0</p>
          {kind === 'players' && <p className="legend">Toque no nome de um jogador para ver as partidas, os parceiros e os pontos dele.</p>}
        </div>
      )}

      {message && <p role="status" className="info">{message}</p>}

      <button className="btn btn-primary btn-wide" disabled={busy || rows.length === 0} onClick={() => void share()}>
        Compartilhar tabela
      </button>
    </main>
  );
}
