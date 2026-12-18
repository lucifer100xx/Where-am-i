import type { TrackId } from '@/data/types';

export const TRACK_LABELS: Record<TrackId, string> = {
  rain: 'Rain',
  thunder: 'Thunder',
  wind: 'Wind',
  fireplace: 'Fireplace',
  ocean: 'Ocean waves',
  train: 'Train',
  birds: 'Birds',
  crickets: 'Crickets',
  forest: 'Forest',
  city: 'City',
  fan: 'Fan',
  white: 'White noise',
  brown: 'Brown noise',
  music: 'Music',
};

/** Perceived loudness trim per stem so equal slider positions sound balanced. */
export const TRACK_TRIM: Record<TrackId, number> = {
  rain: 0.75,
  thunder: 0.9,
  wind: 0.7,
  fireplace: 0.8,
  ocean: 0.8,
  train: 0.75,
  birds: 0.55,
  crickets: 0.5,
  forest: 0.7,
  city: 0.65,
  fan: 0.6,
  white: 0.35,
  brown: 0.7,
  music: 0.6,
};
