import { useState } from 'react';
import { readableText } from '../domain/colors';
import { cleanName, colorsDiffer, isValidName, MAX_NAME_LENGTH, normalizeConfig } from '../domain/names';
import type { NewMatchInput } from '../domain/session';
import type { Config, Team } from '../domain/types';
import type { SyncView } from '../domain/sync';
import { SyncBadge } from '../components/SyncBadge';

export interface Remembered {
  config: Config;
  colors: Record<Team, string>;
}

interface Props {
  initial: Remembered;
  suggestions: string[];
  /** Há partida em andamento para continuar. */
  canContinue: boolean;
  onContinue: () => void;
  onHistory: () => void;
  onStandings: () => void;
  onGroup: () => void;
  /** Estado da sincronização; null se não há grupo. */
  syncView: SyncView | null;
  onStart: (input: NewMatchInput) => void;
}

const FIELDS: { key: string; label: string; team: Team }[] = [
  { key: 'a1', label: 'Jogador 1', team: 'A' },
  { key: 'a2', label: 'Jogador 2', team: 'A' },
  { key: 'b1', label: 'Jogador 1', team: 'B' },
  { key: 'b2', label: 'Jogador 2', team: 'B' },
];

export function NewMatch({ initial, suggestions, canContinue, onContinue, onHistory, onStandings, onGroup, syncView, onStart }: Props) {
  const [names, setNames] = useState<Record<string, string>>({ a1: '', a2: '', b1: '', b2: '' });
  const [colors, setColors] = useState(initial.colors);
  const [server, setServer] = useState<Team>('A');
  const [pointsToWin, setPointsToWin] = useState(String(initial.config.pointsToWin));
  const [winByTwo, setWinByTwo] = useState(initial.config.winByTwo);
  const [maxPoints, setMaxPoints] = useState(initial.config.maxPoints === null ? '' : String(initial.config.maxPoints));
  const [switchEvery, setSwitchEvery] = useState(String(initial.config.switchEvery));
  const [speak, setSpeak] = useState(initial.config.speak);
  const [errors, setErrors] = useState<string[]>([]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: string[] = [];
    if (!Object.values(names).every(isValidName)) errs.push('Preencha o nome dos quatro jogadores.');
    if (!colorsDiffer(colors.A, colors.B)) errs.push('As duplas não podem ter a mesma cor.');

    const win = Number(pointsToWin);
    const sw = Number(switchEvery);
    const max = maxPoints.trim() === '' ? null : Number(maxPoints);
    if (!Number.isInteger(win) || win < 1 || win > 99) errs.push('Pontos para vencer: use um número de 1 a 99.');
    if (!Number.isInteger(sw) || sw < 0 || sw > 99) errs.push('Troca de lado: use de 0 a 99 (0 desliga).');
    if (max !== null && (!Number.isInteger(max) || max <= win || max > 99))
      errs.push('Limite máximo: deve ser maior que os pontos para vencer (ou deixe vazio).');

    setErrors(errs);
    if (errs.length > 0) return;

    const config = normalizeConfig({ pointsToWin: win, winByTwo, maxPoints: max, switchEvery: sw, speak });
    const n = (k: string) => cleanName(names[k] as string);
    onStart({
      names: { A: [n('a1'), n('a2')], B: [n('b1'), n('b2')] },
      colors,
      firstServer: server,
      config,
    });
  }

  return (
    <main className="page">
      <h1 className="logo">LC-FTV</h1>
      <p className="subtitle">Placar de futevôlei</p>
      {syncView && <SyncBadge view={syncView} />}

      {canContinue && (
        <button type="button" className="btn btn-primary btn-wide" onClick={onContinue}>
          Continuar partida
        </button>
      )}

      <div className="pair-buttons">
        <button type="button" className="btn" onClick={onStandings}>
          Classificação
        </button>
        <button type="button" className="btn" onClick={onHistory}>
          Histórico
        </button>
        <button type="button" className="btn btn-group" onClick={onGroup}>
          Grupo online
        </button>
      </div>

      <form onSubmit={submit} noValidate>
        <datalist id="known-names">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>

        {(['A', 'B'] as Team[]).map((team) => (
          <fieldset className="card" key={team}>
            <legend>Dupla {team}</legend>
            {FIELDS.filter((f) => f.team === team).map((f) => (
              <label className="field" key={f.key}>
                <span>{f.label}</span>
                <input
                  value={names[f.key]}
                  maxLength={MAX_NAME_LENGTH}
                  list="known-names"
                  autoComplete="off"
                  required
                  onChange={(e) => setNames((p) => ({ ...p, [f.key]: e.target.value }))}
                />
              </label>
            ))}
            <label className="field color-field">
              <span>Cor da dupla</span>
              <input
                type="color"
                value={colors[team]}
                onChange={(e) => setColors((p) => ({ ...p, [team]: e.target.value }))}
              />
              <span
                className="color-chip"
                style={{ background: colors[team], color: readableText(colors[team]) }}
              >
                Aa
              </span>
            </label>
          </fieldset>
        ))}

        <fieldset className="card">
          <legend>Quem começa sacando</legend>
          <div className="segmented">
            {(['A', 'B'] as Team[]).map((t) => (
              <label key={t} className={server === t ? 'seg on' : 'seg'}>
                <input type="radio" name="server" checked={server === t} onChange={() => setServer(t)} />
                Dupla {t}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="card">
          <legend>Configurações</legend>
          <label className="field">
            <span>Pontos para vencer</span>
            <input inputMode="numeric" value={pointsToWin} onChange={(e) => setPointsToWin(e.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={winByTwo} onChange={(e) => setWinByTwo(e.target.checked)} />
            Vencer com 2 pontos de diferença
          </label>
          <label className="field">
            <span>Limite máximo de pontos (vazio = sem limite)</span>
            <input
              inputMode="numeric"
              value={maxPoints}
              placeholder="Sem limite"
              onChange={(e) => setMaxPoints(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Trocar de lado a cada X pontos somados (0 desliga)</span>
            <input inputMode="numeric" value={switchEvery} onChange={(e) => setSwitchEvery(e.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} />
            Falar o placar em voz alta
          </label>
        </fieldset>

        {errors.length > 0 && (
          <ul className="error" role="alert">
            {errors.map((er) => (
              <li key={er}>{er}</li>
            ))}
          </ul>
        )}

        <button type="submit" className="btn btn-primary btn-wide">
          Começar jogo
        </button>
      </form>
    </main>
  );
}
