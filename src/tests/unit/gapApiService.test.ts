// ============================================
// Gap API Service Unit Tests v3 – fail-closed
// ============================================

import { describe, it, expect } from 'vitest'
import { filterGaps, scanAllGaps, DEFAULT_GAP_FILTER } from '../../services/gapApiService.jsx'

// Feste Testdaten (nur für die Filterlogik, keine Anzeige in der App)
const SAMPLE_GAPS = [
  { ticker: 'AAA', prevClose: 100, gapPct: 4.5, gapDirection: 'UP', avgVolume20d: 1000000, atr14: 2, setupScore: 80 },
  { ticker: 'BBB', prevClose: 100, gapPct: 3.0, gapDirection: 'DOWN', avgVolume20d: 1000000, atr14: 2, setupScore: 60 },
  { ticker: 'CCC', prevClose: 100, gapPct: 6.0, gapDirection: 'UP', avgVolume20d: 1000000, atr14: 2, setupScore: 90 },
]

describe('Gap API Service', () => {
  it('meldet „nicht verfügbar“ statt Mock-Daten (fail-closed)', async () => {
    await expect(scanAllGaps(['AAPL', 'TSLA'])).rejects.toMatchObject({
      name: 'DataUnavailableError',
      unavailable: true,
    })
  })

  it('sollte Gaps nach Gap-Größe filtern', () => {
    const filtered = filterGaps(SAMPLE_GAPS, { ...DEFAULT_GAP_FILTER, minGapPct: 4 })
    expect(filtered.map(g => g.ticker).sort()).toEqual(['AAA', 'CCC'])
  })

  it('sollte Gaps nach Richtung filtern', () => {
    const filtered = filterGaps(SAMPLE_GAPS, { ...DEFAULT_GAP_FILTER, onlyLong: true })
    expect(filtered.every(g => g.gapDirection === 'UP')).toBe(true)
  })

  it('sollte nach Setup-Score sortieren', () => {
    const filtered = filterGaps(SAMPLE_GAPS, DEFAULT_GAP_FILTER)
    for (let i = 1; i < filtered.length; i++) {
      expect(filtered[i - 1].setupScore).toBeGreaterThanOrEqual(filtered[i].setupScore)
    }
  })
})
