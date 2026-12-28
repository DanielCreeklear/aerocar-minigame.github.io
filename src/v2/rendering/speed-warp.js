import * as THREE from "three";

/**
 * 1-draw-call Need for Speed-inspired peripheral radial speed-warp & NOS light-trail shader.
 * Keeps the central racing sightline razor-sharp while fanning smooth, anti-aliased light streaks
 * outward from the vanishing point across the outer viewport ring at high speed and ERS boost.
 */
export function createSpeedWarp(scene) {
  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uBoost: { value: 0 },
    uOvertake: { value: 0 },
    uSurge: { value: 0 },
    uAspect: { value: 1 },
    uSteer: { value: 0 },
  };

  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSpeed;
      uniform float uBoost;
      uniform float uOvertake;
      uniform float uSurge;
      uniform float uAspect;
      uniform float uSteer;
      varying vec2 vUv;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }

      float radialStreaks(float angle, float radius, float sectors, float scrollSpeed, float seed) {
        float scaledA = angle * sectors / 6.2831853 + seed;
        float id = floor(scaledA);
        float h = hash11(id * 19.19 + seed * 7.3);
        if (h < 0.42) return 0.0;

        float fa = abs(fract(scaledA) - 0.5);
        // Narrow tapered ray slightly widening as it rushes toward screen edges
        float thickness = mix(0.06, 0.13, clamp(radius, 0.0, 1.2));
        float angularMask = 1.0 - smoothstep(0.0, thickness, fa);

        // Radial dash rushing outward from vanishing point
        float travel = radius * (2.4 - h * 0.7) - uTime * scrollSpeed * (0.8 + h * 0.55) + h * 11.0;
        float fr = fract(travel);
        float dash = smoothstep(0.18, 0.58, fr) * (1.0 - smoothstep(0.76, 1.0, fr));
        return angularMask * dash * (0.45 + 0.55 * h);
      }

      void main() {
        float warpAmt = max(smoothstep(0.68, 1.05, uSpeed), uBoost * 0.92);
        if (warpAmt <= 0.005) discard;

        // Polar coordinates centered near the car's forward vanishing point
        vec2 vp = vec2(0.5 + uSteer * 0.06, 0.44);
        vec2 d = (vUv - vp) * vec2(uAspect, 1.0);
        // Normalized elliptical distance ensures symmetric edge framing on 390x844 portrait & 16:9 desktop
        float r = length((vUv - vp) * 2.0);
        float angle = atan(d.y, abs(d.x) < 1e-5 && abs(d.y) < 1e-5 ? 1e-5 : d.x);

        // Strictly peripheral ring: center sightline stays 100% crisp and clear
        float edgeMask = smoothstep(0.56 - uBoost * 0.1 - uSurge * 0.08, 1.24, r);
        float speedScroll = 1.6 + uSpeed * 2.2 + uBoost * 2.8 + uSurge * 1.4;

        float raysA = radialStreaks(angle, r, 46.0, speedScroll, 1.3);
        float raysB = radialStreaks(angle, r, 28.0, speedScroll * 1.35, 6.7);
        float streaks = (raysA * 0.55 + raysB * 0.65) * edgeMask;

        // Subtle NFS tunnel-vision peripheral vignette darkening
        float vigMask = smoothstep(0.72, 1.38, r);
        float vigAlpha = vigMask * (0.14 * warpAmt + 0.12 * uBoost + 0.08 * uSurge);

        // Color signature: cool silver wind -> warm amber ERS -> electric cyan Overtake NOS
        vec3 baseTint = vec3(0.84, 0.9, 0.97);
        vec3 ersTint = vec3(1.0, 0.78, 0.34);
        vec3 ovtTint = vec3(0.32, 0.91, 1.0);
        vec3 boostTint = mix(ersTint, ovtTint, clamp(uOvertake, 0.0, 1.0));
        vec3 streakCol = mix(baseTint, boostTint, clamp(uBoost * 0.9 + uSurge * 0.3, 0.0, 1.0));

        float streakAlpha = clamp(
          streaks * (0.14 * warpAmt + 0.18 * uBoost + 0.12 * uSurge),
          0.0,
          0.32
        );

        vec3 outCol = mix(vec3(0.03, 0.04, 0.07), streakCol, clamp(streakAlpha / max(0.001, streakAlpha + vigAlpha), 0.0, 1.0));
        float outAlpha = clamp(max(streakAlpha, vigAlpha), 0.0, 0.38);
        gl_FragColor = vec4(outCol, outAlpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "nfs-speed-warp";
  mesh.frustumCulled = false;
  mesh.renderOrder = 998;
  mesh.visible = false;
  scene.add(mesh);

  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  let time = 0;
  let smoothBoost = 0;
  let smoothOvertake = 0;
  let surge = 0;
  let wasBoosting = false;

  function update(player, dt, aspect = 1, active = true) {
    if (!active || !player || reducedMotion?.matches) {
      mesh.visible = false;
      smoothBoost = 0;
      smoothOvertake = 0;
      surge = 0;
      wasBoosting = false;
      return;
    }

    const step = Math.min(Math.max(dt, 0), 0.05);
    const speedRatio = Math.min(1.2, (player.speed || 0) / 88);
    const boosting = Boolean(player.isBoosting && (player.speed || 0) > 22);
    const overtaking = boosting && Boolean(player.overtakeReady);

    if (boosting && !wasBoosting) {
      surge = 1.0;
    }
    wasBoosting = boosting;

    surge *= Math.exp(-3.6 * step);
    smoothBoost += ((boosting ? 1 : 0) - smoothBoost) * (1 - Math.exp(-10 * step));
    smoothOvertake += ((overtaking ? 1 : 0) - smoothOvertake) * (1 - Math.exp(-9 * step));

    const visible = speedRatio > 0.66 || smoothBoost > 0.02 || surge > 0.02;
    mesh.visible = visible;
    if (!visible) return;

    time += step;
    uniforms.uTime.value = time;
    uniforms.uSpeed.value = speedRatio;
    uniforms.uBoost.value = smoothBoost;
    uniforms.uOvertake.value = smoothOvertake;
    uniforms.uSurge.value = surge;
    uniforms.uAspect.value = Math.max(0.4, Math.min(3.0, aspect || 1));
    uniforms.uSteer.value = player.steerInput || 0;
  }

  function dispose() {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { update, dispose };
}
