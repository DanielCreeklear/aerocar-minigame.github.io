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
      shadowFrustum: 34,
      shadowRadius: 1.5,
      shadowIntensity: 0.85,
      anisotropy: 1,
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
      // Tight frustum at 768px yields ~8.8cm texels (2x sharper than 512px@48m)
      shadowMapSize: 768,
      shadowFrustum: 34,
      shadowRadius: 2.0,
      shadowIntensity: 0.84,
      anisotropy: 4,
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
    shadowFrustum: 62,
    shadowRadius: 2.2,
    shadowIntensity: 0.86,
    anisotropy: 8,
    carClearcoat: true,
    carNormalMap: true,
    tunnelNormalMap: true,
    envNormalMaps: true,
    environmentIntensity: 0.96,
    dynamicTunnelLight: true,
    debrisPbr: false,
  };
}
