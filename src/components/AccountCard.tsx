import { useState } from 'react';
import type { SyncApi } from '../hooks/useSync';
import { ConfirmDialog } from './Modal';

/** Mostra quem está logado e deixa sair da conta neste aparelho. */
export function AccountCard({ sync }: { sync: SyncApi }) {
  const [confirming, setConfirming] = useState(false);
  if (!sync.account) return null;

  const warning =
    sync.pending > 0
      ? `Atenção: ${sync.pending} ${sync.pending === 1 ? 'partida ainda não foi enviada' : 'partidas ainda não foram enviadas'} e o envio será descartado. Conecte-se e sincronize antes de sair.`
      : 'As partidas já salvas continuam neste aparelho, mas ele deixa de sincronizar até você entrar de novo.';

  return (
    <section className="card">
      <h2 className="card-title">Conta</h2>
      <p className="legend">
        Você está logado como <strong>{sync.account.email}</strong>.
      </p>
      <button className="btn btn-wide" onClick={() => setConfirming(true)}>
        Sair da conta
      </button>
      {confirming && (
        <ConfirmDialog
          title="Sair da conta?"
          message={warning}
          confirmLabel="Sair da conta"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void sync.signOut();
          }}
        />
      )}
    </section>
  );
}
