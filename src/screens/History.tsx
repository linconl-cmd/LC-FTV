import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../components/Modal';
import { formatDateTime } from '../domain/format';
import { canDeleteRecord } from '../domain/sync';
import { recentMatches, recordScore, recordWinner, type MatchRecord } from '../domain/record';
import { teamLabel } from '../domain/speech';
import type { Repo } from '../storage/repo';

interface Props {
  repo: Repo;
  /** Usuário deste aparelho no grupo online (para saber o que pode excluir). */
  userId: string | null;
  /** Muda quando a sincronização altera os dados. */
  refreshKey: number;
  /** Avisa que a fila de envio pode ter mudado. */
  onChanged: () => void;
  onBack: () => void;
}

/** Tela 4: últimas 50 partidas. */
export function History({ repo, userId, refreshKey, onChanged, onBack }: Props) {
  const [items, setItems] = useState<MatchRecord[] | null>(null);
  const [error, setError] = useState(false);
  const [toDelete, setToDelete] = useState<MatchRecord | null>(null);

  useEffect(() => {
    let alive = true;
    repo
      .listMatches()
      .then((l) => alive && setItems(recentMatches(l)))
      .catch(() => alive && (setError(true), setItems([])));
    return () => {
      alive = false;
    };
  }, [repo, refreshKey]);

  async function remove(r: MatchRecord) {
    setToDelete(null);
    try {
      await repo.deleteMatch(r.id);
      setItems((prev) => (prev ?? []).filter((x) => x.id !== r.id));
      onChanged();
    } catch {
      setError(true);
    }
  }

  return (
    <main className="page">
      <button className="btn" onClick={onBack}>
        ← Voltar
      </button>
      <h1 className="logo">Histórico</h1>
      {error && <p className="error">Não foi possível acessar as partidas salvas neste aparelho.</p>}
      {items === null && <p>Carregando…</p>}
      {items?.length === 0 && !error && <p>Nenhuma partida salva ainda.</p>}
      <ul className="history">
        {items?.map((r) => {
          const s = recordScore(r);
          const w = recordWinner(r);
          return (
            <li className="card" key={r.id}>
              <div className="h-date">
                {formatDateTime(r.endedAt)}
                {r.status === 'abandoned' && <em> · encerrada antes do fim</em>}
              </div>
              <div className="h-teams">
                <span className={w === 'A' ? 'win' : ''}>{teamLabel(r.names.A)}</span>
                <strong className="h-score">
                  {s.A} x {s.B}
                </strong>
                <span className={w === 'B' ? 'win' : ''}>{teamLabel(r.names.B)}</span>
              </div>
              <div className="h-winner">
                {w ? `Vencedor: ${teamLabel(r.names[w])}` : 'Sem vencedor'}
              </div>
              {canDeleteRecord(r, userId) ? (
                <button className="btn btn-danger" onClick={() => setToDelete(r)}>
                  Excluir
                </button>
              ) : (
                <p className="legend">Registrada por outro membro do grupo: só ele pode excluir.</p>
              )}
            </li>
          );
        })}
      </ul>
      {toDelete && (
        <ConfirmDialog
          title="Excluir partida?"
          message={`${teamLabel(toDelete.names.A)} x ${teamLabel(toDelete.names.B)} (${formatDateTime(toDelete.endedAt)}) será apagada deste aparelho.`}
          confirmLabel="Excluir"
          onCancel={() => setToDelete(null)}
          onConfirm={() => void remove(toDelete)}
        />
      )}
    </main>
  );
}
