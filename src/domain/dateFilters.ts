export type DateFilter = 'today' | 'month' | 'all';

export const FILTER_LABELS: Record<DateFilter, string> = {
  today: 'Hoje',
  month: 'Este mês',
  all: 'Geral',
};

/** O instante `ts` cai dentro do filtro, no fuso do aparelho, em relação a `now`? */
export function inFilter(ts: number, filter: DateFilter, now: number): boolean {
  if (filter === 'all') return true;
  const d = new Date(ts);
  const n = new Date(now);
  const sameMonth = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth();
  return filter === 'month' ? sameMonth : sameMonth && d.getDate() === n.getDate();
}
