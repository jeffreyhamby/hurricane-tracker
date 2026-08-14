/** Mirrors backend/app/models.py - keep in sync with the API. */

export type StormCategory = 'hurricane' | 'typhoon' | 'cyclone';

export interface TrackPoint {
  tau: number;
  lat: number;
  lon: number;
  validTime?: string | null;
  maxWindKt?: number | null;
  minPressureMb?: number | null;
  stormType?: string | null;
}

export interface ModelTrack {
  modelId: string;
  modelName: string;
  initTime?: string | null;
  isOfficial: boolean;
  isConsensus: boolean;
  points: TrackPoint[];
}

export interface StormSummary {
  atcfId: string;
  name: string;
  classification?: string | null;
  intensityKt?: number | null;
  pressureMb?: number | null;
  lat?: number | null;
  lon?: number | null;
  movementDirDeg?: number | null;
  movementSpeedKt?: number | null;
  lastUpdate?: string | null;
  basin?: string | null;
  /** 'hurricane' (NHC/ATCF), 'typhoon' (WP basin), or 'cyclone' (NI/SI/SP/SA
   * basins) - drives which accordion group a storm sits in. */
  category: StormCategory;
  /** False for typhoons/cyclones: track history only, since no public
   * multi-model forecast guidance exists for those basins (see backend
   * ibtracs.py for why). */
  hasModelGuidance: boolean;
}

export interface StormDetail extends StormSummary {
  tracks: ModelTrack[];
  bestTrack: TrackPoint[];
}

/** Raw wire shapes use snake_case (FastAPI/Pydantic default); these
 *  functions adapt them into the camelCase interfaces above. */

export function adaptTrackPoint(raw: any): TrackPoint {
  return {
    tau: raw.tau,
    lat: raw.lat,
    lon: raw.lon,
    validTime: raw.valid_time,
    maxWindKt: raw.max_wind_kt,
    minPressureMb: raw.min_pressure_mb,
    stormType: raw.storm_type,
  };
}

export function adaptModelTrack(raw: any): ModelTrack {
  return {
    modelId: raw.model_id,
    modelName: raw.model_name,
    initTime: raw.init_time,
    isOfficial: !!raw.is_official,
    isConsensus: !!raw.is_consensus,
    points: (raw.points ?? []).map(adaptTrackPoint),
  };
}

export function adaptStormSummary(raw: any): StormSummary {
  return {
    atcfId: raw.atcf_id,
    name: raw.name,
    classification: raw.classification,
    intensityKt: raw.intensity_kt,
    pressureMb: raw.pressure_mb,
    lat: raw.lat,
    lon: raw.lon,
    movementDirDeg: raw.movement_dir_deg,
    movementSpeedKt: raw.movement_speed_kt,
    lastUpdate: raw.last_update,
    basin: raw.basin,
    category: (raw.category ?? 'hurricane') as StormCategory,
    hasModelGuidance: raw.has_model_guidance ?? true,
  };
}

export function adaptStormDetail(raw: any): StormDetail {
  return {
    ...adaptStormSummary(raw),
    tracks: (raw.tracks ?? []).map(adaptModelTrack),
    bestTrack: (raw.best_track ?? []).map(adaptTrackPoint),
  };
}
