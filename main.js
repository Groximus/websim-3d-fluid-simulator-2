import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { FluidSimulation } from "./simulation.js";
import { MaterialsRegistry } from "./materials.js";
import { setupUI } from "./ui.js";
import { setupInteraction } from "./interaction.js";

const canvas = document.getElementById("scene");

// Renderer
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

// Scene
const scene = new THREE.Scene();
scene.background = null;

// Camera
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
camera.position.set(7, 7, 7);
scene.add(camera);

// Camera target / box center
const BOX_SIZE = 8;
const boxCenter = new THREE.Vector3(0, BOX_SIZE * 0.4, 0);

// Controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(boxCenter);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.7;
controls.enablePan = true;
controls.enableZoom = true;
controls.minDistance = 4;
controls.maxDistance = 18;
controls.maxPolarAngle = Math.PI * 0.49;

// Lights
const hemi = new THREE.HemisphereLight(0xc7d7ff, 0x111015, 0.9);
hemi.position.set(0, 1, 0);
scene.add(hemi);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
keyLight.position.set(3, 6, 4);
keyLight.castShadow = false;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x74b2ff, 0.7);
rimLight.position.set(-4, 3, -5);
scene.add(rimLight);

// Container box
const boxGroup = new THREE.Group();
scene.add(boxGroup);

const innerSize = BOX_SIZE;
const half = innerSize / 2;
const wallThickness = 0.06;
const wallMaterial = new THREE.MeshStandardMaterial({
  color: 0x1c2233,
  roughness: 0.4,
  metalness: 0.1,
  transparent: true,
  opacity: 0.3,
  side: THREE.DoubleSide
});
const floorMaterial = new THREE.MeshStandardMaterial({
  color: 0x12151f,
  roughness: 0.2,
  metalness: 0.9
});

const createWall = (w, h, d, mat) =>
  new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

// Floor
const floor = createWall(innerSize, wallThickness, innerSize, floorMaterial);
floor.position.set(0, wallThickness * -0.5, 0);
boxGroup.add(floor);

// Back / front walls
const back = createWall(innerSize, innerSize, wallThickness, wallMaterial);
back.position.set(0, innerSize * 0.5, -half);
boxGroup.add(back);

const front = createWall(innerSize, innerSize, wallThickness, wallMaterial);
front.position.set(0, innerSize * 0.5, half);
boxGroup.add(front);

// Left / right walls
const left = createWall(wallThickness, innerSize, innerSize, wallMaterial);
left.position.set(-half, innerSize * 0.5, 0);
boxGroup.add(left);

const right = createWall(wallThickness, innerSize, innerSize, wallMaterial);
right.position.set(half, innerSize * 0.5, 0);
boxGroup.add(right);

// Backdrop plane for subtle depth gradient
const backdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshBasicMaterial({
    color: 0x060710,
    transparent: true,
    opacity: 0.8
  })
);
backdrop.position.set(0, 9, -18);
scene.add(backdrop);

// Materials registry
const materialsRegistry = new MaterialsRegistry();

// Fluid simulation
const fluidSim = new FluidSimulation({
  scene,
  boxSize: innerSize,
  materialsRegistry,
  maxParticles: 20000
});

// Resize
function resizeRenderer() {
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resizeRenderer);
resizeRenderer();

// UI & interactions
const ui = setupUI({
  simulation: fluidSim
});

setupInteraction({
  renderer,
  camera,
  scene,
  boxSize: innerSize,
  boxGroup,
  fluidSim,
  ui
});

// Animation loop
let lastTime = performance.now();
let fpsAccumulator = 0;
let fpsFrames = 0;
let fpsLastUpdate = lastTime;

function animate(now) {
  requestAnimationFrame(animate);

  const dt = (now - lastTime) / 1000;
  lastTime = now;

  controls.update();

  const simDt = dt * ui.speedFactor;
  if (ui.doStep) {
    fluidSim.step(Math.min(simDt, 1 / 30));
    ui.doStep = false;
  } else if (!ui.paused) {
    // clamp dt to prevent instability when tab resumes
    const maxDt = 1 / 30;
    let remaining = simDt;
    const subStep = maxDt;
    while (remaining > 0) {
      const step = Math.min(subStep, remaining);
      fluidSim.step(step);
      remaining -= step;
    }
  }

  fluidSim.render();

  renderer.render(scene, camera);

  // FPS stats (smoothed)
  fpsAccumulator += 1 / dt;
  fpsFrames++;
  if (now - fpsLastUpdate > 400) {
    const fps = fpsAccumulator / fpsFrames;
    ui.setFPS(Math.round(fps));
    fpsAccumulator = 0;
    fpsFrames = 0;
    fpsLastUpdate = now;
  }

  ui.setParticleCount(fluidSim.particleCount);
}
requestAnimationFrame(animate);