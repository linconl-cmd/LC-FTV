import { useState } from 'react';
import { cleanName, isValidName, MAX_NAME_LENGTH } from '../domain/names';
import type { TeamNames } from '../domain/speech';
import { Modal } from './Modal';

interface Props {
  names: TeamNames;
  suggestions: string[];
  onSave: (names: TeamNames) => void;
  onCancel: () => void;
}

/** Modal para editar os quatro nomes durante a partida. */
export function EditNamesDialog({ names, suggestions, onSave, onCancel }: Props) {
  const [v, setV] = useState<string[]>([...names.A, ...names.B]);
  const ok = v.every(isValidName);
  const set = (i: number, s: string) => setV((p) => p.map((x, j) => (j === i ? s : x)));
  const labels = ['Dupla A, jogador 1', 'Dupla A, jogador 2', 'Dupla B, jogador 1', 'Dupla B, jogador 2'];

  return (
    <Modal title="Editar nomes" onClose={onCancel}>
      <datalist id="edit-names">
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {labels.map((label, i) => (
        <label className="field" key={label}>
          <span>{label}</span>
          <input
            value={v[i]}
            maxLength={MAX_NAME_LENGTH}
            list="edit-names"
            onChange={(e) => set(i, e.target.value)}
          />
        </label>
      ))}
      {!ok && <p className="error">Preencha os quatro nomes.</p>}
      <div className="modal-actions">
        <button className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="btn btn-primary"
          disabled={!ok}
          onClick={() => {
            const c = v.map(cleanName);
            onSave({ A: [c[0] as string, c[1] as string], B: [c[2] as string, c[3] as string] });
          }}
        >
          Salvar
        </button>
      </div>
    </Modal>
  );
}
