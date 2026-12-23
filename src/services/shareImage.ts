import { readableText } from '../domain/colors';
import { formatDate, formatDuration } from '../domain/format';
import type { PlayerReport } from '../domain/playerStats';
import type { Row } from '../domain/standings';

/** Tamanho das imagens de compartilhamento. */
export const IMAGE_W = 1080;
export const IMAGE_H = 1350;

const FONT = `system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;

function canvas(): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = IMAGE_W;
  c.height = IMAGE_H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível');
  return { c, ctx };
}

function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Não foi possível gerar a imagem'))), 'image/png'),
  );
}

/** Escreve o texto reduzindo a fonte até caber em `maxWidth`. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight = 800,
  minSize = 24,
): void {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > minSize && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  ctx.fillText(text, x, y);
}

export interface WinCard {
  winnerNames: readonly [string, string];
  loserNames: readonly [string, string];
  winnerScore: number;
  loserScore: number;
  /** Cor da dupla vencedora. */
  color: string;
  endedAt: number;
  durationMs: number;
}

/** Imagem 1080x1350: LC-FTV, dupla vencedora, placar e data. */
export async function renderWinCard(d: WinCard): Promise<Blob> {
  const { c, ctx } = canvas();
  const fg = readableText(d.color);
  ctx.fillStyle = d.color;
  ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const cx = IMAGE_W / 2;

  fitText(ctx, 'LC-FTV', cx, 130, 900, 92, 900);
  fitText(ctx, 'VITÓRIA', cx, 330, 900, 64, 800);
  fitText(ctx, d.winnerNames[0], cx, 470, 960, 120, 900);
  fitText(ctx, d.winnerNames[1], cx, 600, 960, 120, 900);
  fitText(ctx, `${d.winnerScore} x ${d.loserScore}`, cx, 930, 960, 380, 900, 80);
  fitText(ctx, `contra ${d.loserNames[0]} e ${d.loserNames[1]}`, cx, 1060, 960, 56, 700);
  fitText(ctx, `${formatDate(d.endedAt)} · ${formatDuration(d.durationMs)}`, cx, 1230, 960, 48, 700);
  return toBlob(c);
}

export interface PlayerCard {
  name: string;
  filterLabel: string;
  report: PlayerReport;
  now: number;
}

/** Imagem 1080x1350 com o desempenho de um jogador: totais, parceiros e últimas partidas. */
export async function renderPlayerCard(d: PlayerCard): Promise<Blob> {
  const { c, ctx } = canvas();
  const { summary: s, partners, games } = d.report;
  ctx.fillStyle = '#0b0b0b';
  ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  const cx = IMAGE_W / 2;

  ctx.fillStyle = '#ffd400';
  fitText(ctx, 'LC-FTV', cx, 100, 900, 72, 900);
  ctx.fillStyle = '#ffffff';
  fitText(ctx, d.name, cx, 205, 980, 110, 900, 48);
  ctx.fillStyle = '#b0b0b0';
  fitText(ctx, `Desempenho · ${d.filterLabel}`, cx, 262, 960, 40, 700);

  // totais: duas linhas de 4 (a última célula da 2ª linha fica vazia)
  const cells: [string, string, boolean][] = [
    [String(s.games), 'jogos', false],
    [String(s.wins), 'vitórias', false],
    [String(s.losses), 'derrotas', false],
    [String(s.score), 'pontos', true],
    [String(s.pointsFor), 'pts feitos', false],
    [String(s.pointsAgainst), 'pts sofridos', false],
    [s.diff > 0 ? `+${s.diff}` : String(s.diff), 'saldo', false],
  ];
  const colW = (IMAGE_W - 60) / 4;
  cells.forEach(([value, label, accent], i) => {
    const x = 30 + colW * (i % 4) + colW / 2;
    const y = 360 + Math.floor(i / 4) * 150;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(30 + colW * (i % 4) + 6, y - 82, colW - 12, 134);
    ctx.fillStyle = accent ? '#ffd400' : '#ffffff';
    fitText(ctx, value, x, y + 6, colW - 40, 76, 900, 40);
    ctx.fillStyle = '#b0b0b0';
    fitText(ctx, label, x, y + 40, colW - 30, 28, 600, 18);
  });

  // com quem jogou (até 3)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd400';
  ctx.font = `800 38px ${FONT}`;
  ctx.fillText('Com quem jogou', 40, 614);
  ctx.fillStyle = '#b0b0b0';
  ctx.font = `700 28px ${FONT}`;
  ctx.textAlign = 'right';
  for (const [t, x] of [['J', 790], ['V', 900], ['D', 1010]] as const) ctx.fillText(t, x, 614);
  partners.slice(0, 3).forEach((p, i) => {
    const y = 636 + i * 72;
    ctx.fillStyle = i % 2 === 0 ? '#1a1a1a' : '#121212';
    ctx.fillRect(30, y, IMAGE_W - 60, 64);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    fitText(ctx, p.name, 50, y + 44, 640, 38, 700, 24);
    ctx.textAlign = 'right';
    ctx.font = `600 36px ${FONT}`;
    ctx.fillText(String(p.games), 790, y + 44);
    ctx.fillText(String(p.wins), 900, y + 44);
    ctx.fillText(String(p.losses), 1010, y + 44);
  });

  // últimas partidas (até 4)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd400';
  ctx.font = `800 38px ${FONT}`;
  ctx.fillText('Últimas partidas', 40, 900);
  games.slice(0, 4).forEach((g, i) => {
    const y = 925 + i * 90;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(30, y, IMAGE_W - 60, 82);
    ctx.fillStyle = g.won ? '#2e7d32' : '#c62828';
    ctx.fillRect(30, y, 14, 82);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `900 40px ${FONT}`;
    ctx.fillText(`${g.won ? 'V' : 'D'}  ${g.pointsFor} x ${g.pointsAgainst}`, 66, y + 54);
    fitText(
      ctx,
      `${g.partner ? `com ${g.partner.name}` : 'sem parceiro'} · contra ${g.opponents}`,
      350,
      y + 38,
      690,
      32,
      600,
      20,
    );
    ctx.fillStyle = '#b0b0b0';
    fitText(ctx, formatDate(g.endedAt), 350, y + 68, 690, 24, 600, 18);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#b0b0b0';
  fitText(ctx, `Vitória = 3 pontos para cada um da dupla · Atualizado em ${formatDate(d.now)}`, cx, 1316, 1000, 28, 600, 18);
  return toBlob(c);
}

export interface TableCard {
  kindLabel: string;
  filterLabel: string;
  rows: readonly Row[];
  now: number;
}

/** Imagem 1080x1350 com os 10 primeiros da classificação. */
export async function renderTableCard(d: TableCard): Promise<Blob> {
  const { c, ctx } = canvas();
  ctx.fillStyle = '#0b0b0b';
  ctx.fillRect(0, 0, IMAGE_W, IMAGE_H);
  ctx.textBaseline = 'alphabetic';

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd400';
  fitText(ctx, 'LC-FTV', IMAGE_W / 2, 110, 900, 84, 900);
  ctx.fillStyle = '#ffffff';
  fitText(ctx, `Classificação · ${d.kindLabel} · ${d.filterLabel}`, IMAGE_W / 2, 180, 960, 44, 700);

  // colunas: posição, nome, J, V, D, SG, Pts
  const X = { pos: 60, name: 130, j: 690, v: 772, d: 854, sg: 950, pts: 1030 };
  ctx.fillStyle = '#b0b0b0';
  ctx.font = `700 32px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('#', X.pos, 262);
  ctx.fillText('Nome', X.name, 262);
  ctx.textAlign = 'right';
  for (const [t, x] of [['J', X.j], ['V', X.v], ['D', X.d], ['SG', X.sg], ['Pts', X.pts]] as const) ctx.fillText(t, x, 262);

  const top = 290;
  const rowH = 96;
  if (d.rows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    fitText(ctx, 'Sem partidas no período', IMAGE_W / 2, 600, 900, 56, 700);
  }
  d.rows.slice(0, 10).forEach((r, i) => {
    const y = top + i * rowH;
    ctx.fillStyle = i % 2 === 0 ? '#1a1a1a' : '#121212';
    ctx.fillRect(30, y, IMAGE_W - 60, rowH - 8);
    const base = y + 62;
    ctx.fillStyle = r.position === 1 ? '#ffd400' : '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = `800 44px ${FONT}`;
    ctx.fillText(String(r.position), X.pos, base);
    fitText(ctx, r.name, X.name, base, X.j - X.name - 80, 44, 700, 26);
    ctx.textAlign = 'right';
    ctx.font = `600 40px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(r.games), X.j, base);
    ctx.fillText(String(r.wins), X.v, base);
    ctx.fillText(String(r.losses), X.d, base);
    ctx.fillText(r.diff > 0 ? `+${r.diff}` : String(r.diff), X.sg, base);
    ctx.fillStyle = '#ffd400';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText(String(r.score), X.pts, base);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#b0b0b0';
  fitText(ctx, `J jogos · V vitórias · D derrotas · SG saldo de pontos · Atualizado em ${formatDate(d.now)}`, IMAGE_W / 2, 1316, 1000, 28, 600, 18);
  return toBlob(c);
}
