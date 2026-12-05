/**
 * Liquidity Service – OI, Volume, Bid-Ask-Spread
 * Ampel-System: Grün (liquid) / Gelb (mittel) / Rot (illiquid)
 *
 * Fail-closed: Die Daten kamen bisher direkt aus dem Browser von Finnhub
 * (Optionskette, Quote). Bis der serverseitige Proxy freigegeben ist, liefern
 * beide Funktionen `null` = nicht verfügbar. Es gibt keine Mock- oder
 * Hashwerte mehr; die frühere Ausweisung solcher Werte als „Finnhub“ entfällt.
 */

export async function getOptionLiquidity() {
  return null;
}

export async function getStockLiquidity() {
  return null;
}

export function getLiquidityColor(status) {
  return { LIQUID: 'text-emerald-400', MODERATE: 'text-amber-400', ILLIQUID: 'text-red-400' }[status] || 'text-slate-400';
}

export function getLiquidityBg(status) {
  return { LIQUID: 'bg-emerald-500/10', MODERATE: 'bg-amber-500/10', ILLIQUID: 'bg-red-500/10' }[status] || 'bg-slate-800';
}

export function getLiquidityIcon(status) {
  return { LIQUID: '🟢', MODERATE: '🟡', ILLIQUID: '🔴' }[status] || '⚪';
}
