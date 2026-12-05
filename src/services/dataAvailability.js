/**
 * Datenverfügbarkeit – Finnhub fail-closed
 *
 * Finnhub-Daten werden nicht mehr direkt aus dem Browser abgerufen.
 * Bis der serverseitige Proxy freigegeben ist (Spezifikation
 * FINNHUB-PROXY-SPEZIFIKATION.md v3.3, Abschnitte 7 und 8, Schritt 0),
 * liefern alle Finnhub-abhängigen Funktionen „nicht verfügbar“ –
 * weder Mock- noch Ersatzwerte.
 */

export const FINNHUB_UNAVAILABLE_REASON =
  'Finnhub-Daten sind gesperrt, bis der serverseitige Proxy freigegeben ist. Es werden keine Ersatz- oder Zufallswerte angezeigt.';

export class DataUnavailableError extends Error {
  constructor(message = FINNHUB_UNAVAILABLE_REASON) {
    super(message);
    this.name = 'DataUnavailableError';
    this.unavailable = true;
  }
}

export function isDataUnavailableError(err) {
  return Boolean(err && err.unavailable === true);
}

/**
 * Sperre für alle Funktionen, die Finnhub-Optionsketten benötigen.
 * Wirft immer, solange die Route `option-chain` nicht freigegeben ist.
 */
export function assertFinnhubOptionsAvailable() {
  throw new DataUnavailableError();
}
