// ============================================
// Gap API Service – fail-closed
// ============================================
// Die Gap-Daten kamen bisher direkt aus dem Browser von Finnhub (/quote),
// bei Fehlern ersetzt durch feste Mock-Werte. Bis der serverseitige Proxy
// freigegeben ist, meldet scanAllGaps „nicht verfügbar“; es gibt keine
// Mock-Daten mehr.

import { DataUnavailableError } from './dataAvailability'

export async function scanAllGaps() {
  throw new DataUnavailableError()
}

export function filterGaps(gaps, filter) {
  return gaps
    .filter(g => {
      if (Math.abs(g.gapPct) < filter.minGapPct) return false
      if (Math.abs(g.gapPct) > filter.maxGapPct) return false
      if (g.avgVolume20d < filter.minAvgVolume && g.avgVolume20d > 0) return false
      const atrPct = (g.atr14 / g.prevClose) * 100
      if (atrPct > filter.maxAtrPct && atrPct > 0) return false
      if (filter.onlyLong && g.gapDirection === 'DOWN') return false
      return true
    })
    .sort((a, b) => b.setupScore - a.setupScore)
}

export const DEFAULT_GAP_FILTER = {
  minGapPct: 2,
  maxGapPct: 15,
  minAvgVolume: 500000,
  maxAtrPct: 5,
  onlyLong: false,
}
