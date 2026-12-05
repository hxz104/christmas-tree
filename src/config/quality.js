/**
 * Device tiering. The art direction is identical on every device — only
 * density, DPR and bloom resolution change so phones stay at 60fps.
 */
export function detectQuality() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const coarse =
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const shortSide =
    typeof window !== 'undefined' ? Math.min(window.innerWidth, window.innerHeight) : 1080;
  const mobileUA = /iPhone|iPad|iPod|Android|Mobile|Silk/i.test(ua);
  const mobile = mobileUA || (coarse && shortSide < 900);

  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  const weak = cores <= 4 || memory <= 3;

  if (mobile) {
    return {
      tier: weak ? 'low' : 'medium',
      mobile: true,
      dprCap: weak ? 1.25 : 1.5,
      antialias: false,
      particles: weak ? 3200 : 5600,
      ribbonSamples: weak ? 150 : 205,
      threadCount: weak ? 10 : 14,
      tierCount: weak ? 7 : 9,
      branchesPerTier: weak ? 9 : 12,
      bloom: { strength: 0.58, radius: 0.58, threshold: 0.72, scale: weak ? 0.38 : 0.5 },
      starDetail: weak ? 0.7 : 1,
    };
  }

  return {
    tier: weak ? 'medium' : 'high',
    mobile: false,
    dprCap: weak ? 1.5 : 1.75,
    antialias: cores > 4,
    particles: weak ? 10000 : 17000,
    ribbonSamples: weak ? 240 : 320,
    threadCount: 22,
    tierCount: 10,
    branchesPerTier: 14,
    bloom: { strength: 0.62, radius: 0.6, threshold: 0.72, scale: 0.55 },
    starDetail: 1,
  };
}
