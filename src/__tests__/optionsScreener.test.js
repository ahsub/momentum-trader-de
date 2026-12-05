import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validatePmccWidthRule,
  screenLeapCandidates,
  screenPmccCandidates,
  screenZebraCandidates,
  screenPutDiagonalCandidates,
  screenCollaredLeapCandidates,
  screenIronCondorCandidates,
} from '../services/optionsScreener';
import { screenCspCandidates } from '../services/cspScreener';
import { screenCcCandidates } from '../services/ccScreener';
import { screenAtmNaCandidates } from '../services/atmNaScreener';
import { screenProtectiveCollarCandidates } from '../services/protectiveCollarScreener';
import { screenWeeklyCandidates } from '../services/weeklyScreener';
import { getOptionLiquidity, getStockLiquidity } from '../services/liquidityService';
import * as bridge from '../services/koAggregatorBridge';

vi.mock('../services/koAggregatorBridge', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, fetchKoAggregatorData: vi.fn() };
});

const SAMPLE = [
  { symbol: 'AAPL', price: 225, compositeScore: 85, ema200: 200, sma50: 210, sma200: 200, rsi14: 55, hvp: 25, regime: 'BULL_QUIET' },
];

describe('Options Screener', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bridge.fetchKoAggregatorData.mockResolvedValue(SAMPLE);
  });

  it('validates a correct PMCC setup', () => {
    const r = validatePmccWidthRule({ width: 25, netDebit: 20 });
    expect(r.valid).toBe(true); expect(r.widthRule).toBe(5); expect(r.maxProfit).toBe(500);
  });
  it('rejects width <= netDebit', () => {
    const r = validatePmccWidthRule({ width: 15, netDebit: 20 });
    expect(r.valid).toBe(false); expect(r.widthRule).toBe(-5);
  });
  it('handles missing data', () => {
    const r = validatePmccWidthRule({});
    expect(r.valid).toBe(false); expect(r.reason).toBe('Missing data');
  });
});

describe('Fail-closed: Finnhub-abhängige Strategien', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bridge.fetchKoAggregatorData.mockResolvedValue(SAMPLE);
  });

  const screeners = {
    LEAP: () => screenLeapCandidates(),
    PMCC: () => screenPmccCandidates(),
    ZEBRA: () => screenZebraCandidates(),
    PUT_DIAGONAL: () => screenPutDiagonalCandidates(),
    COLLARED_LEAP: () => screenCollaredLeapCandidates(),
    IRON_CONDOR: () => screenIronCondorCandidates(),
    CSP: () => screenCspCandidates(),
    CC: () => screenCcCandidates([]),
    ATM_NA: () => screenAtmNaCandidates(),
    PROTECTIVE_COLLAR: () => screenProtectiveCollarCandidates([]),
    WEEKLY: () => screenWeeklyCandidates(),
  };

  it('deckt alle elf Strategiepfade ab', () => {
    expect(Object.keys(screeners)).toHaveLength(11);
  });

  for (const [name, run] of Object.entries(screeners)) {
    it(`${name}: meldet „nicht verfügbar“ statt Mock-Werten`, async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await expect(run()).rejects.toMatchObject({ name: 'DataUnavailableError', unavailable: true });
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });
  }

  it('Liquidität: liefert null statt Mock- oder Hashwerten', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await expect(getOptionLiquidity('AAPL', 200, '2027-01-15', 'CALL')).resolves.toBeNull();
    await expect(getStockLiquidity('AAPL')).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
