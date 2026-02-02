import * as THREE from "three";

/**
 * Handles pointer / touch interaction to inject fluid.
 */
export function setupInteraction({
  renderer,
  camera,
  scene,
  boxSize,
  boxGroup,
  fluidSim,
  ui
}) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); // y=0 plane
  const box = new THREE.Box3().setFromObject(boxGroup);

  let isPointerDown = false;
  let lastInjectionTime = 0;

  function updatePointer(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    pointer.set(x * 2 - 1, -(y * 2 - 1));
  }

  function spawnFromPointer(now) {
    const minInterval = 50; // ms
    if (now - lastInjectionTime < minInterval) return;
    lastInjectionTime = now;

    raycaster.setFromCamera(pointer, camera);

    // Intersect container box
    const intersects = raycaster.intersectObject(boxGroup, true);
    if (!intersects.length) return;

    const hit = intersects[0];
    const p = hit.point.clone();

    // Slightly inside the box
    p.y = Math.min(Math.max(p.y, box.min.y + 0.2), box.max.y - 0.2);
    p.x = Math.min(Math.max(p.x, box.min.x + 0.2), box.max.x - 0.2);
    p.z = Math.min(Math.max(p.z, box.min.z + 0.2), box.max.z - 0.2);

    const dir = raycaster.ray.direction.clone().normalize().multiplyScalar(1.5);

    fluidSim.addParticles({
      position: p,
      velocity: dir,
      count: ui.spawnRate,
      spread: 0.7,
      materialName: ui.currentMaterial
    });
  }

  function onPointerDown(event) {
    isPointerDown = true;
    updatePointer(event);
    spawnFromPointer(performance.now());
  }

  function onPointerMove(event) {
    if (!isPointerDown) return;
    updatePointer(event);
    spawnFromPointer(performance.now());
  }

  function onPointerUp() {
    isPointerDown = false;
  }

  // Support both mouse and touch (single)
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
}