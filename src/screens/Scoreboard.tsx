import { useEffect, useRef, useState } from 'react';
import { derive } from '../domain/match';
import {
  confirmFlip,
  leftTeam,
  renameTeams,
  scorePoint,
  setSpeak,
  toggleManualSwap,
  undoPoint,
  type Match,
} from '../domain/session';
import { scoreSpeech, SWITCH_SPEECH, teamLabel, winSpeech, type TeamNames } from '../domain/speech';
import { acceptTap } from '../domain/tapGuard';
import type { Team } from '../domain/types';
import { ConfirmDialog, Modal } from '../components/Modal';
import { EditNamesDialog } from '../components/NamesForm';
import { TeamHalf } from '../components/TeamHalf';
import { playAlertBeep } from '../services/beep';
import { vibrate } from '../services/haptics';
import { speak, stopSpeaking } from '../services/speech';
import { createBrowserWakeLock } from '../services/wakeLock';

interface Props {
  match: Match;
  suggestions: string[];
  onChange: (m: Match) => void;
  /** Encerra a partida (já confirmado). */
  onEnd: () => void;
  /** Volta ao início sem encerrar a partida. */
  onHome: () => void;
  /** Ajusta nomes ao cadastro de jogadores ("joao" vira "João"). */
  canonicalize: (n: TeamNames) => TeamNames;
}

type Panel = 'none' | 'menu' | 'names' | 'end';

export function Scoreboard({ match, suggestions, onChange, onEnd, onHome, canonicalize }: Props) {
  const lastTap = useRef<number | null>(null);
  const [panel, setPanel] = useState<Panel>('none');
  const d = derive(match.rules);

  // Tela acesa durante o placar; pede de novo ao voltar para o app.
  useEffect(() => {
    const wl = createBrowserWakeLock();
    void wl.start();
    return () => void wl.stop();
  }, []);
  const { names, colors } = match;
  const voiceOn = match.rules.config.speak;

  const left = leftTeam(match, d.flipped);
  const right: Team = left === 'A' ? 'B' : 'A';
  const blocked = d.finished || d.pendingSwitch !== null;

  function tap(team: Team) {
    if (blocked) return;
    const now = performance.now();
    if (!acceptTap(now, lastTap.current)) return;
    lastTap.current = now;

    const next = scorePoint(match, team);
    onChange(next);

    const nd = derive(next.rules);
    const { points, firstServer, config } = next.rules;
    if (nd.finished && nd.winner) {
      vibrate([120, 80, 120]);
      if (config.speak) speak(winSpeech(next.names, nd.winner, points));
    } else if (nd.pendingSwitch !== null) {
      vibrate([300, 150, 300, 150, 300]);
      playAlertBeep();
      if (config.speak) speak(`${scoreSpeech(next.names, points, firstServer)}. ${SWITCH_SPEECH}`);
    } else {
      vibrate(40);
      if (config.speak) speak(scoreSpeech(next.names, points, firstServer));
    }
  }

  /** Atalho da barra: liga ou silencia a voz na hora (e corta a fala em andamento). */
  function toggleVoice() {
    if (voiceOn) stopSpeaking();
    onChange(setSpeak(match, !voiceOn));
  }

  function undo() {
    stopSpeaking();
    onChange(undoPoint(match));
  }

  const half = (team: Team) => (
    <TeamHalf
      label={`Dupla ${team}`}
      players={names[team]}
      points={d.score[team]}
      color={colors[team]}
      serving={d.server === team}
      disabled={blocked}
      onTap={() => tap(team)}
    />
  );

  return (
    <div className="board">
      <div className="halves">
        {half(left)}
        {half(right)}
      </div>

      <div className="toolbar">
        <button className="btn btn-tool" onClick={undo} disabled={match.rules.points.length === 0}>
          Desfazer
        </button>
        <button className="btn btn-tool" onClick={() => onChange(toggleManualSwap(match))}>
          Inverter lados
        </button>
        <button
          className={`btn btn-tool${voiceOn ? '' : ' voice-off'}`}
          onClick={toggleVoice}
          aria-pressed={!voiceOn}
          aria-label={voiceOn ? 'Silenciar a voz' : 'Ligar a voz'}
        >
          {voiceOn ? '🔊 Voz' : '🔇 Mudo'}
        </button>
        <button className="btn btn-tool" onClick={() => setPanel('menu')} aria-label="Abrir menu">
          ☰ Menu
        </button>
      </div>

      {d.pendingSwitch !== null && !d.finished && (
        <div className="switch-alert" role="alertdialog" aria-modal="true" aria-label="Virar de lado">
          <h2>VIRAR DE LADO!</h2>
          <p className="switch-score">
            {d.score[left]} <span>x</span> {d.score[right]}
          </p>
          <p className="switch-names">
            {teamLabel(names[left])} <span>x</span> {teamLabel(names[right])}
          </p>
          <div className="switch-actions">
            <button className="btn btn-primary btn-big" onClick={() => onChange(confirmFlip(match))}>
              Já viramos
            </button>
            <button className="btn btn-big" onClick={undo}>
              Desfazer último ponto
            </button>
          </div>
        </div>
      )}


      {panel === 'menu' && (
        <Modal title="Menu" onClose={() => setPanel('none')}>
          <div className="menu-list">
            <button className="btn" onClick={() => setPanel('names')}>
              Editar nomes
            </button>
            <button
              className="btn"
              onClick={toggleVoice}
            >
              Voz: {voiceOn ? 'ligada (desligar)' : 'desligada (ligar)'}
            </button>
            <button className="btn" onClick={onHome}>
              Voltar ao início
            </button>
            <button className="btn btn-danger" onClick={() => setPanel('end')}>
              Encerrar partida
            </button>
            <button className="btn" onClick={() => setPanel('none')}>
              Fechar
            </button>
          </div>
        </Modal>
      )}

      {panel === 'names' && (
        <EditNamesDialog
          names={names}
          suggestions={suggestions}
          onCancel={() => setPanel('none')}
          onSave={(n) => {
            onChange(renameTeams(match, canonicalize(n)));
            setPanel('none');
          }}
        />
      )}

      {panel === 'end' && (
        <ConfirmDialog
          title="Encerrar partida?"
          message="A partida em andamento será encerrada e não poderá ser retomada. Se já tiver pontos, fica no histórico como encerrada antes do fim."
          confirmLabel="Encerrar"
          onCancel={() => setPanel('none')}
          onConfirm={() => {
            stopSpeaking();
            setPanel('none');
            onEnd();
          }}
        />
      )}
    </div>
  );
}
