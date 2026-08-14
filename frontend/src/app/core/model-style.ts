/** Visual styling for each ATCF technique so every model reads consistently
 * across the legend, the map lines, and the markers. Unlisted models fall
 * back to a deterministic color derived from their id (see colorForModel). */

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

/** Distinct ring colors for telling multiple simultaneously-shown storms
 * apart (used for the current-position marker outline and its label), kept
 * visually separate from the model-track palette above so the two encodings
 * don't get confused with each other. */
const STORM_PALETTE = [
  '#F2C94C', '#6FCF97', '#C94FD1', '#4FA3D1', '#E8A33D',
  '#7CC6C6', '#B285D6', '#E8756A',
];

export function accentColorForStorm(atcfId: string): string {
  let hash = 0;
  for (let i = 0; i < atcfId.length; i++) {
    hash = (hash * 31 + atcfId.charCodeAt(i)) >>> 0;
  }
  return STORM_PALETTE[hash % STORM_PALETTE.length];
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
