// Rounded reference points from the linked NASA Science object metadata.
// These are planning aim points for extended objects, not their boundaries.
export const DEEP_SKY_TARGETS = [
  { id: "M1", name: "Crab Nebula", kind: "Supernova remnant", ra: 83.633, dec: 22.015, source: "https://science.nasa.gov/asset/hubble/scale-and-compass-for-crab-nebula/" },
  { id: "M13", name: "Hercules Globular Cluster", kind: "Globular cluster", ra: 250.423, dec: 36.461, source: "https://science.nasa.gov/asset/hubble/ground-based-image-of-m13/" },
  { id: "M31", name: "Andromeda Galaxy", kind: "Spiral galaxy", ra: 10.683, dec: 41.269, source: "https://science.nasa.gov/asset/hubble/compass-and-scale-image-of-m31/" },
  { id: "M42", name: "Orion Nebula", kind: "Emission nebula", ra: 83.821, dec: -5.391, source: "https://science.nasa.gov/asset/hubble/evolution-of-the-orion-nebula-m42/" },
] as const;

export type DeepSkyTarget = typeof DEEP_SKY_TARGETS[number];

/** Strict lookup for allowlisted local chart/planner targets. */
export const deepSkyTargetById = (id: string | null) => DEEP_SKY_TARGETS.find((target) => target.id === id);
