import type { PerformancePreference, PerformanceProfile, VideoQuality } from '@/data/types';

export interface ProfileSettings {
  id: PerformanceProfile;
  /** Device pixels per CSS pixel for the procedural background. */
  bgScale: number;
  /** Device pixels per CSS pixel for the frame/weather overlay. */
  fgScale: number;
  maxFps: number;
  /** Particle and detail density 0..1. */
  detail: number;
  /** Preferred video loop quality. */
  video: VideoQuality;
}

export const PROFILE_LABELS: Record<PerformanceProfile, { label: string; hint: string }> = {
  eco: { label: 'Eco', hint: 'Lower resolution, 30 fps, light effects. Best for battery and older phones.' },
  balanced: { label: 'Balanced', hint: 'Sharp visuals and smooth motion with moderate effects.' },
  cinematic: { label: 'Cinematic', hint: 'Full resolution and every effect. Needs a capable device.' },
};

export function profileSettings(id: PerformanceProfile, dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1): ProfileSettings {
  switch (id) {
    case 'eco':
      return { id, bgScale: 0.6, fgScale: 1, maxFps: 30, detail: 0.35, video: '480p' };
    case 'balanced':
      return { id, bgScale: Math.min(dpr, 1.25), fgScale: Math.min(dpr, 1.5), maxFps: 60, detail: 0.7, video: '720p' };
    case 'cinematic':
      return { id, bgScale: Math.min(dpr, 2), fgScale: Math.min(dpr, 2), maxFps: 60, detail: 1, video: '1080p' };
  }
}

export interface DeviceHints {
  cores?: number;
  memoryGb?: number;
  saveData?: boolean;
  mobile?: boolean;
  dpr?: number;
}

/** Pick a profile from what the browser tells us about the device. */
export function detectProfile(h: DeviceHints): PerformanceProfile {
  if (h.saveData) return 'eco';
  const cores = h.cores ?? 4;
  const mem = h.memoryGb ?? 4;
  if (cores <= 2 || mem <= 2) return 'eco';
  if (h.mobile) return cores >= 8 && mem >= 6 ? 'balanced' : 'eco';
  if (cores >= 8 && mem >= 8) return 'cinematic';
  return 'balanced';
}

export function deviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return {
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    saveData: nav.connection?.saveData,
    mobile: /Android|iPhone|iPad|Mobile/i.test(nav.userAgent),
    dpr: window.devicePixelRatio,
  };
}

export function resolveProfile(pref: PerformancePreference): PerformanceProfile {
  return pref === 'auto' ? detectProfile(deviceHints()) : pref;
}
