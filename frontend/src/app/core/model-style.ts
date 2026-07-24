/** Visual styling for each ATCF technique so every model reads consistently
 * across the legend, the map lines, and the markers. Unlisted models fall
 * back to a deterministic color derived from their id (see colorForModel). */

export const MODEL_DESCRIPTIONS: Record<string, string> = {
  OFCL: 'NHC Official Forecast — the authoritative track and intensity forecast issued by the National Hurricane Center every 6 hours.',
  OFCI: 'NHC Official Forecast interpolated to 6-hourly intervals between official issuance times.',
  PFCI: 'Official forecast with post-processed intensity corrections applied by NHC.',
  AVNO: 'GFS (Global Forecast System) — NOAA\'s primary global NWP model, run 4× daily at 13 km resolution.',
  AVNI: 'GFS track interpolated to 6-hourly intervals.',
  GFSO: 'GFS output post-processed for tropical cyclone track guidance.',
  GFSI: 'GFS tropical output interpolated to 6-hourly intervals.',
  EMX:  'ECMWF — European Centre for Medium-Range Weather Forecasts global model. Widely regarded as the world\'s most accurate global forecast model.',
  EMXI: 'ECMWF track interpolated to 6-hourly intervals.',
  ECMW: 'ECMWF global model (alternate processing stream).',
  UKM:  'UKMET — UK Met Office Unified Model. High-skill global NWP model with strong performance in the Atlantic.',
  UKMI: 'UKMET track interpolated to 6-hourly intervals.',
  UKX:  'UKMET global model (alternate processing).',
  UKXI: 'UKMET interpolated (alternate processing).',
  CMC:  'CMC — Canadian Meteorological Centre global forecast model.',
  CMCI: 'CMC track interpolated to 6-hourly intervals.',
  NVGM: 'NAVGEM — U.S. Navy Global Environmental Model, run operationally for DoD weather support.',
  NVGI: 'NAVGEM track interpolated to 6-hourly intervals.',
  HWRF: 'HWRF — Hurricane Weather Research and Forecasting model. High-resolution moving-nest model with detailed inner-core physics, optimized for rapid intensification.',
  HMON: 'HMON — Hurricane Multi-scale Ocean-coupled Non-hydrostatic model. Coupled ocean-atmosphere model for improved intensity guidance.',
  COTC: 'COAMPS-TC — U.S. Navy Coupled Ocean/Atmosphere Mesoscale Prediction System for Tropical Cyclones.',
  CTCX: 'COAMPS-TC experimental configuration with enhanced physics packages.',
  TVCN: 'TVCN — Track Variable Consensus. The primary operational multi-model track consensus used daily by NHC forecasters.',
  TVCE: 'TVCE — Early consensus computed from the subset of models available earlier in the forecast cycle.',
  TVCC: 'TVCC — Consensus with statistical bias corrections applied to each member model.',
  GFEX: 'GEFS Ensemble Mean — average of 31 GFS ensemble members. Ensemble means typically outperform any single deterministic run.',
  AEMN: 'GEFS Ensemble Mean (tropical processing) — average of GFS ensemble members processed for tropical track guidance.',
  EEMN: 'ECMWF Ensemble Mean — average of 51 ensemble members from the highest-skill global model.',
  FSSE: 'FSU Superensemble — Florida State University statistically weighted multi-model blend, calibrated against historical model performance records.',
  HCCA: 'HCCA — HFIP Corrected Consensus Aid. Bias-corrected multi-model consensus developed under NOAA\'s Hurricane Forecast Improvement Program.',
  IVCN: 'Intensity Consensus — multi-model consensus targeting wind speed intensity forecasts specifically.',
  DSHP: 'SHIPS — Statistical Hurricane Intensity Prediction Scheme. Statistical-dynamical model using large-scale environmental predictors.',
  LGEM: 'LGEM — Logistic Growth Equation Model. Simplified dynamical intensity model with statistical calibration against observed intensification rates.',
};

export interface ModelStyle {
  color: string;
  weight: number;
  dashArray?: string;
}

const STYLES: Record<string, ModelStyle> = {
  OFCL: { color: '#F4F1E8', weight: 4 },
  OFCI: { color: '#F4F1E8', weight: 3, dashArray: '2 4' },
  AVNO: { color: '#4FA3D1', weight: 2.5 },
  GFSO: { color: '#4FA3D1', weight: 2.5 },
  AVNI: { color: '#4FA3D1', weight: 2, dashArray: '2 4' },
  EMX: { color: '#E8556B', weight: 2.5 },
  EMXI: { color: '#E8556B', weight: 2.5 },
  ECMW: { color: '#E8556B', weight: 2.5 },
  UKM: { color: '#4CC291', weight: 2.5 },
  UKMI: { color: '#4CC291', weight: 2, dashArray: '2 4' },
  UKX: { color: '#4CC291', weight: 2.5 },
  CMC: { color: '#B285D6', weight: 2.5 },
  CMCI: { color: '#B285D6', weight: 2, dashArray: '2 4' },
  NVGM: { color: '#8FA6C2', weight: 2 },
  HWRF: { color: '#E8A33D', weight: 2.5 },
  HMON: { color: '#D97757', weight: 2.5 },
  COTC: { color: '#7CC6C6', weight: 2 },
  CTCX: { color: '#7CC6C6', weight: 2 },
  TVCN: { color: '#F2C94C', weight: 3, dashArray: '6 3' },
  TVCE: { color: '#F2C94C', weight: 2, dashArray: '6 3' },
  TVCC: { color: '#F2C94C', weight: 2, dashArray: '6 3' },
  GFEX: { color: '#4FA3D1', weight: 1.5, dashArray: '1 5' },
  AEMN: { color: '#4FA3D1', weight: 1.5, dashArray: '1 5' },
  EEMN: { color: '#E8556B', weight: 1.5, dashArray: '1 5' },
  HCCA: { color: '#F2C94C', weight: 2, dashArray: '6 3' },
  CARQ: { color: '#DCE8F2', weight: 3 },
};

const FALLBACK_PALETTE = [
  '#4FA3D1', '#E8556B', '#4CC291', '#B285D6', '#E8A33D',
  '#D97757', '#7CC6C6', '#F2C94C', '#8FA6C2', '#6FCF97',
];

export function styleForModel(modelId: string): ModelStyle {
  if (STYLES[modelId]) return STYLES[modelId];
  // Deterministic fallback color so unmapped models are still distinguishable
  // and stable across reloads, instead of all rendering identically.
  let hash = 0;
  for (let i = 0; i < modelId.length; i++) {
    hash = (hash * 31 + modelId.charCodeAt(i)) >>> 0;
  }
  return { color: FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length], weight: 2 };
}

/** Saffir-Simpson-ish category coloring for storm intensity markers,
 * matching the convention used across NHC/NWS graphics. */
export function colorForWindSpeed(kt: number | null | undefined): string {
  if (kt == null) return '#8FA6C2';
  if (kt < 34) return '#6FCF97'; // Tropical Depression
  if (kt < 64) return '#4FA3D1'; // Tropical Storm
  if (kt < 83) return '#F2C94C'; // Cat 1
  if (kt < 96) return '#E8A33D'; // Cat 2
  if (kt < 113) return '#E8756A'; // Cat 3
  if (kt < 137) return '#E8556B'; // Cat 4
  return '#C94FD1'; // Cat 5
}

export function categoryForWindSpeed(kt: number | null | undefined): string {
  if (kt == null) return 'Unknown';
  if (kt < 34) return 'Tropical Depression';
  if (kt < 64) return 'Tropical Storm';
  if (kt < 83) return 'Category 1';
  if (kt < 96) return 'Category 2';
  if (kt < 113) return 'Category 3';
  if (kt < 137) return 'Category 4';
  return 'Category 5';
}
