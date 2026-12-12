import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PerspectiveCamera, Scene, Texture } from "three";
import HomeModel, { type HomeExhibitModel } from "./HomeModel";
import { createParticleDissolve } from "./particleDissolve";

const probes = vi.hoisted(() => ({
  frames: vi.fn(), mixer: vi.fn(), parseGate: vi.fn<() => Promise<void> | void>(), disposed: vi.fn(), gpu: vi.fn(),
  compile: vi.fn<(scene: Scene, camera: PerspectiveCamera) => Promise<void> | void>(),
  upload: vi.fn<(texture: Texture) => void>(), textureDisposed: vi.fn(),
}));

vi.mock("three", async (original) => {
  const three = await original<typeof import("three")>();
  return {
    ...three,
    WebGLRenderer: class {
      readonly domElement = document.createElement("canvas");
      constructor() { probes.gpu("allocate"); }
      setClearColor() {} setPixelRatio() {} setSize() {} dispose() {}
      forceContextLoss() { probes.gpu("release"); }
      async compileAsync(scene: Scene, camera: PerspectiveCamera) { await probes.compile(scene, camera); }
      initTexture(texture: Texture) { probes.upload(texture); }
      render(_scene: unknown, camera: PerspectiveCamera) {
        probes.frames(camera.position.toArray());
      }
    },
    PMREMGenerator: class {
      fromScene() { return { texture: new three.Texture(), dispose() {} }; }
      dispose() {}
    },
    AnimationMixer: class extends three.AnimationMixer {
      override update(dt: number) { probes.mixer(dt); return super.update(dt); }
    },
  };
});

vi.mock("three/examples/jsm/loaders/GLTFLoader.js", async () => {
  const three = await import("three");
  return { GLTFLoader: class {
    async parseAsync(data: ArrayBuffer) {
      const scene = new three.Group();
      const geometry = new three.BoxGeometry(2, 1, 2);
      geometry.addEventListener("dispose", () => probes.disposed(data.byteLength));
      const material = data.byteLength ? new three.MeshBasicMaterial() : new three.MeshStandardMaterial();
      if (data.byteLength === 2) {
        material.map = new three.Texture();
        material.alphaMap = new three.Texture();
        for (const texture of [material.map, material.alphaMap]) {
          texture.addEventListener("dispose", () => probes.textureDisposed(texture));
        }
      }
      scene.add(new three.Mesh(geometry, material));
      await probes.parseGate();
      return { scene, animations: data.byteLength ? [] : [new three.AnimationClip("Train", 4, [])] };
    }
  } };
});

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

function holdNextCompilation() {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  probes.compile.mockReturnValueOnce(pending);
  return finish;
}

async function setup(reduced: boolean) {
  const callbacks = new Map<number, FrameRequestCallback>();
  let handle = 0;
  let visible = true;
  let intersection: ((rows: { isIntersecting: boolean }[]) => void) | undefined;
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true, arrayBuffer: async () => new ArrayBuffer(url.includes("tokyo") ? 0 : 1),
  })));
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: reduced }));
  vi.spyOn(document, "hidden", "get").mockImplementation(() => !visible);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(580);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: typeof intersection) { intersection = callback; }
    observe() { intersection?.([{ isIntersecting: true }]); }
    disconnect() {}
  });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callbacks.set(++handle, callback);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (key: number) => { callbacks.delete(key); });
  function tick(now: number) {
    act(() => {
      const work = [...callbacks.values()];
      callbacks.clear();
      work.forEach((callback) => callback(now));
    });
  }
  const presented = vi.fn();
  const { rerender } = render(<HomeModel onPresent={presented} />);
  await waitFor(() => expect(callbacks.size).toBe(1));
  tick(100);
  return {
    tick,
    presented,
    select(model: HomeExhibitModel) { rerender(<HomeModel model={model} onPresent={presented} />); },
    pending: () => callbacks.size,
    eye: () => probes.frames.mock.lastCall?.[0],
    onScreen: (isIntersecting: boolean) => act(() => intersection?.([{ isIntersecting }])),
    showPage(value: boolean) {
      visible = value;
      fireEvent(document, new Event("visibilitychange"));
    },
  };
}

describe("exhibit orbit controls", () => {
  function openingPreview() {
    const gate = new AbortController();
    const waitForOpening = vi.spyOn(gate.signal, "addEventListener");
    let download!: (binary: ArrayBuffer) => void;
    const binary = new Promise<ArrayBuffer>((resolve) => { download = resolve; });
    vi.stubGlobal("WebGL2RenderingContext", class {});
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: () => binary })));
    const presented = vi.fn();
    const { unmount } = render(<HomeModel openingSignal={gate.signal} onPresent={presented} />);
    const image = document.querySelector<HTMLImageElement>(".home-model-poster")!;
    image.decode = async () => {};
    return { gate, waitForOpening, download, presented, image, unmount };
  }

  it("downloads during the opening, then parses once the displayed poster's opening finishes", async () => {
    const app = openingPreview();
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.load(app.image);
    await waitFor(() => expect(app.presented).toHaveBeenCalledOnce());
    app.download(new ArrayBuffer(0));
    await waitFor(() => expect(app.waitForOpening).toHaveBeenCalled());
    expect(probes.parseGate).not.toHaveBeenCalled();
    expect(probes.gpu).not.toHaveBeenCalled();
    // Stop at parse: the other viewer tests exercise the real renderer lifecycle.
    probes.parseGate.mockRejectedValueOnce(new Error("fixture ends at parse"));
    await act(async () => app.gate.abort());
    await waitFor(() => expect(probes.parseGate).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(["pending", "failed"])("waits for the curtain even with a %s opening poster", async (state) => {
    const app = openingPreview();
    if (state === "failed") fireEvent.error(app.image);
    probes.parseGate.mockRejectedValueOnce(new Error("fixture ends at parse"));
    app.download(new ArrayBuffer(0));
    await waitFor(() => expect(app.waitForOpening).toHaveBeenCalled());
    expect(probes.parseGate).not.toHaveBeenCalled();
    expect(probes.gpu).not.toHaveBeenCalled();
    await act(async () => app.gate.abort());
    await waitFor(() => expect(probes.parseGate).toHaveBeenCalledOnce());
  });

  it("discards the buffered initial model if the visitor leaves before the opening ends", async () => {
    const app = openingPreview();
    fireEvent.load(app.image);
    await waitFor(() => expect(app.presented).toHaveBeenCalledOnce());
    app.download(new ArrayBuffer(0));
    await waitFor(() => expect(app.waitForOpening).toHaveBeenCalled());
    await act(async () => app.unmount());
    await act(async () => app.gate.abort());
    expect(probes.parseGate).not.toHaveBeenCalled();
    expect(probes.gpu).not.toHaveBeenCalled();
  });

  it("keeps 3D controls hidden until shaders compile, both textures upload and a frame is drawn", async () => {
    const app = await setup(true);
    const finish = holdNextCompilation();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(new Uint8Array(2)));
    const next = { url: "/textured.glb", poster: "/textured.webp", label: "纹理展品" };
    app.select(next);
    await waitFor(() => expect(probes.compile).toHaveBeenCalledTimes(2));
    const [scene, camera] = probes.compile.mock.lastCall!;
    expect(scene.isScene && camera.isPerspectiveCamera).toBe(true);
    const group = () => screen.queryByRole("group", { name: next.label });
    const framesBefore = probes.frames.mock.calls.length;
    expect(group()).toBeNull();
    expect(screen.queryByRole("group", { name: "模型控制" })).toBeNull();
    expect(probes.upload).not.toHaveBeenCalled();
    expect(app.pending()).toBe(0);

    await act(async () => finish());
    expect(group()).toBeNull();
    for (const now of [120, 140]) {
      const uploaded = probes.upload.mock.calls.length;
      expect(app.pending()).toBe(1);
      await act(async () => app.tick(now));
      expect(probes.upload).toHaveBeenCalledTimes(uploaded + 1);
      expect(group()).toBeNull();
      expect(probes.frames).toHaveBeenCalledTimes(framesBefore);
    }
    expect(new Set(probes.upload.mock.calls.map(([texture]) => texture)).size).toBe(2);
    app.tick(160);
    expect(group()).toBeVisible();
    expect(screen.getByRole("group", { name: "模型控制" })).toBeVisible();
  });

  it("releases an exhibit during compilation and ignores its late completion after a quick switch", async () => {
    const app = await setup(true);
    const finishOld = holdNextCompilation();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(new Uint8Array(2)));
    app.select({ url: "/old.glb", poster: "/old.webp", label: "被替换的展品" });
    await waitFor(() => expect(probes.compile).toHaveBeenCalledTimes(2));
    const oldCanvas = document.querySelector(".home-model-canvas canvas")!;
    const oldSignal = vi.mocked(fetch).mock.lastCall?.[1]?.signal;
    expect(oldCanvas).toBeInTheDocument();

    const finishLatest = holdNextCompilation();
    const latest = { url: "/latest.glb", poster: "/latest.webp", label: "最终展品" };
    app.select(latest);
    await waitFor(() => expect(probes.compile).toHaveBeenCalledTimes(3));
    expect(oldCanvas).not.toBeInTheDocument();
    expect(oldSignal?.aborted).toBe(true);
    expect(probes.gpu.mock.calls.flat()).toEqual(["allocate", "release", "allocate", "release", "allocate"]);
    expect(probes.disposed.mock.calls.flat()).toEqual([0, 2]);
    expect(new Set(probes.textureDisposed.mock.calls.flat()).size).toBe(2);
    await act(async () => finishOld());
    expect(app.pending()).toBe(0);
    expect(probes.upload).not.toHaveBeenCalled();
    expect(app.presented).not.toHaveBeenCalledWith("/old.glb");
    expect(screen.queryByRole("group", { name: "模型控制" })).toBeNull();

    await act(async () => finishLatest());
    app.tick(160);
    expect(screen.getByRole("group", { name: latest.label })).toBeVisible();
    expect(app.presented.mock.lastCall).toEqual([latest.url]);
    expect(document.querySelectorAll(".home-model-canvas canvas")).toHaveLength(1);
    expect(probes.textureDisposed).toHaveBeenCalledTimes(2);
  });

  it("skips scattering a frame that contains only transparent paper and the soft floor shadow", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      return {
        canvas: this, drawImage() {},
        getImageData: () => ({ data: Uint8ClampedArray.from([0, 0, 0, 0, 20, 35, 45, 79]) }),
      } as unknown as CanvasRenderingContext2D;
    });
    expect(createParticleDissolve(document.createElement("canvas"), 2, 1)).toBeNull();
  });
  it("keeps the correct poster after a failed fetch and can still switch to a working model", async () => {
    const app = await setup(true);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 404 }));
    app.select({ url: "/missing.glb", poster: "/missing.webp", label: "未载入的展品" });
    fireEvent.load(document.querySelector(".home-model-poster")!);
    await screen.findByText("当前显示静态预览");
    expect(screen.getByRole("img", { name: "未载入的展品" })).toHaveAttribute("src", "/missing.webp");
    expect(document.querySelector(".home-model-canvas canvas")).toBeNull();
    app.select({ url: "/scan.glb", poster: "/scan.webp", label: "扫描样本" });
    await waitFor(() => expect(app.pending()).toBe(1));
    app.tick(120);
    expect(screen.getByRole("group", { name: "扫描样本" })).toBeVisible();
  });

  it("holds a failed selection, then dissolves only after decode and captures the grains on interruption", async () => {
    const app = await setup(false);
    const originalUrl = app.presented.mock.lastCall?.[0];
    const drawImage = vi.fn();
    // Only the outgoing 2D snapshot is needed. The new GLBs in this test all fail to load.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementationOnce(function (this: HTMLCanvasElement) {
      return { canvas: this, drawImage } as unknown as CanvasRenderingContext2D;
    });
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 404 }));
    app.select({ url: "/bad.glb", poster: "/bad.webp", label: "缺失展品" });
    fireEvent.error(document.querySelector(".home-model-poster")!);
    await screen.findByText(/已保留上一画面/);
    const still = document.querySelector(".home-model-held canvas");
    expect(still).toBeTruthy();
    expect(drawImage).toHaveBeenCalled();
    expect(app.presented.mock.lastCall).toEqual([originalUrl]);
    expect(probes.gpu.mock.calls.flat()).toEqual(["allocate", "release"]);

    app.select({ url: "/fallback.glb", poster: "/good.webp", label: "封面展品" });
    expect(document.querySelector(".home-model-held canvas")).toBe(still);
    let decode!: () => void;
    const image = document.querySelector(".home-model-poster") as HTMLImageElement;
    image.decode = () => new Promise<void>((resolve) => { decode = resolve; });
    const arc = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
      return {
        canvas: this, drawImage, arc, fillRect() {}, clearRect() {}, beginPath() {}, fill() {}, setTransform() {},
        createLinearGradient: () => ({ addColorStop() {} }),
        getImageData: () => {
          const pixels = new Uint8ClampedArray(this.width * this.height * 4);
          pixels.set([30, 100, 58, 255], Math.floor(pixels.length / 8) * 4);
          return { data: pixels };
        },
      } as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(image, "naturalWidth", "get").mockReturnValue(1200);
    vi.spyOn(image, "naturalHeight", "get").mockReturnValue(900);
    const incoming = document.querySelector(".home-model-image") as HTMLElement;
    const outgoing = document.querySelector(".home-model-held") as HTMLElement;
    fireEvent.load(image);
    expect(app.presented.mock.lastCall).toEqual([originalUrl]);
    expect(outgoing.firstElementChild).toBe(still);
    const start = performance.now();
    await act(async () => decode());
    expect(app.presented.mock.lastCall).toEqual(["/fallback.glb"]);
    const grains = outgoing.querySelector(".home-model-dissolve");
    expect(grains).toBeInstanceOf(HTMLCanvasElement);
    app.tick(start + 435);
    expect(arc).toHaveBeenCalled();
    expect(Number(incoming.style.opacity)).toBeGreaterThan(0);
    expect(Number(incoming.style.opacity)).toBeLessThan(1);
    app.select({ url: "/next.glb", poster: "/next.webp", label: "下一件" });
    expect(drawImage.mock.calls.some(([source]) => source === grains)).toBe(true);
    expect(document.querySelector(".home-model-dissolve")).toBeNull();
    expect(document.querySelector(".home-model-held canvas")).toBeInTheDocument();
    fireEvent.load(document.querySelector(".home-model-poster")!);
    await waitFor(() => expect(document.querySelector(".home-model-dissolve")).toBeInTheDocument());
    const nextStart = performance.now();
    app.tick(nextStart + 600);
    expect(document.querySelector(".home-model-dissolve")).toBeInTheDocument();
    app.tick(nextStart + 900);
    expect(document.querySelector(".home-model-held")).toBeNull();
    expect(screen.getByText("当前显示静态预览")).toBeInTheDocument();
  });

  it("discards a late decoded exhibit and uses the selected model's poster, camera and controls", async () => {
    const app = await setup(true);
    const tokyoCamera = app.eye();
    let finishDecode!: () => void;
    probes.parseGate.mockImplementationOnce(() => new Promise<void>((resolve) => { finishDecode = resolve; }));
    app.select({ url: "/slow.glb", poster: "/slow.webp", label: "慢模型" });
    await waitFor(() => expect(finishDecode).toBeDefined());
    const signal = vi.mocked(fetch).mock.lastCall?.[1]?.signal;
    const scan = { url: "/scan.glb", poster: "/scan.webp", label: "扫描样本", yaw: -0.9, pitch: 0.3 };
    app.select(scan);
    expect(signal?.aborted).toBe(true);
    expect(screen.getByRole("img", { name: scan.label })).toHaveAttribute("src", scan.poster);
    expect(screen.queryByRole("button", { name: "播放动画" })).not.toBeInTheDocument();
    await waitFor(() => expect(app.pending()).toBe(1));
    app.tick(120);
    expect(screen.getByRole("group", { name: scan.label })).toBeVisible();
    expect(screen.getByRole("button", { name: "复位" })).toHaveAccessibleDescription(/000°/);
    expect(app.eye()).not.toEqual(tokyoCamera);
    await act(async () => { finishDecode(); });
    expect(probes.disposed).toHaveBeenCalledWith(1);
    expect(screen.queryByRole("button", { name: "播放动画" })).not.toBeInTheDocument();
    expect(document.querySelectorAll(".home-model-canvas canvas")).toHaveLength(1);
  });

  it("keeps the orbit marker and compass on the rendered azimuth on keyboard, orbit and reset", async () => {
    const app = await setup(true);
    const compass = screen.getByRole("button", { name: "复位" });
    const startingEye = app.eye();
    function checkBearing(degrees: number) {
      const [x, , z] = app.eye();
      const relativeYaw = Math.atan2(x, z) - Math.atan2(startingEye[0], startingEye[2]);
      expect((Math.round(relativeYaw * 180 / Math.PI) + 360) % 360).toBe(degrees);
      expect(compass.querySelector("g")).toHaveAttribute("transform", `rotate(${degrees} 14 14)`);
      expect(compass).toHaveAccessibleDescription(new RegExp(`${String(degrees).padStart(3, "0")}°`));
      const marker = screen.getByRole("button", { name: /[启暂].*环绕/ }).querySelector(".orbit-position")!;
      const angle = degrees * Math.PI / 180;
      expect(Number(marker.getAttribute("cx"))).toBeCloseTo(20 + 14 * Math.sin(angle));
      expect(Number(marker.getAttribute("cy"))).toBeCloseTo(16 + 7 * Math.cos(angle));
    }
    checkBearing(0);
    const canvas = screen.getByRole("group", { name: "Littlest Tokyo 立体街景模型" });
    fireEvent.keyDown(canvas, { key: "ArrowLeft" });
    app.tick(160);
    checkBearing(348);
    fireEvent.click(screen.getByRole("button", { name: "开启环绕" }));
    expect(screen.getByRole("button", { name: "暂停环绕" })).toHaveAttribute("data-orbiting", "true");
    for (const now of [200, 300, 400, 500]) app.tick(now);
    checkBearing(349);
    fireEvent.keyDown(canvas, { key: "Home" });
    app.tick(600);
    checkBearing(0);
    expect(screen.getByRole("button", { name: "开启环绕" })).toHaveAttribute("data-orbiting", "false");
    expect(app.pending()).toBe(0);
  });

  it("keeps the orbit and train independent, hands off to the keyboard, and resets to a still front view", async () => {
    const app = await setup(true);
    const home = app.eye();
    expect(app.pending()).toBe(0);
    expect(screen.getByRole("button", { name: "播放动画" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "开启环绕" }));
    app.tick(1000); app.tick(1040);
    expect(app.eye()).not.toEqual(home);
    expect(probes.mixer.mock.calls.flat().every((dt) => dt === 0)).toBe(true);
    fireEvent.keyDown(screen.getByRole("group", { name: "Littlest Tokyo 立体街景模型" }), { key: "ArrowLeft" });
    app.tick(1100);
    expect(screen.getByRole("button", { name: "开启环绕" })).toBeInTheDocument();
    const manual = app.eye();
    fireEvent.click(screen.getByRole("button", { name: "播放动画" }));
    app.tick(2000); app.tick(2040);
    expect(app.eye()).toEqual(manual);
    expect(probes.mixer.mock.lastCall?.[0]).toBeCloseTo(0.04);
    fireEvent.click(screen.getByRole("button", { name: "复位" }));
    app.tick(2100); app.tick(2200);
    expect(app.eye()).toEqual(home);
    expect(screen.getByRole("button", { name: "暂停动画" })).toBeInTheDocument();
  });

  it("retains the train animation after manual drag and keeps the last drag angle", async () => {
    const app = await setup(false);
    const canvas = screen.getByRole("group", { name: "Littlest Tokyo 立体街景模型" });
    canvas.setPointerCapture = vi.fn();
    const pointer = { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0 };
    fireEvent.pointerDown(canvas, { ...pointer, clientX: 70, clientY: 30 });
    expect(screen.getByRole("button", { name: "开启环绕" })).toBeInTheDocument();
    fireEvent.pointerMove(canvas, { ...pointer, clientX: 115, clientY: 35 });
    fireEvent.pointerUp(canvas, pointer);
    app.tick(140);
    const dragAngle = app.eye();
    expect(screen.getByRole("button", { name: "复位" })).toHaveAccessibleDescription(/337°/);
    app.tick(180);
    expect(app.eye()).toEqual(dragAngle);
    expect(probes.mixer.mock.lastCall?.[0]).toBeCloseTo(0.04);
    fireEvent.click(screen.getByRole("button", { name: "开启环绕" }));
    app.tick(60000);
    expect(app.eye()).toEqual(dragAngle);
    app.tick(60040);
    expect(app.eye()).not.toEqual(dragAngle);
  });

  it("starts both motions by default and discards elapsed off-screen and hidden time", async () => {
    const app = await setup(false);
    expect(screen.getByRole("button", { name: "暂停环绕" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "暂停动画" })).toBeInTheDocument();
    app.tick(140);
    const eye = app.eye();
    app.onScreen(false);
    expect(app.pending()).toBe(0);
    app.onScreen(true); app.tick(50000);
    expect(app.eye()).toEqual(eye);
    app.showPage(false);
    expect(app.pending()).toBe(0);
    app.showPage(true); app.tick(150000);
    expect(app.eye()).toEqual(eye);
    app.tick(150040);
    expect(app.eye()).not.toEqual(eye);
  });
});
