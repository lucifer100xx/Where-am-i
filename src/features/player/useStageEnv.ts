import { useMemo } from 'react';
import { profileSettings, resolveProfile } from '@/engine/visual/profiles';
import { prefersReducedMotion, useSettings } from '@/store/settings';
import { useMediaQuery } from '@/lib/platform';

/** Resolved performance profile and motion preference for the stage. */
export function useStageEnv() {
  const perf = useSettings((s) => s.performance);
  const motion = useSettings((s) => s.motion);
  const osReduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const profileId = useMemo(() => resolveProfile(perf), [perf]);
  const profile = useMemo(() => profileSettings(profileId), [profileId]);
  const reducedMotion = motion === 'reduce' || (motion === 'system' && osReduce) || prefersReducedMotion(motion);
  return { profile, profileId, reducedMotion };
}
