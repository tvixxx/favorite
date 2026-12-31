interface Spring {
  x: number;
  v: number;
}
export function createCurtains(stage: HTMLElement): {
  set: (enabled: boolean) => void;
  dispose: () => void;
} {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const { sin, cos, sqrt, PI } = Math,
    tau = PI * 2;
  const wave = Float32Array.from({ length: 4096 }, (_, i) =>
    sin((i * tau) / 4096)
  );
  const ripple = (a: number) => wave[(a * (4096 / tau)) & 4095];
  const diffuseLut = new Float32Array(2048),
    sheenLut = new Float32Array(2048);

  for (let i = 0; i < 2048; i++) {
    const phi = (tau * i) / 2048 - 1.42;
    const z = 0.5 + 0.5 * cos(phi);
    const slope = 2.15 * sin(phi) + 0.45 * sin(2 * phi);
    const diffuse = Math.max(
      0,
      (0.48 - 0.88 * slope) / sqrt(1 + slope * slope)
    );
    const gloss = diffuse ** 12;

    diffuseLut[i] = (0.12 + 0.88 * z) * (0.14 + 0.72 * diffuse + 0.14 * gloss);
    sheenLut[i] = gloss * z;
  }

  let desired = 0,
    frame = 0,
    last = 0,
    age = 0;
  const spring = () => ({ x: 0, v: 0 });

  function advance(
    node: Spring,
    goal: number,
    frequency: number,
    loss: number,
    dt: number
  ): void {
    node.v +=
      ((goal - node.x) * frequency * frequency -
        2 * loss * frequency * node.v) *
      dt;

    node.x += node.v * dt;
  }

  function panel(side: number):
    | {
        fit: () => void;
        step: (dt: number) => void;
        finish: () => void;
        draw: () => void;
      }
    | undefined {
    const cloth = document.createElement("canvas");

    const ctx = cloth.getContext("2d", { alpha: true });

    if (!ctx) return;
    stage.appendChild(cloth);

    const surface = ctx;
    const rail = spring(),
      middle = spring(),
      hem = spring();
    const speed = side ? 0.984 : 1.02;
    let pixels: ImageData,
      grain: Float32Array,
      w: number,
      h: number,
      rest: number,
      folds: number;

    function fit(): void {
      const width = stage.clientWidth,
        height = stage.clientHeight;
      const gap =
        width > 1256
          ? (width - 1200) / 2
          : width <= 370
          ? 12
          : width <= 700
          ? 16
          : width <= 975
          ? 20
          : 28;
      const size = Math.max(14, Math.min(width * 0.085, gap * 0.91));
      const span = Math.ceil(size * 1.6);

      folds = Math.max(2, Math.min(7, Math.round(size / 23)));
      w = Math.min(
        360,
        Math.ceil(span * Math.min(2, window.devicePixelRatio || 1))
      );

      h = Math.max(128, Math.min(250, Math.ceil(height / 3)));
      rest = (size * w) / span;
      cloth.style.width = span + "px";
      cloth.width = w;
      cloth.height = h;
      pixels = surface.createImageData(w, h);
      grain = new Float32Array(w * h);

      let seed = 3658 + side;

      for (let p = 0; p < grain.length; p++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        grain[p] = seed / 4294967296 - 0.5;
      }

      draw();
    }

    function step(dt: number): void {
      const t = dt * speed;

      // Верхняя кромка ведёт ткань. Низ догоняет её с меньшим затуханием.
      advance(rail, desired, desired ? 16 : 19, 0.87, t);
      advance(middle, rail.x, desired ? 11.2 : 17, desired ? 0.51 : 0.8, t);
      advance(hem, rail.x, desired ? 9.25 : 14, desired ? 0.265 : 0.83, t);
    }

    function finish(): void {
      for (const node of [rail, middle, hem]) {
        node.x = desired;
        node.v = 0;
      }

      draw();
    }

    // Блик зависит от наклона складки, а не от позиции шторы на экране.
    function draw(): void {
      if (!pixels) return;
      if (!desired && hem.x === 0 && rail.x === 0) {
        surface.clearRect(0, 0, w, h);

        return;
      }

      const data = pixels.data;
      const settleWeight = desired ? clamp((2.35 - age) / 0.55) : 1;
      const swing = settleWeight * settleWeight * (3 - 2 * settleWeight);

      for (let row = 0; row < h; row++) {
        const y = row / (h - 1),
          s = 1 - y;
        const raw = s * s * rail.x + 2 * y * s * middle.x + y * y * hem.x;
        const pos = desired + (raw - desired) * swing;
        const lag = (raw - rail.x) * swing;
        const curl =
          0.036 * sin(5 * y + side * 0.55) +
          0.012 * sin(9 * y + side) +
          lag * 0.09 * sin(y * 5);
        const edge = rest * Math.max(0, pos * (1 + curl));
        const rate = (folds * tau) / (rest * (0.78 + 0.22 * pos));
        const phaseShift =
          0.49 * sin(y * 4 + side) + 0.7 * lag + 0.046 * hem.v * y * swing;
        const light =
          (0.94 - 0.24 * y + 0.18 * sin(6.5 * y - 0.5)) * (1 + 0.07 * lag);
        const rowStart = row * w;
        const count = Math.min(w, Math.ceil(edge));

        data.fill(0, (rowStart + count) * 4, (rowStart + w) * 4);
        for (let i = 0; i < count; i++) {
          const dist = (edge - i) / rest;
          const a = dist * rest * rate;
          const phi =
            a +
            0.43 * ripple(a * 0.56 + 1.3 * y + side * 0.3) +
            0.26 * ripple(a * 0.37 + y * 2.7) +
            phaseShift * dist;
          const k = (phi * (2048 / tau)) & 2047;
          const shade = diffuseLut[k],
            glossy = sheenLut[k];
          const trim = Math.max(0, 1 - dist * folds * 12);
          const nap = grain[rowStart + i] * (7 + 27 * shade);
          const intensity =
            light *
            (shade * (0.93 + 0.09 * ripple(phi * 0.31 + y * 3.1)) +
              0.22 * trim);
          const p = (rowStart + i) * 4;

          data[p] = 11 + 189 * intensity + nap;
          data[p + 1] = 2 + 9 * intensity + 18 * glossy + nap * 0.24;
          data[p + 2] = 7 + 22 * intensity + 16 * glossy + nap * 0.31;
          data[p + 3] = 255 * clamp(edge - i);
        }
      }

      surface.putImageData(pixels, 0, 0);
    }

    return { fit, step, finish, draw };
  }

  const pair = [panel(0), panel(1)].filter((p) => p != null);

  function settle(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const p of pair) p.finish();
  }

  function tick(time: number): void {
    let dt = Math.max(0, (time - last) / 1000);

    last = time;
    age += dt;
    if (age > (desired ? 2.36 : 0.82)) {
      settle();

      return;
    }

    while (dt > 0) {
      const step = Math.min(1 / 180, dt);

      for (const p of pair) p.step(step);
      dt -= step;
    }

    for (const p of pair) p.draw();
    frame = requestAnimationFrame(tick);
  }

  function set(enabled: boolean): void {
    if (desired === Number(enabled)) return;
    desired = Number(enabled);
    if (reduced?.matches || !pair.length) {
      settle();

      return;
    }

    last = performance.now();
    age = 0;
    if (!frame) frame = requestAnimationFrame(tick);
  }

  const motion = (): void => {
    if (reduced?.matches) settle();
  };

  reduced?.addEventListener?.("change", motion);

  const fit = (): void => pair.forEach((p) => p.fit());
  const observer = new ResizeObserver(fit);

  observer.observe(stage);
  fit();
  function dispose(): void {
    cancelAnimationFrame(frame);
    observer.disconnect();
    reduced?.removeEventListener?.("change", motion);
    stage.replaceChildren();
  }

  return { set, dispose };
}
