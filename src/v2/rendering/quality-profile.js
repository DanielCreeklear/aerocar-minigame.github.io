/**
 * Centralized rendering profile separating mobile (fill-rate constrained touch GPUs)
 * from desktop (high-res GPUs) while keeping the same cohesive RRT4 art direction.
 */
export function createQualityProfile({ mobile = false, softwareRenderer = false } = {}) {
  if (softwareRenderer) {
    return {
      tier: "software",
      mobile: true,
      dprCap: 0.65,
      dprFloor: 0.55,
      shadows: false,
      shadowMapSize: 512,
      carClearcoat: false,
      carNormalMap: false,
      tunnelNormalMap: false,
      envNormalMaps: false,
      environmentIntensity: 0.85,
      dynamicTunnelLight: false,
      debrisPbr: false,
    };
  }

  if (mobile) {
    return {
      tier: "mobile",
      mobile: true,
      // Keep sharp 1.0..1.25 range on phones without exploding Safari iOS fill-rate
      dprCap: 1.25,
      dprFloor: 1.0,
      shadows: true,
      shadowMapSize: 512,
      shadowFrustum: 48,
      carClearcoat: false,
      carNormalMap: false,
      // Keep normalMap in tunnel only where the moving overhead light makes relief pop
      tunnelNormalMap: true,
      envNormalMaps: false,
      environmentIntensity: 0.9,
      dynamicTunnelLight: true,
      debrisPbr: false,
    };
  }

  return {
    tier: "desktop",
    mobile: false,
    dprCap: 1.75,
    dprFloor: 1.25,
    shadows: true,
    shadowMapSize: 1536,
    shadowFrustum: 72,
    carClearcoat: true,
    carNormalMap: true,
    tunnelNormalMap: true,
    envNormalMaps: true,
    environmentIntensity: 0.96,
    dynamicTunnelLight: true,
    debrisPbr: false,
  };
}
