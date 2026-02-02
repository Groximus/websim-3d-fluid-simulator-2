import * as THREE from "three";

/**
 * MaterialsRegistry maps material names to runtime properties.
 * Includes basic inter-material differentiation.
 */
export class MaterialsRegistry {
  constructor() {
    this.materials = [];
    this.nameToIndex = new Map();

    this._defineMaterial("water", {
      color: new THREE.Color(0x4acbff),
      densityScale: 1.0,
      viscosityScale: 1.0,
      gravityScale: 1.0,
      pressureScale: 1.0,
      bounce: 0.2
    });

    this._defineMaterial("oil", {
      color: new THREE.Color(0xffca76),
      densityScale: 0.8,
      viscosityScale: 2.5,
      gravityScale: 0.9,
      pressureScale: 0.9,
      bounce: 0.15
    });

    this._defineMaterial("sand", {
      color: new THREE.Color(0xf5e0a3),
      densityScale: 2.0,
      viscosityScale: 0.3,
      gravityScale: 1.5,
      pressureScale: 1.6,
      bounce: 0.05
    });

    this._defineMaterial("smoke", {
      color: new THREE.Color(0xc9d0dd),
      densityScale: 0.25,
      viscosityScale: 0.6,
      gravityScale: 0.1,
      pressureScale: 0.4,
      bounce: 0.1
    });
  }

  _defineMaterial(name, props) {
    const index = this.materials.length;
    this.nameToIndex.set(name, index);
    this.materials.push({
      name,
      color: props.color.clone(),
      densityScale: props.densityScale,
      viscosityScale: props.viscosityScale,
      gravityScale: props.gravityScale,
      pressureScale: props.pressureScale,
      bounce: props.bounce
    });
  }

  getIndex(name) {
    const idx = this.nameToIndex.get(name);
    return idx ?? 0;
  }

  getProperties(index) {
    return this.materials[index];
  }

  getAllRuntime() {
    return this.materials;
  }
}