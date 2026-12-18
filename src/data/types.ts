/**
 * Domain types shared by the manifest, engines, stores and UI.
 * The manifest is the single source of truth for what a scene can do:
 * the UI only shows controls a scene declares support for.
 */

export const CATEGORY_IDS = ['rain', 'nature', 'travel', 'cities', 'ocean', 'cozy', 'space', 'bengal'] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const TIMES_OF_DAY = ['dawn', 'day', 'dusk', 'night'] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

/** Effects the overlay engine can draw on top of any visual source. */
export const WEATHER_KINDS = ['rain', 'snow', 'fog', 'lightning', 'condensation', 'dust'] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

export const TRACK_IDS = [
  'rain',
  'thunder',
  'wind',
  'fireplace',
  'ocean',
  'train',
  'birds',
  'crickets',
  'forest',
  'city',
  'fan',
  'white',
  'brown',
  'music',
] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const VIDEO_QUALITIES = ['480p', '720p', '1080p'] as const;
export type VideoQuality = (typeof VIDEO_QUALITIES)[number];
export type QualityPreference = 'auto' | VideoQuality;

export type CollectionId = 'classic' | 'bengal' | 'custom';
export type JourneyVehicle = 'train' | 'car' | 'plane' | 'boat';

/** Identifies a procedural painter recipe in engine/visual/recipes. */
export type RecipeId =
  | 'rainy-train'
  | 'forest-cabin'
  | 'midnight-tokyo'
  | 'ocean-retreat'
  | 'snowy-cottage'
  | 'midnight-library'
  | 'above-clouds'
  | 'space-station'
  | 'desert-campfire'
  | 'rainy-cafe'
  | 'underwater'
  | 'road-trip'
  | 'bengal-monsoon'
  | 'village-train'
  | 'padma-river'
  | 'sreemangal'
  | 'coxs-bazar'
  | 'winter-morning'
  | 'rural-night'
  | 'dhaka-rain';

export interface VideoSource {
  quality: VideoQuality;
  /** Path under /media, served same-origin. */
  src: string;
  /** Full MIME type with codecs, used with canPlayType(). */
  type: string;
  bytes: number;
  /** Hex SHA-256 of the file. Downloads are verified against it. */
  sha256: string;
}

export interface VideoVariant {
  /** The time of day the footage depicts. Other times fall back to the live renderer. */
  time: TimeOfDay;
  durationSec: number;
  sources: VideoSource[];
}

export interface LicenseInfo {
  visuals: string;
  audio: string;
  attribution: string;
}

export type SceneVisual =
  | { kind: 'procedural'; recipe: RecipeId }
  /** A user-imported image or video stored locally in IndexedDB. */
  | { kind: 'media'; media: 'image' | 'video'; blobId: string; fileName: string };

export interface SceneDefinition {
  id: string;
  title: string;
  category: CategoryId;
  collection: CollectionId;
  description: string;
  /** Path to a thumbnail rendered from the scene itself. */
  thumbnail: string;
  visual: SceneVisual;
  /** Optional pre-rendered video loops. Absent = live render only. */
  video?: VideoVariant[];
  audio: {
    /** Tracks that belong to this scene, in mixer order. */
    tracks: TrackId[];
    /** Default level per track, 0..1. Missing = 0. Custom tracks use their own ids. */
    defaults: Partial<Record<TrackId, number>> & Record<string, number>;
    /** User-imported audio layers (custom scenes only). */
    custom?: { id: string; name: string }[];
  };
  /** Present on scenes the user built themselves. */
  custom?: { createdAt: number; updatedAt: number; brightness: number; warmth: number };
  time: { default: TimeOfDay; supported: TimeOfDay[] };
  weather: {
    supported: WeatherKind[];
    defaults: Partial<Record<WeatherKind, number>>;
  };
  journey?: { vehicle: JourneyVehicle; stages: JourneyStage[] };
  license: LicenseInfo;
  tags: string[];
}

/** A journey stage shifts the procedural scenery as progress advances. */
export interface JourneyStage {
  /** Progress at which this stage begins, 0..1 */
  at: number;
  label: string;
  time?: TimeOfDay;
  /** Recipe-specific scenery variant, e.g. 'river', 'hills'. */
  scenery?: string;
}

export type WeatherState = Record<WeatherKind, number>;
export type MixLevels = Partial<Record<TrackId, number>>;

export type PerformanceProfile = 'eco' | 'balanced' | 'cinematic';
export type PerformancePreference = 'auto' | PerformanceProfile;

export type AppMode = 'escape' | 'focus' | 'sleep' | 'journey' | 'desk';
