// Water contact: droplets (particles), foam patches and ripples.
// Anything in the scene emits through `waterFx`; WaterFx.tsx draws the particles
// and the foam, and the water's own shader draws the ripples (sea/extras.ts).
// Fixed-size ring buffers: no allocation per splash, the oldest is reused.

export const MAX_PARTICLES = 3200;
export const MAX_FOAM = 64;
export const MAX_RINGS = 16;

export const particles = {
  position: new Float32Array(MAX_PARTICLES * 3),
  velocity: new Float32Array(MAX_PARTICLES * 3),
  life: new Float32Array(MAX_PARTICLES),
  maxLife: new Float32Array(MAX_PARTICLES),
  size: new Float32Array(MAX_PARTICLES),
  gravity: new Float32Array(MAX_PARTICLES),
  /** How fast it grows, meters a second: spray hangs in the air and spreads (0: a drop). */
  spread: new Float32Array(MAX_PARTICLES),
  next: 0,
};

/** Foam: white patches lying on the water that spread and fade. */
export const foam = {
  x: new Float32Array(MAX_FOAM),
  z: new Float32Array(MAX_FOAM),
  angle: new Float32Array(MAX_FOAM),
  age: new Float32Array(MAX_FOAM),
  life: new Float32Array(MAX_FOAM),
  size: new Float32Array(MAX_FOAM),
  strength: new Float32Array(MAX_FOAM),
  next: 0,
};

export const rings = {
  x: new Float32Array(MAX_RINGS),
  z: new Float32Array(MAX_RINGS),
  age: new Float32Array(MAX_RINGS),
  life: new Float32Array(MAX_RINGS),
  size: new Float32Array(MAX_RINGS),
  strength: new Float32Array(MAX_RINGS),
  next: 0,
};

function spawnParticle(
  x: number, y: number, z: number,
  vx: number, vy: number, vz: number,
  life: number, size: number, gravity: number, spread = 0
) {
  const i = particles.next;
  particles.next = (i + 1) % MAX_PARTICLES;
  particles.position.set([x, y, z], i * 3);
  particles.velocity.set([vx, vy, vz], i * 3);
  particles.life[i] = life;
  particles.maxLife[i] = life;
  particles.size[i] = size;
  particles.gravity[i] = gravity;
  particles.spread[i] = spread;
}

function spawnFoam(x: number, z: number, size: number, life: number, strength: number) {
  const i = foam.next;
  foam.next = (i + 1) % MAX_FOAM;
  foam.x[i] = x;
  foam.z[i] = z;
  foam.angle[i] = Math.random() * Math.PI * 2;
  foam.age[i] = 0;
  foam.life[i] = life;
  foam.size[i] = size;
  foam.strength[i] = strength;
}

function spawnRing(x: number, z: number, size: number, life: number, strength: number) {
  const i = rings.next;
  rings.next = (i + 1) % MAX_RINGS;
  rings.x[i] = x;
  rings.z[i] = z;
  rings.age[i] = 0;
  rings.life[i] = life;
  rings.size[i] = size;
  rings.strength[i] = strength;
}

const rand = Math.random;

export const waterFx = {
  /**
   * A body leaving or meeting the water: a crown of fine droplets thrown out and
   * up (more along the heading), a short white sheet at the center, a foam patch
   * that spreads and fades, and a faint ripple.
   */
  splash(x: number, z: number, strength = 1, heading = 0) {
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const crown = Math.round(70 * strength);
    for (let i = 0; i < crown; i++) {
      const angle = rand() * Math.PI * 2;
      const out = (3 + rand() * 6) * strength;
      const forward = (rand() * 4 + 2) * strength;
      spawnParticle(
        x + Math.cos(angle) * 1.2, 0.2, z + Math.sin(angle) * 1.2,
        Math.cos(angle) * out + fx * forward, (6 + rand() * 11) * Math.sqrt(strength), Math.sin(angle) * out + fz * forward,
        0.7 + rand() * 0.7, 0.25 + rand() * 0.55, 34
      );
    }
    const sheet = Math.round(26 * strength);
    for (let i = 0; i < sheet; i++) {
      spawnParticle(
        x + (rand() - 0.5) * 2, 0.4, z + (rand() - 0.5) * 2,
        (rand() - 0.5) * 2.5, (10 + rand() * 9) * Math.sqrt(strength), (rand() - 0.5) * 2.5,
        0.6 + rand() * 0.5, 0.9 + rand() * 1.2, 30, 1.6
      );
    }
    spawnFoam(x, z, 7 * strength, 4.5, 1);
    spawnFoam(x + fx * 4 * strength, z + fz * 4 * strength, 5 * strength, 3.6, 0.7);
    spawnRing(x, z, 9 * strength, 6.5, 0.9);
  },

  /**
   * A wave striking a rock: water thrown up its face and out, and a veil of fine spray
   * that hangs, spreads and goes with the wind. `size` 1 for the stacks; the way out to
   * sea and the wind on x and z.
   */
  burst(x: number, z: number, outX: number, outZ: number, strength: number, size: number, windX: number, windZ: number) {
    const lift = (5 + 16 * strength) * Math.sqrt(size);
    const across = 3.2 * size;
    const drops = size > 1 ? 0 : Math.round(24 + 70 * strength);
    for (let i = 0; i < drops; i++) {
      const side = (rand() - 0.5) * across;
      const up = lift * (0.35 + 0.65 * rand());
      const out = 0.8 + rand() * 3.2;
      spawnParticle(
        x + outX * 0.6 - outZ * side, 0.3 + rand(), z + outZ * 0.6 + outX * side,
        outX * out - outZ * side * 0.8 + windX * 4, up, outZ * out + outX * side * 0.8 + windZ * 4,
        0.9 + rand() * 0.9, 0.07 + rand() * rand() * 0.22, 15
      );
    }
    const veil = Math.round(5 + 9 * strength);
    for (let i = 0; i < veil; i++) {
      const side = (rand() - 0.5) * across * 1.3;
      spawnParticle(
        x + outX * 0.8 * size - outZ * side, 0.5 * size, z + outZ * 0.8 * size + outX * side,
        outX * 1.2 + windX * 7, lift * (0.25 + 0.45 * rand()), outZ * 1.2 + windZ * 7,
        1.1 + rand() * 1.2, (1.4 + rand() * 1.6) * size, 9, (1.6 + 2.2 * rand()) * size
      );
    }
  },

  /** A faint wake behind something moving fast near the surface: a streak of foam. */
  wake(x: number, z: number) {
    spawnFoam(x, z, 2.2, 1.4, 0.45);
  },

  /** Water streaming off a body in the air: a few drops shed from it, falling behind. */
  drip(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    for (let i = 0; i < 3; i++) {
      spawnParticle(
        x + (rand() - 0.5) * 1.2, y + (rand() - 0.5) * 0.8, z + (rand() - 0.5) * 1.2,
        vx * 0.55 + (rand() - 0.5) * 3, vy * 0.4 + (rand() - 0.5) * 2, vz * 0.55 + (rand() - 0.5) * 3,
        0.5 + rand() * 0.6, 0.35 + rand() * 0.5, 40
      );
    }
  },

  /** A small, quiet disturbance: a gull's bill going under, a landing. */
  ripple(x: number, z: number, size = 4, strength = 0.6) {
    spawnRing(x, z, size, 4.5, strength);
    spawnFoam(x, z, size * 0.35, 1.8, strength * 0.5);
  },
};

/** Advances every particle, foam patch and ring; called once per frame by WaterFx. */
export function stepWaterFx(dt: number) {
  const p = particles;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (p.life[i] <= 0) continue;
    p.life[i] -= dt;
    const k = i * 3;
    p.velocity[k + 1] -= p.gravity[i] * dt;
    p.velocity[k] *= 1 - 0.4 * dt;
    p.velocity[k + 2] *= 1 - 0.4 * dt;
    p.size[i] += p.spread[i] * dt;
    p.position[k] += p.velocity[k] * dt;
    p.position[k + 1] += p.velocity[k + 1] * dt;
    p.position[k + 2] += p.velocity[k + 2] * dt;
    if (p.position[k + 1] < 0) p.life[i] = 0;
  }
  for (let i = 0; i < MAX_FOAM; i++) if (foam.age[i] < foam.life[i]) foam.age[i] += dt;
  for (let i = 0; i < MAX_RINGS; i++) if (rings.age[i] < rings.life[i]) rings.age[i] += dt;
}

/**
 * The surface current near the viewer (units a second, on x and z) and how far
 * it has carried the water so far: what floats drifts with it (SeasonDrift.tsx)
 * and summer's foam lines in the water's shader move with it.
 */
export const seaCurrent = { x: 0, z: 0, offsetX: 0, offsetZ: 0 };
