// ═══════════════════════════════════════════════════════════════════════════
// KO AGGREGATOR BRIDGE v3 — Schema v3 kompatibel (40 Felder, Doppelpunkte in Keys)
// Quellen: master_market_data (primary) → GitHub Fallback (Finnhub-Fallback gesperrt, fail-closed)
// ═══════════════════════════════════════════════════════════════════════════

const MASTER_ENDPOINT = 'https://ko-sync.ahildebrand.workers.dev/public/master_market_data';
const GITHUB_FALLBACK = 'https://raw.githubusercontent.com/ahsub/ko-aggregator/main/backups/tr_backup_latest.json';

const CACHE_TTL = 5 * 60 * 1000;
let cache = null;
let cacheTime = 0;
let metaCache = null;
let marketCache = null;

// ═══════════════════════════════════════════════════════════════════════════
// PRIMARY: master_market_data (ko-sync Worker) — Schema v3
// ═══════════════════════════════════════════════════════════════════════════

export async function fetchKoAggregatorData() {
  const now = Date.now();
  if (cache && now - cacheTime < CACHE_TTL) return cache;

  // 1. Primär: master_market_data vom ko-sync Worker
  try {
    const res = await fetch(MASTER_ENDPOINT);
    if (res.ok) {
      const data = await res.json();
      const normalized = normalizeMasterData(data);
      if (normalized.length > 0) {
        cache = normalized;
        cacheTime = now;
        console.log(`[KO-Bridge] ✅ ${normalized.length} Ticker aus master_market_data (Schema ${metaCache?.schema || '?'})`);
        return cache;
      }
    }
  } catch (err) {
    console.warn('[KO-Bridge] master_market_data fehlgeschlagen:', err.message);
  }

  // 2. Sekundär: GitHub Backup (Schema v3 oder legacy)
  try {
    const res = await fetch(GITHUB_FALLBACK);
    const backup = await res.json();

    // Schema v3: backup.data mit market-Block
    if (backup.data && backup.data.tickers) {
      cache = normalizeMasterData(backup);
      cacheTime = now;
      console.log(`[KO-Bridge] ⚠️ Fallback v3: ${cache.length} Ticker`);
      return cache;
    }

    // Legacy: backup.keys mit snapshot-Keys
    const marketKey = Object.keys(backup.keys || {}).find(k =>
      k.includes('market:snapshot') || k.startsWith('market-snapshot-')
    );
    if (marketKey && backup.keys[marketKey]?.tickers) {
      cache = normalizeKoData(backup.keys[marketKey].tickers);
      cacheTime = now;
      console.log(`[KO-Bridge] ⚠️ Fallback legacy: ${cache.length} Ticker (${marketKey})`);
      return cache;
    }

    // Ultra-legacy: direktes Array
    const legacy = normalizeKoData(backup);
    if (legacy.length > 0) {
      cache = legacy;
      cacheTime = now;
      return cache;
    }
  } catch (err2) {
    console.warn('[KO-Bridge] GitHub-Fallback fehlgeschlagen:', err2.message);
  }

  // 3. Kein weiterer Fallback: Finnhub ist gesperrt (fail-closed), bis der
  //    serverseitige Proxy freigegeben ist. Ergebnis: keine Marktdaten.
  return await fetchFinnhubMarketData();
}

// ═══════════════════════════════════════════════════════════════════════════
// OPTIONS WATCHLIST
// ═══════════════════════════════════════════════════════════════════════════

export async function fetchOptionsWatchlist() {
  try {
    const res = await fetch(MASTER_ENDPOINT);
    if (!res.ok) return [];
    const data = await res.json();
    const master = data.data || data;
    const list = master.optionsWatchlist || [];
    return list.map(o => ({
      symbol: o.sym || o.symbol,
      strategy: o.strategy || o.strat,
      price: parseFloat(o.price || 0),
      score: parseFloat(o.score || 0),
      ki: o.ki || null,
      atr: parseFloat(o.atr || 0),
      dte: o.dte || null,
      source: 'Aggregator'
    })).filter(o => o.symbol);
  } catch (e) {
    console.warn('[KO-Bridge] OptionsWatchlist fehlgeschlagen:', e);
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// META & MARKET
// ═══════════════════════════════════════════════════════════════════════════

export function getMarketMeta() {
  return metaCache || {
    lastTradingDay: null,
    errors: null,
    schema: null,
    generated: null
  };
}

export function getMarketBlock() {
  return marketCache || null;
}

// ═══════════════════════════════════════════════════════════════════════════
// NORMALIZER: master_market_data → Frontend-Schema (Schema v3)
// ═══════════════════════════════════════════════════════════════════════════

function normalizeMasterData(raw) {
  // Schema v3: { data: { tickers: [...], meta: {...}, market: {...} } }
  // oder legacy: { tickers: [...], meta: {...} }
  const master = raw.data || raw;
  const tickers = master.tickers || master.data?.tickers || [];
  const meta = master.meta || {};
  const market = master.market || {};

  // Meta-Cache
  metaCache = {
    lastTradingDay: meta.last_trading_day || meta.lastTradingDay || null,
    errors: meta.errors || null,
    schema: (master.schema && typeof master.schema === 'object'
      ? (master.schema.version || JSON.stringify(master.schema))
      : (master.schema || null)),
    generated: meta.generated || null,
    runId: meta.run_id || null,
    tickerCount: meta.ticker_count || tickers.length,
    fieldCount: meta.field_count || null
  };

  // Market-Cache für UIQ-Bridge
  marketCache = market;

  // Lazy-Load UIQ-Bridge mit Market-Daten
  if (typeof window !== 'undefined' && Object.keys(market).length > 0) {
    import('./uiqBridge').then(({ setMarketMeta, resolveUiqFromMarketBlock }) => {
      setMarketMeta(market);
      const uiq = resolveUiqFromMarketBlock(market);
      console.log(`[KO-Bridge] [MARKET] ✅ Regime: ${uiq.regime} | CSP-Timing: ${uiq.cspTiming?.signal || '?'}`);
    }).catch(err => {
      // UIQ-Bridge nicht verfügbar — nicht kritisch
    });
  }

  return tickers.map(t => {
    const price = parseFloat(t.price || t.close || 0);

    return {
      // Identität
      symbol: t.sym || t.symbol || t.ticker,
      name: t.name || null,
      price,

      // Scores
      compositeScore: parseFloat(t.scoreCsp || t.scoreCc || t.score || t.compositeScore || 0),
      scoreCsp: parseFloat(t.scoreCsp || 0),
      scoreCc: parseFloat(t.scoreCc || 0),

      // Trend (EMA / SMA)
      ema20: parseFloat(t.ema20 || t.EMA20 || 0),
      ema50: parseFloat(t.ema50 || t.EMA50 || 0),
      ema200: parseFloat(t.ema200 || t.EMA200 || 0),
      sma50: parseFloat(t.sma50 || t.SMA50 || 0),
      sma150: parseFloat(t.sma150 || t.SMA150 || 0),
      sma200: parseFloat(t.sma200 || t.SMA200 || 0),

      // Momentum
      rsi14: parseFloat(t.rsi14 || t.rsi || t.RSI || 50),
      macdLine: parseFloat(t.macdLine || t.macd || 0),
      macdSignal: parseFloat(t.macdSignal || 0),

      // Volatilität
      hvp: parseFloat(t.hvp || t.HVP || t.histVolPct || 30),
      atr14: parseFloat(t.atr14 || t.atr || t.ATR || 0),
      ivAtm: parseFloat(t.ivAtm || t.iv_atm || 0),
      ivExpiry: t.ivExpiry || t.iv_expiry || null,
      ivRank: parseFloat(t.ivRank || t.iv_rank || 0),
      ivPercentile: parseFloat(t.ivPercentile || t.iv_percentile || 0),

      // Regime & Marktstruktur
      regime: t.regime || t.markovRegime || t.trend || 'UNKNOWN',
      zScore: parseFloat(t.zScore || t.z_score || 0),
      pocLevel: parseFloat(t.pocLevel || t.poc_level || 0),
      distToPocPct: parseFloat(t.distToPocPct || t.dist_to_poc_pct || 0),
      regTrend: t.regTrend || t.reg_trend || '',
      regBaseline: parseFloat(t.regBaseline || t.reg_baseline || 0),
      chanHigh3sd: parseFloat(t.chanHigh3sd || t.chan_high_3sd || 0),
      chanLow3sd: parseFloat(t.chanLow3sd || t.chan_low_3sd || 0),

      // VCP / Technische Qualität
      vcpVolContraction: parseFloat(t.vcpVolContraction || t.vcp_vol_contraction || 0),
      vcpBreakoutVol: parseFloat(t.vcpBreakoutVol || t.vcp_breakout_vol || 0),
      tightnessPct: parseFloat(t.tightnessPct || t.tightness_pct || 0),
      dist200: parseFloat(t.dist200 || t.dist_200 || 0),
      bbPos: parseFloat(t.bbPos || t.bb_pos || 0),

      // Risiko-Indikatoren
      nearestSellStopPct: parseFloat(t.nearestSellStopPct || t.nearest_sell_stop_pct || 0),
      squeezeRisk: parseFloat(t.squeezeRisk || t.squeeze_risk || 0),
      overheat: parseFloat(t.overheat || 0),

      // Fundamentale Daten
      sectors: t.sectors || t.sector || t.industry || '',
      marketCap: parseFloat(t.marketCap || t.market_cap || 0),

      // Schema v3: Neue Felder (falls vorhanden)
      epsRating: parseFloat(t.epsRating || t.eps_rating || 0),
      rsRating: parseFloat(t.rsRating || t.rs_rating || 0),
      salesGrowth: parseFloat(t.salesGrowth || t.sales_growth || 0),
      earningsGrowth: parseFloat(t.earningsGrowth || t.earnings_growth || 0),
      roe: parseFloat(t.roe || 0),
      margin: parseFloat(t.margin || 0),

      // Meta
      timestamp: metaCache.lastTradingDay || new Date().toISOString(),
      source: 'Aggregator'
    };
  }).filter(t => t.symbol && t.price > 0);
}

// ═══════════════════════════════════════════════════════════════════════════
// LEGACY NORMALIZER
// ═══════════════════════════════════════════════════════════════════════════

function normalizeKoData(raw) {
  const arr = Array.isArray(raw) ? raw : raw?.data || raw?.tickers || [];
  return arr.map(t => ({
    symbol: t.symbol || t.sym || t.ticker || t.name,
    name: t.name || null,
    price: parseFloat(t.price || t.close || 0),
    compositeScore: parseFloat(t.compositeScore || t.score || t.scoreCsp || t.scoreCc || t.trendScore || 0),
    scoreCsp: parseFloat(t.scoreCsp || 0),
    scoreCc: parseFloat(t.scoreCc || 0),
    ema20: parseFloat(t.ema20 || t.EMA20 || 0),
    ema50: parseFloat(t.ema50 || t.EMA50 || 0),
    ema200: parseFloat(t.ema200 || t.EMA200 || 0),
    rsi14: parseFloat(t.rsi14 || t.rsi || t.RSI || 50),
    hvp: parseFloat(t.hvp || t.HVP || t.volatility || 30),
    regime: t.regime || t.markovRegime || t.trend || 'UNKNOWN',
    sma50: parseFloat(t.sma50 || t.SMA50 || 0),
    sma200: parseFloat(t.sma200 || t.SMA200 || 0),
    atr14: parseFloat(t.atr14 || t.ATR14 || t.atr || 0),
    ivAtm: parseFloat(t.ivAtm || 0),
    ivRank: parseFloat(t.ivRank || 0),
    sectors: t.sectors || t.sector || '',
    timestamp: t.timestamp || new Date().toISOString(),
    source: 'Backup'
  })).filter(t => t.symbol && t.price > 0);
}

// ═══════════════════════════════════════════════════════════════════════════
// FINNHUB FALLBACK
// ═══════════════════════════════════════════════════════════════════════════

async function fetchFinnhubMarketData() {
  // Fail-closed: kein direkter Browseraufruf an Finnhub (Quote/Candles), bis
  // der serverseitige Proxy freigegeben ist. Ohne Aggregator- und Backup-Daten
  // gibt es keine Marktdaten.
  console.warn('[KO-Bridge] Keine Aggregator-Daten; Finnhub-Fallback gesperrt — keine Marktdaten verfügbar');
  return [];
}

// ═══════════════════════════════════════════════════════════════════════════
// FILTER (angepasst an Aggregator-Felder)
// ═══════════════════════════════════════════════════════════════════════════

export function filterLeapCandidates(tickers) {
  return tickers.filter(t => {
    const trendOk = t.price > t.ema200 && (t.sma50 > t.sma200 || t.regTrend === 'Bullish');
    const scoreOk = (t.compositeScore >= 70) || (t.scoreCsp >= 70);
    const rsiOk = t.rsi14 >= 45 && t.rsi14 <= 62;
    const hvpOk = t.hvp < 40;
    const regimeOk = t.regime?.toLowerCase().includes('bull') || t.regime === 'BULL_QUIET' || t.regime === 'BULL';
    return trendOk && scoreOk && rsiOk && hvpOk && regimeOk;
  });
}

export function filterPmccCandidates(tickers) {
  return tickers.filter(t => {
    const trendOk = t.price > t.ema200 && (t.sma50 > t.sma200 || t.regTrend === 'Bullish');
    const scoreOk = (t.compositeScore >= 65) || (t.scoreCc >= 65);
    const rsiOk = t.rsi14 >= 40 && t.rsi14 <= 65;
    const hvpOk = t.hvp < 45;
    return trendOk && scoreOk && rsiOk && hvpOk;
  });
}

export function filterZebraCandidates(tickers) {
  return tickers.filter(t => {
    const trendOk = t.price > t.ema200 && (t.sma50 > t.sma200 || t.regTrend === 'Bullish');
    const scoreOk = (t.compositeScore >= 60) || (t.scoreCsp >= 60);
    const rsiOk = t.rsi14 >= 50 && t.rsi14 <= 70;
    const hvpOk = t.hvp >= 20 && t.hvp < 50;
    return trendOk && scoreOk && rsiOk && hvpOk;
  });
}

export function filterPutDiagonalCandidates(tickers) {
  return tickers.filter(t => {
    const trendNeutral = t.rsi14 >= 35 && t.rsi14 <= 55;
    const supportOk = t.price > t.ema50;
    const hvpOk = t.hvp >= 25 && t.hvp < 55;
    const scoreOk = (t.compositeScore >= 55) || (t.scoreCc >= 55);
    return trendNeutral && supportOk && hvpOk && scoreOk;
  });
}

export function filterCollaredLeapCandidates(tickers) {
  return tickers.filter(t => {
    const trendOk = t.price > t.ema200;
    const scoreOk = (t.compositeScore >= 65) || (t.scoreCsp >= 65);
    const rsiOk = t.rsi14 >= 45 && t.rsi14 <= 65;
    const hvpOk = t.hvp >= 15 && t.hvp < 45;
    return trendOk && scoreOk && rsiOk && hvpOk;
  });
}

export function filterIronCondorCandidates(tickers) {
  return tickers.filter(t => {
    const rangeOk = t.rsi14 >= 40 && t.rsi14 <= 60;
    const hvpOk = t.hvp >= 30 && t.hvp < 60;
    const atrOk = t.atr14 / t.price < 0.03;
    const scoreOk = t.compositeScore >= 50;
    return rangeOk && hvpOk && atrOk && scoreOk;
  });
}
