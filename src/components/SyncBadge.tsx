import { syncLabel, type SyncView } from '../domain/sync';

/** "Offline", "Pendente: X partidas" ou "Sincronizado". */
export function SyncBadge({ view }: { view: SyncView }) {
  const { kind, text } = syncLabel(view);
  return (
    <span className={`sync-badge sync-${kind}`} role="status">
      <span className="sync-dot" aria-hidden="true" />
      {text}
    </span>
  );
}
