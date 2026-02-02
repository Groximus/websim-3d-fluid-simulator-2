export function setupUI({ simulation }) {
  const playPauseBtn = document.getElementById("play-pause-btn");
  const stepBtn = document.getElementById("step-btn");
  const speedSlider = document.getElementById("speed-slider");
  const spawnRateSlider = document.getElementById("spawn-rate");
  const particleCountEl = document.getElementById("particle-count");
  const fpsEl = document.getElementById("fps");
  const materialButtons = Array.from(
    document.querySelectorAll("button.material-btn")
  );

  let paused = true;
  let speedFactor = parseFloat(speedSlider.value);
  let doStep = false;
  let spawnRate = parseInt(spawnRateSlider.value, 10);
  let currentMaterial = "water";

  // Start paused
  playPauseBtn.textContent = "Start";

  playPauseBtn.addEventListener("click", () => {
    paused = !paused;
    playPauseBtn.textContent = paused ? "Start" : "Pause";
  });

  stepBtn.addEventListener("click", () => {
    doStep = true;
    paused = true;
    playPauseBtn.textContent = "Start";
  });

  speedSlider.addEventListener("input", () => {
    speedFactor = parseFloat(speedSlider.value);
  });

  spawnRateSlider.addEventListener("input", () => {
    spawnRate = parseInt(spawnRateSlider.value, 10);
  });

  materialButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      materialButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentMaterial = btn.dataset.material;
    });
  });

  const setParticleCount = (count) => {
    particleCountEl.textContent = String(count);
  };

  const setFPS = (fps) => {
    fpsEl.textContent = String(fps);
  };

  return {
    get paused() {
      return paused;
    },
    get speedFactor() {
      return speedFactor;
    },
    get spawnRate() {
      return spawnRate;
    },
    get currentMaterial() {
      return currentMaterial;
    },
    setParticleCount,
    setFPS,
    get doStep() {
      return doStep;
    },
    set doStep(v) {
      doStep = v;
    }
  };
}