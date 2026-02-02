import * as THREE from "three";

/**
 * Particle-based quasi-fluid simulation (SPH-inspired) with multiple materials.
 * Not a physically perfect solver, but captures:
 * - Gravity
 * - Momentum
 * - Basic pressure / density response
 * - Viscosity
 * - Inter-material interaction coefficients
 */
export class FluidSimulation {
  constructor({
    scene,
    boxSize,
    materialsRegistry,
    maxParticles = 20000
  }) {
    this.scene = scene;
    this.boxSize = boxSize;
    this.halfSize = boxSize / 2;
    this.materialsRegistry = materialsRegistry;
    this.maxParticles = maxParticles;

    // Particle data (SoA)
    this.positions = new Float32Array(maxParticles * 3);
    this.velocities = new Float32Array(maxParticles * 3);
    this.materialIndices = new Uint8Array(maxParticles);
    this.densities = new Float32Array(maxParticles);
    this.particleCount = 0;

    // Simulation parameters
    this.gravity = new THREE.Vector3(0, -9.8, 0);
    this.boundsMin = new THREE.Vector3(-this.halfSize, 0, -this.halfSize);
    this.boundsMax = new THREE.Vector3(this.halfSize, this.boxSize, this.halfSize);

    // Smoothing / neighborhood radius
    this.restDensity = 1000;
    this.radius = 0.35;
    this.radius2 = this.radius * this.radius;
    this.mass = 0.3;
    this.stiffness = 1.5; // base pressure coefficient
    this.viscosityC = 0.20;

    // Spatial hashing grid
    this.cellSize = this.radius;
    this.grid = new Map();
    this.gridKey = (ix, iy, iz) => `${ix},${iy},${iz}`;

    // Instanced mesh for rendering
    const geometry = new THREE.SphereGeometry(0.09, 14, 14);
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.15,
      metalness: 0.3
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.scene.add(this.mesh);

    // Per-instance color
    this.colors = new Float32Array(maxParticles * 3);
    const colorAttr = new THREE.InstancedBufferAttribute(this.colors, 3);
    this.mesh.instanceColor = colorAttr;
  }

  clearGrid() {
    this.grid.clear();
  }

  insertToGrid(index, px, py, pz) {
    const ix = Math.floor(px / this.cellSize);
    const iy = Math.floor(py / this.cellSize);
    const iz = Math.floor(pz / this.cellSize);
    const key = this.gridKey(ix, iy, iz);
    let cell = this.grid.get(key);
    if (!cell) {
      cell = [];
      this.grid.set(key, cell);
    }
    cell.push(index);
  }

  *neighborIndices(px, py, pz) {
    const ix = Math.floor(px / this.cellSize);
    const iy = Math.floor(py / this.cellSize);
    const iz = Math.floor(pz / this.cellSize);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const key = this.gridKey(ix + dx, iy + dy, iz + dz);
          const cell = this.grid.get(key);
          if (!cell) continue;
          for (let idx of cell) {
            yield idx;
          }
        }
      }
    }
  }

  addParticles({
    position,
    velocity = new THREE.Vector3(),
    count = 50,
    spread = 0.3,
    materialName = "water"
  }) {
    const matIndex = this.materialsRegistry.getIndex(materialName);
    const matProps = this.materialsRegistry.getProperties(matIndex);
    if (!matProps) return;

    for (let i = 0; i < count; i++) {
      if (this.particleCount >= this.maxParticles) break;

      const idx = this.particleCount;
      const baseOffset = idx * 3;

      // Simple random distribution around spawn position
      const rx = (Math.random() - 0.5) * spread;
      const ry = (Math.random() - 0.5) * spread;
      const rz = (Math.random() - 0.5) * spread;

      this.positions[baseOffset] = position.x + rx;
      this.positions[baseOffset + 1] = position.y + ry;
      this.positions[baseOffset + 2] = position.z + rz;

      this.velocities[baseOffset] = velocity.x;
      this.velocities[baseOffset + 1] = velocity.y;
      this.velocities[baseOffset + 2] = velocity.z;

      this.materialIndices[idx] = matIndex;

      // Color from material
      this.colors[baseOffset] = matProps.color.r;
      this.colors[baseOffset + 1] = matProps.color.g;
      this.colors[baseOffset + 2] = matProps.color.b;

      this.particleCount++;
    }

    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  computeDensities() {
    const { positions, particleCount, radius2, mass } = this;

    for (let i = 0; i < particleCount; i++) {
      this.densities[i] = 0;
    }

    // Poly6 kernel coefficient (simplified, using relative scaling)
    const poly6 = 4;

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      const px = positions[i3];
      const py = positions[i3 + 1];
      const pz = positions[i3 + 2];

      let density = 0;

      for (const j of this.neighborIndices(px, py, pz)) {
        const j3 = j * 3;
        const dx = px - positions[j3];
        const dy = py - positions[j3 + 1];
        const dz = pz - positions[j3 + 2];
        const r2 = dx * dx + dy * dy + dz * dz;

        if (r2 < radius2) {
          const term = radius2 - r2;
          density += mass * poly6 * term * term * term;
        }
      }

      this.densities[i] = density;
    }
  }

  applyForces(dt) {
    const {
      positions,
      velocities,
      densities,
      particleCount,
      radius2,
      mass,
      stiffness,
      viscosityC,
      gravity,
      materialsRegistry
    } = this;

    // Precompute per material
    const matCache = materialsRegistry.getAllRuntime();

    // Temporary storage for forces
    const forces = new Float32Array(particleCount * 3);

    const spikyGrad = 12; // spiky kernel term (scaled)
    const viscLap = 6; // viscosity kernel term (scaled)

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;

      const px = positions[i3];
      const py = positions[i3 + 1];
      const pz = positions[i3 + 2];

      const vx = velocities[i3];
      const vy = velocities[i3 + 1];
      const vz = velocities[i3 + 2];

      const matIndex = this.materialIndices[i];
      const mat = matCache[matIndex];

      const density = Math.max(densities[i], 1e-6);
      const restDensity = this.restDensity * mat.densityScale;
      const pressure = stiffness * (density - restDensity);

      let fx = 0;
      let fy = 0;
      let fz = 0;

      // Gravity
      fy += gravity.y * mat.gravityScale * density;

      for (const j of this.neighborIndices(px, py, pz)) {
        if (j === i) continue;
        const j3 = j * 3;

        const dx = px - positions[j3];
        const dy = py - positions[j3 + 1];
        const dz = pz - positions[j3 + 2];
        const r2 = dx * dx + dy * dy + dz * dz;

        if (r2 >= radius2 || r2 === 0) continue;

        const r = Math.sqrt(r2);
        const q = radius2 - r2;

        // Pressure force (symmetric)
        const densityJ = Math.max(densities[j], 1e-6);
        const matJ = matCache[this.materialIndices[j]];
        const restDensityJ = this.restDensity * matJ.densityScale;
        const pressureJ = stiffness * (densityJ - restDensityJ);

        const pressureTerm =
          -0.5 *
          mass *
          (pressure + pressureJ) /
          density /
          densityJ *
          spikyGrad *
          (radius2 - r2);

        const invR = 1 / r;
        fx += pressureTerm * dx * invR * mat.pressureScale * matJ.pressureScale;
        fy += pressureTerm * dy * invR * mat.pressureScale * matJ.pressureScale;
        fz += pressureTerm * dz * invR * mat.pressureScale * matJ.pressureScale;

        // Viscosity
        const vxj = velocities[j3];
        const vyj = velocities[j3 + 1];
        const vzj = velocities[j3 + 2];

        const vdx = vxj - vx;
        const vdy = vyj - vy;
        const vdz = vzj - vz;

        const viscTerm =
          viscosityC *
          mat.viscosityScale *
          matJ.viscosityScale *
          viscLap *
          (radius2 - r2);

        fx += viscTerm * vdx;
        fy += viscTerm * vdy;
        fz += viscTerm * vdz;
      }

      const fi3 = i3;
      forces[fi3] = fx;
      forces[fi3 + 1] = fy;
      forces[fi3 + 2] = fz;
    }

    // Integrate velocity with forces
    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      velocities[i3] += (forces[i3] / densities[i]) * dt;
      velocities[i3 + 1] += (forces[i3 + 1] / densities[i]) * dt;
      velocities[i3 + 2] += (forces[i3 + 2] / densities[i]) * dt;
    }
  }

  integrate(dt) {
    const { positions, velocities, particleCount, boundsMin, boundsMax, materialsRegistry } = this;

    const matCache = materialsRegistry.getAllRuntime();

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;

      let px = positions[i3];
      let py = positions[i3 + 1];
      let pz = positions[i3 + 2];

      let vx = velocities[i3];
      let vy = velocities[i3 + 1];
      let vz = velocities[i3 + 2];

      // Semi-implicit Euler
      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      const mat = matCache[this.materialIndices[i]];

      // Collisions with container
      if (px < boundsMin.x) {
        px = boundsMin.x;
        vx = -vx * mat.bounce;
      } else if (px > boundsMax.x) {
        px = boundsMax.x;
        vx = -vx * mat.bounce;
      }

      if (py < boundsMin.y) {
        py = boundsMin.y;
        vy = -vy * mat.bounce;
      } else if (py > boundsMax.y) {
        py = boundsMax.y;
        vy = -vy * mat.bounce;
      }

      if (pz < boundsMin.z) {
        pz = boundsMin.z;
        vz = -vz * mat.bounce;
      } else if (pz > boundsMax.z) {
        pz = boundsMax.z;
        vz = -vz * mat.bounce;
      }

      // Simple global damping
      vx *= 1 - 0.2 * dt;
      vy *= 1 - 0.2 * dt;
      vz *= 1 - 0.2 * dt;

      positions[i3] = px;
      positions[i3 + 1] = py;
      positions[i3 + 2] = pz;

      velocities[i3] = vx;
      velocities[i3 + 1] = vy;
      velocities[i3 + 2] = vz;
    }
  }

  step(dt) {
    if (this.particleCount === 0) return;

    // Build spatial grid
    this.clearGrid();
    for (let i = 0; i < this.particleCount; i++) {
      const i3 = i * 3;
      this.insertToGrid(
        i,
        this.positions[i3],
        this.positions[i3 + 1],
        this.positions[i3 + 2]
      );
    }

    // Density
    this.computeDensities();

    // Forces
    this.applyForces(dt);

    // Integrate
    this.integrate(dt);
  }

  render() {
    const { mesh, positions, particleCount } = this;

    const dummy = new THREE.Object3D();

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      dummy.position.set(
        positions[i3],
        positions[i3 + 1],
        positions[i3 + 2]
      );
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.count = particleCount;
    mesh.instanceMatrix.needsUpdate = true;
  }
}