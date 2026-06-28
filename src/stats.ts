/**
 * stats.ts — Aggregate savings statistics from JSONL exchange log.
 * Mirrors Python context_compiler2/stats.py
 */

import { loadExchanges } from './observability.js';

// Pricing: AI credits per 1M tokens — (input, output)
type ModelPricing = [string, number, number];

const MODEL_PRICING: ModelPricing[] = [
  ['claude-haiku',             100,    500],
  ['claude-opus-4.6-fast',   3000,  15000],
  ['claude-opus',              500,   2500],
  ['claude-sonnet',            300,   1500],
  ['gemini-3.5-flash',         150,    900],
  ['gemini-3.1-pro',           200,   1200],
  ['gemini-3-flash',            50,    300],
  ['gemini-2.5-pro',           125,   1000],
  ['gpt-5-mini',                25,    200],
  ['gpt-5.4-mini',              75,    450],
  ['gpt-5.3-codex',            175,   1400],
  ['gpt-5.4',                  250,   1500],
  ['gpt-5.5',                  500,   3000],
  ['gpt-5',                    500,   3000],
  ['o1-mini',                   50,    200],
  ['o1',                       150,    600],
  ['o3-mini',                   50,    200],
  ['o3',                       150,    600],
  ['o4-mini',                   50,    200],
];
const DEFAULT_PRICING: [number, number] = [300, 1500];

function modelPrice(model: string): [number, number] {
  const m = model.toLowerCase();
  for (const [key, inp, out] of MODEL_PRICING) {
    if (m.includes(key)) return [inp, out];
  }
  return DEFAULT_PRICING;
}

function tokenCostCredits(tokens: number, creditsPerMillion: number): number {
  return (tokens / 1_000_000) * creditsPerMillion;
}

export interface ModeStats {
  requests: number;
  tokensBefore: number;
  tokensAfter: number;
  tokensSaved: number;
  avgSavingsPct: number;
  costWithoutCredits: number;
  costWithCredits: number;
  costSavedCredits: number;
}

export interface Stats {
  totalRequests: number;
  totalTokensBefore: number;
  totalTokensAfter: number;
  totalTokensSaved: number;
  avgSavingsPct: number;
  costWithoutCc2Credits: number;
  costWithCc2Credits: number;
  costSavedCredits: number;
  byMode: Record<string, ModeStats>;
}

export function computeStats(): Stats {
  const exchanges = loadExchanges();

  const empty: Stats = {
    totalRequests: 0,
    totalTokensBefore: 0,
    totalTokensAfter: 0,
    totalTokensSaved: 0,
    avgSavingsPct: 0,
    costWithoutCc2Credits: 0,
    costWithCc2Credits: 0,
    costSavedCredits: 0,
    byMode: {},
  };

  if (exchanges.length === 0) return empty;

  let totalBefore = 0;
  let totalAfter = 0;
  let costWithout = 0;
  let costWith = 0;

  const byMode: Record<string, ModeStats> = {};

  for (const e of exchanges) {
    const [mainInpPrice] = modelPrice(e.model);
    const [extInpPrice, extOutPrice] = e.extractionModel
      ? modelPrice(e.extractionModel)
      : [0, 0];

    const eCostWithout = tokenCostCredits(e.tokensBefore, mainInpPrice);
    const eExtractionCost =
      tokenCostCredits(e.extractionUsage.inputTokens, extInpPrice) +
      tokenCostCredits(e.extractionUsage.outputTokens, extOutPrice);
    const eCostWith = tokenCostCredits(e.tokensAfter, mainInpPrice) + eExtractionCost;

    totalBefore += e.tokensBefore;
    totalAfter += e.tokensAfter;
    costWithout += eCostWithout;
    costWith += eCostWith;

    const mode = e.mode || 'unknown';
    if (!byMode[mode]) {
      byMode[mode] = {
        requests: 0,
        tokensBefore: 0,
        tokensAfter: 0,
        tokensSaved: 0,
        avgSavingsPct: 0,
        costWithoutCredits: 0,
        costWithCredits: 0,
        costSavedCredits: 0,
      };
    }
    byMode[mode].requests += 1;
    byMode[mode].tokensBefore += e.tokensBefore;
    byMode[mode].tokensAfter += e.tokensAfter;
    byMode[mode].tokensSaved += e.tokensSaved;
    byMode[mode].costWithoutCredits += eCostWithout;
    byMode[mode].costWithCredits += eCostWith;
    byMode[mode].costSavedCredits += eCostWithout - eCostWith;
  }

  // Compute avgSavingsPct per mode
  for (const m of Object.values(byMode)) {
    m.avgSavingsPct = m.tokensBefore
      ? Math.round((m.tokensSaved / m.tokensBefore) * 100 * 100) / 100
      : 0;
  }

  const totalSaved = totalBefore - totalAfter;
  const avgSavingsPct = totalBefore
    ? Math.round((totalSaved / totalBefore) * 100 * 100) / 100
    : 0;

  return {
    totalRequests: exchanges.length,
    totalTokensBefore: totalBefore,
    totalTokensAfter: totalAfter,
    totalTokensSaved: totalSaved,
    avgSavingsPct,
    costWithoutCc2Credits: costWithout,
    costWithCc2Credits: costWith,
    costSavedCredits: costWithout - costWith,
    byMode,
  };
}
