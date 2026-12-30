// Estimate the whole shot once when the demo spawns it. Work in the same
// Z-up centimeters as the kernel, before mapping to the PixiJS camera.
import { layerSpace } from './runtime/web/pose.mjs';
import { beamRoute, pathControls, spatial, timeline } from './runtime/web/timing.mjs';

export function previewBounds(project) {
  const balls = [];
  for (const layer of timeline(project.layers)) {
    if (!layer.enabled || layer.delay >= project.duration) continue;
    const { motion, radius, height, size } = layer;
    const space = layerSpace(layer);
    const scale = layer.pose?.scale ?? 1;
    const peak = Math.max(1, ...(layer.keys ?? []).filter(k => k.channel === 'scale').map(k => k.value));
    const include = (point, reach) => balls.push({ point: space.world(point), reach: reach * scale });

    if (spatial(layer)) {
      // The quadratic origin in core/spatial.inc moves toward the layer base.
      // Split at t=.5 and include the two inner controls of the half-arcs.
      const reach = size * peak * 1.5;
      include([radius, 0, height], reach);
      include([0, 0, 0], reach);
      const lift = -layer.gravity * layer.life ** 2 / 8;
      if (lift) {
        include([radius * 0.75, 0, height * 0.75 + lift], reach);
        include([radius * 0.25, 0, height * 0.25 + lift], reach);
      }
      continue;
    }

    // The control hull includes the full curved path, even between keyframes.
    // A beam's endpoints already describe its length, unlike a moving emitter.
    const beam = motion === 'beam';
    const path = beam ? beamRoute(layer) : layer.travel;
    const surface = ['shader', 'wave', 'ground', 'horizon'].includes(motion);
    const centered = surface || beam || ['orbit', 'burst', 'nova', 'blade', 'infall'].includes(motion);
    const z = centered ? 0 : height * 0.5;
    const reach = beam ? 4 * size * peak : surface ? radius * peak :
      Math.hypot(radius, height - z) + size * peak;
    for (const [x, y, h] of path ? pathControls(path) : [[0, 0, 0]])
      include([x, y, h + z], reach);
  }
  if (!balls.length) return { center: [0, 0, project.focus], radius: project.span * 0.5 };
  const center = [0, 1, 2].map(i => {
    const min = Math.min(...balls.map(b => b.point[i] - b.reach));
    const max = Math.max(...balls.map(b => b.point[i] + b.reach));
    // Keep extreme scaled arcs within the renderer's preview placement limit.
    return Math.max(-100000, Math.min(100000, (min + max) * 0.5));
  });
  const radius = Math.max(...balls.map(b =>
    Math.hypot(...b.point.map((v, i) => v - center[i])) + b.reach));
  return { center, radius };
}
