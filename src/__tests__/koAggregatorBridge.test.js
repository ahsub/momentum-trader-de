import { describe, it, expect, vi, afterEach } from 'vitest';
import { filterLeapCandidates, filterPmccCandidates } from '../services/koAggregatorBridge';

const mockTickers = [
  { symbol: 'AAPL', price: 225, ema200: 200, sma50: 210, sma200: 200, rsi14: 55, hvp: 25, compositeScore: 85, regime: 'BULL_QUIET' },
  { symbol: 'TSLA', price: 180, ema200: 200, sma50: 190, sma200: 200, rsi14: 75, hvp: 55, compositeScore: 60, regime: 'BULL_VOLATILE' },
  { symbol: 'MSFT', price: 425, ema200: 400, sma50: 410, sma200: 400, rsi14: 58, hvp: 20, compositeScore: 90, regime: 'BULL_QUIET' },
  { symbol: 'META', price: 300, ema200: 310, sma50: 305, sma200: 310, rsi14: 50, hvp: 30, compositeScore: 80, regime: 'BEAR_QUIET' },
];

describe('KO Aggregator Bridge', () => {
  it('filters LEAP candidates correctly', () => {
    expect(filterLeapCandidates(mockTickers).map(r => r.symbol)).toEqual(['AAPL', 'MSFT']);
  });
  it('filters PMCC candidates with looser criteria', () => {
    expect(filterPmccCandidates(mockTickers).map(r => r.symbol)).toEqual(['AAPL', 'MSFT']);
  });
  it('excludes tickers below EMA200', () => {
    expect(filterLeapCandidates(mockTickers).find(r => r.symbol === 'META')).toBeUndefined();
  });
});

// ─── Fail-closed: kein Finnhub-Fallback (Quote/Candles) ─────────────────────
describe('KO Aggregator Bridge – fail-closed ohne Finnhub', () => {
  const setup = async (fetchImpl) => {
    vi.resetModules();
    // Ein gesetzter Schlüssel darf keinen Finnhub-Aufruf mehr auslösen
    // (der frühere Code rief Finnhub genau dann auf).
    vi.stubEnv('VITE_FINNHUB_KEY', 'test-key-not-real');
    const fetchMock = vi.fn(fetchImpl);
    vi.stubGlobal('fetch', fetchMock);
    const { fetchKoAggregatorData } = await import('../services/koAggregatorBridge');
    return { fetchKoAggregatorData, fetchMock };
  };

  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  const expectNoFinnhub = (fetchMock) => {
    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.some(u => u.includes('finnhub'))).toBe(false);
    expect(urls).toHaveLength(2); // nur Primärquelle und GitHub-Backup
  };

  it('liefert [] und ruft Finnhub nicht auf, wenn beide Quellen fehlschlagen', async () => {
    const { fetchKoAggregatorData, fetchMock } = await setup(() => Promise.reject(new Error('offline')));
    await expect(fetchKoAggregatorData()).resolves.toEqual([]);
    expectNoFinnhub(fetchMock);
  });

  it('liefert [] und ruft Finnhub nicht auf, wenn beide Quellen keine verwertbaren Daten haben', async () => {
    const { fetchKoAggregatorData, fetchMock } = await setup(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) })
    );
    await expect(fetchKoAggregatorData()).resolves.toEqual([]);
    expectNoFinnhub(fetchMock);
  });
});
