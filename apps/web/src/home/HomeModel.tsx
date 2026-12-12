import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from "react";
import type {
  AnimationMixer, BufferGeometry, Material, Mesh, Object3D, PerspectiveCamera, Skeleton, SkinnedMesh,
  Texture, Vector3, WebGLRenderer, WebGLRenderTarget,
} from "three";

import "./model-controls.css";
import { createParticleDissolve, drawStill, type Still } from "./particleDissolve";

const fill: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" };
const keyboardStep = Math.PI / 15;
const orbitRadiansPerSecond = 2 * Math.PI / 96;

export interface HomeExhibitModel {
  url: string;
  poster: string;
  label: string;
  /** Camera orbit in radians, with yaw zero facing the model from positive Z. */
  yaw?: number;
  pitch?: number;
  /** Initial magnification relative to the orbit-safe framing. */
  zoom?: number;
  /** Vertical camera target offset, as a fraction of the model's height. */
  targetOffsetY?: number;
}

export const TOKYO_MODEL: HomeExhibitModel = {
  url: "/visuals/littlest-tokyo.glb",
  poster: "/visuals/littlest-tokyo.webp",
  label: "Littlest Tokyo 立体街景模型",
};

interface HomeModelProps {
  model?: HomeExhibitModel;
  className?: string;
  poster?: string;
  ariaLabel?: string;
  onPresent?: (url: string) => void;
  /** Aborted when the homepage's first-visit opening ends or the visitor skips it. */
  openingSignal?: AbortSignal;
}

type Three = typeof import("three");
type Orbit = {
  rotate: (yaw: number, pitch: number) => void; zoom: (factor: number) => void;
  reset: () => void; togglePlayback: () => void; toggleOrbit: () => void; stopOrbit: () => void;
};

const homeYaw = Math.atan2(5, 8);
const homePitch = Math.atan2(1.3, Math.hypot(5, 8));

export function frameCamera(
  three: Three, camera: PerspectiveCamera, center: Vector3, halfSize: Vector3,
  yaw: number, pitch: number, zoom: number,
) {
  const forward = new three.Vector3(
    Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
  );
  // Bound all azimuths at the current elevation. The camera can complete an
  // orbit without cropping a corner or zooming in and out as the model turns.
  const horizontalRadius = Math.hypot(halfSize.x, halfSize.z);
  const tangent = Math.tan(three.MathUtils.degToRad(camera.fov / 2));
  const marginY = 1.07 / tangent;
  const marginX = marginY / camera.aspect;
  const sin = Math.sin(pitch), cos = Math.cos(pitch);
  const fit = Math.max(
    halfSize.y * Math.abs(sin) + horizontalRadius * Math.hypot(cos, marginX),
    halfSize.y * Math.abs(sin + marginY * cos) + horizontalRadius * Math.abs(cos - marginY * sin),
    halfSize.y * Math.abs(sin - marginY * cos) + horizontalRadius * Math.abs(cos + marginY * sin),
  );
  const radius = halfSize.length();
  const distance = Math.max(fit / zoom, radius * 1.08);
  camera.near = Math.max(0.001, distance / 1000);
  camera.far = distance + radius * 4;
  camera.position.copy(center).addScaledVector(forward, distance);
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

// A small neutral reflection studio keeps metallic materials visible from all sides.
function studioLighting(three: Three, renderer: WebGLRenderer, studio: import("three").Scene) {
  const pmrem = new three.PMREMGenerator(renderer);
  try {
    return pmrem.fromScene(studio, 0.03, 0.1, 100, { size: 128 });
  } finally {
    pmrem.dispose();
  }
}

function groundShadow(three: Three, center: Vector3, size: Vector3) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(20, 35, 45, 0.31)");
  gradient.addColorStop(0.5, "rgba(20, 35, 45, 0.20)");
  gradient.addColorStop(1, "rgba(20, 35, 45, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new three.CanvasTexture(canvas);
  texture.colorSpace = three.SRGBColorSpace;
  const shadow = new three.Mesh(
    new three.PlaneGeometry(size.x * 1.35, size.z * 1.35),
    new three.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(center.x, center.y - size.y * 0.501, center.z);
  return shadow;
}

function collectTextures(material: Material, textures: Set<Texture>) {
  for (const value of Object.values(material)) {
    if (value?.isTexture) textures.add(value as Texture);
  }
}

function prepareMaterials(root: Object3D) {
  let lit = false;
  let needsStudio = false;
  const textures = new Set<Texture>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      collectTextures(material, textures);
      // Reconstruction atlases marked KHR_materials_unlit already contain photographed light.
      if (material.type === "MeshBasicMaterial") material.toneMapped = false;
      else {
        lit = true;
        if ("metalnessMap" in material && material.metalnessMap) needsStudio = true;
      }
    }
  });
  return { lit, needsStudio, textures };
}

// Give the poster and the outgoing particles a frame between texture uploads.
// An unmount also releases a pending wait when the tab is in the background.
function nextUploadFrame(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const id = requestAnimationFrame(finish);
    function finish() {
      cancelAnimationFrame(id);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    signal.addEventListener("abort", finish, { once: true });
  });
}

function releaseModel(root: Object3D) {
  const textures = new Set<Texture>();
  const materials = new Set<Material>();
  const geometries = new Set<BufferGeometry>();
  const skeletons = new Set<Skeleton>();
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    if ((mesh as SkinnedMesh).isSkinnedMesh) skeletons.add((mesh as SkinnedMesh).skeleton);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      collectTextures(material, textures);
    }
  });
  const bitmaps = new Set<ImageBitmap>();
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) {
      bitmaps.add(texture.image);
    }
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
}

type Capture = () => Still | null;

export default function HomeModel({ model = TOKYO_MODEL, className = "", poster, ariaLabel, onPresent, openingSignal }: HomeModelProps) {
  const capture = useRef<Capture | null>(null);
  const [entry, setEntry] = useState<{ model: HomeExhibitModel; still: Still | null }>(() => ({ model, still: null }));
  // Photograph only on selection, while the outgoing renderer still owns the visible camera and material state.
  // The old canvas is unmounted before the incoming renderer starts.
  useLayoutEffect(() => {
    if (entry.model.url !== model.url) setEntry({ model, still: capture.current?.() ?? null });
  }, [entry.model.url, model]);
  const clearStill = useCallback((url: string) => {
    setEntry((active) => active.model.url === url && active.still ? { ...active, still: null } : active);
  }, []);
  const active = entry.model.url === model.url ? model : entry.model;
  return <ModelCanvas key={active.url} {...active} poster={poster ?? active.poster} label={ariaLabel ?? active.label}
    capture={capture} still={entry.still} clearStill={clearStill} onPresent={onPresent}
    openingSignal={openingSignal} className={className} />;
}

function ModelCanvas({
  className, url, poster, label, yaw: initialYaw = homeYaw, pitch: initialPitch = homePitch, zoom: initialZoom = 1,
  targetOffsetY = 0, capture, still, clearStill, onPresent, openingSignal,
}: HomeExhibitModel & {
  className: string; capture: RefObject<Capture | null>; still: Still | null;
  clearStill: (url: string) => void; onPresent?: (url: string) => void; openingSignal?: AbortSignal;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const imageLayer = useRef<HTMLDivElement>(null);
  const heldLayer = useRef<HTMLDivElement>(null);
  const compassNeedle = useRef<SVGGElement>(null);
  const compassReading = useRef<HTMLSpanElement>(null);
  const orbitPosition = useRef<SVGCircleElement>(null);
  const graduation = useRef<SVGGElement>(null);
  const axes = useRef<SVGGElement>(null);
  const renderFrame = useRef<(() => HTMLCanvasElement) | null>(null);
  const [posterState, setPosterState] = useState<"pending" | "decoded" | "failed">("pending");
  const announced = useRef(false);
  const orbit = useRef<Orbit | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "poster">("loading");
  const [playback, setPlayback] = useState<"none" | "paused" | "playing">("none");
  const [orbiting, setOrbiting] = useState(false);
  const instructions = useId();
  const bearingDescription = useId();
  const present = phase === "ready" || posterState === "decoded";

  useEffect(() => {
    const image = posterRef.current;
    if (!image) return;
    let active = true;
    function failed() { if (active) setPosterState("failed"); }
    function loaded() {
      if (!image) return;
      if (typeof image.decode === "function") {
        void image.decode().then(() => { if (active) setPosterState("decoded"); }, failed);
      } else if (active) setPosterState("decoded");
    }
    image.addEventListener("load", loaded);
    image.addEventListener("error", failed);
    if (image.complete) {
      if (image.naturalWidth) loaded(); else failed();
    }
    return () => {
      active = false;
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", failed);
    };
  }, [poster]);

  useLayoutEffect(() => {
    if (still) heldLayer.current?.replaceChildren(still);
  }, [still]);

  useLayoutEffect(() => {
    capture.current = () => {
      const img = posterRef.current, incoming = imageLayer.current, held = heldLayer.current;
      if (!incoming || (still && !present)) return still;
      try {
        const live = phase === "ready" ? renderFrame.current?.() : null;
        if (!live && !img?.naturalWidth) return still;
        const frame = document.createElement("canvas");
        const scale = Math.min(window.devicePixelRatio || 1, 2);
        frame.width = Math.max(1, Math.round(incoming.clientWidth * scale));
        frame.height = Math.max(1, Math.round(incoming.clientHeight * scale));
        const ctx = frame.getContext("2d");
        if (ctx) {
          const visible = Number(getComputedStyle(incoming).opacity || 1);
          if (visible > 0) {
            if (img?.naturalWidth) drawStill(ctx, img, Number(getComputedStyle(img).opacity || 1));
            if (live && hostRef.current) drawStill(ctx, live, Number(getComputedStyle(hostRef.current).opacity || 1));
            // The poster and live canvas can overlap. Apply their parent's opacity to the group once.
            if (visible < 1) {
              ctx.globalCompositeOperation = "destination-in";
              ctx.globalAlpha = visible;
              ctx.fillRect(0, 0, frame.width, frame.height);
              ctx.globalCompositeOperation = "source-over";
            }
          }
          if (still && held) {
            const displayed = held.firstElementChild;
            drawStill(ctx, displayed instanceof HTMLCanvasElement ? displayed : still);
          }
          return frame;
        }
      } catch {
        // A lost context can reject the last draw. Its already-decoded poster remains available.
      }
      if (still || !img?.naturalWidth) return still;
      const posterCopy = img.cloneNode() as HTMLImageElement;
      posterCopy.className = "";
      posterCopy.removeAttribute("style");
      posterCopy.alt = "";
      return posterCopy;
    };
    return () => { capture.current = null; };
  }, [capture, phase, present, still]);

  useLayoutEffect(() => {
    if (!present || announced.current) return;
    announced.current = true;
    onPresent?.(url);
  }, [present, onPresent, url]);

  useLayoutEffect(() => {
    const incoming = imageLayer.current, held = heldLayer.current;
    if (!present || !still || !incoming || !held) return;
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce), (forced-colors: active)");
    const finish = () => clearStill(url);
    if (!preference || preference.matches || document.hidden || !window.requestAnimationFrame) {
      finish();
      return;
    }
    const dissolve = createParticleDissolve(still, held.clientWidth, held.clientHeight);
    if (!dissolve) {
      finish();
      return;
    }
    held.replaceChildren(dissolve.canvas);
    incoming.style.opacity = "0";
    const start = performance.now();
    let frame = requestAnimationFrame(function update(now) {
      const progress = Math.max(0, (now - start) / dissolve.duration);
      if (progress >= 1) {
        finish();
        return;
      }
      const enter = Math.min(1, Math.max(0, (progress - .10) / .77));
      incoming.style.opacity = String(enter * enter * (3 - 2 * enter));
      dissolve.paint(progress);
      frame = requestAnimationFrame(update);
    });
    preference.addEventListener("change", finish);
    document.addEventListener("visibilitychange", finish);
    return () => {
      cancelAnimationFrame(frame);
      incoming.style.removeProperty("opacity");
      held.replaceChildren(still);
      preference.removeEventListener("change", finish);
      document.removeEventListener("visibilitychange", finish);
    };
  }, [present, still, clearStill, url]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window.WebGL2RenderingContext === "undefined") {
      setPhase("poster");
      return;
    }
    const controller = new AbortController();
    let closed = false;
    let renderer: WebGLRenderer | undefined;
    let model: Object3D | undefined;
    let stage: Object3D | undefined;
    let lighting: WebGLRenderTarget | undefined;
    let mixer: AnimationMixer | undefined;
    let observer: ResizeObserver | undefined;
    let viewport: IntersectionObserver | undefined;
    let frame = 0;

    function release() {
      controller.abort();
      orbit.current = null;
      renderFrame.current = null;
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      viewport?.disconnect();
      if (model && mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(model);
      }
      const displayed = stage ?? model;
      if (displayed) releaseModel(displayed);
      stage = model = undefined;
      lighting?.dispose();
      lighting = undefined;
      if (renderer) {
        renderer.domElement.removeEventListener("webglcontextlost", fail);
        renderer.domElement.remove();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer = undefined;
      }
    }

    function fail() {
      if (closed) return;
      closed = true;
      release();
      setPhase("poster");
    }

    async function start(element: HTMLDivElement) {
      const [THREE, { GLTFLoader }, binary] = await Promise.all([
        import("three"), import("three/examples/jsm/loaders/GLTFLoader.js"),
        fetch(url, { signal: controller.signal }).then((reply) => {
          if (!reply.ok) throw new Error("Cannot load the exhibit");
          return reply.arrayBuffer();
        }),
      ]);
      if (closed) return;
      // Download behind the curtain. Parsing starts after the title lands or
      // the visitor skips, even if the preview image has not decoded.
      if (openingSignal && !openingSignal.aborted) {
        await new Promise<void>((resolve) => {
          const resume = () => resolve();
          openingSignal.addEventListener("abort", resume, { once: true, signal: controller.signal });
          controller.signal.addEventListener("abort", resume, { once: true, signal: openingSignal });
        });
        if (closed) return;
      }
      const resourceRoot = new URL(".", new URL(url, document.baseURI)).href;
      const gltf = await new GLTFLoader().parseAsync(binary, resourceRoot);
      if (closed) {
        releaseModel(gltf.scene);
        return;
      }
      model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model, true);
      const size = bounds.getSize(new THREE.Vector3());
      if (bounds.isEmpty() || size.length() <= 0 || !Number.isFinite(size.length())) {
        throw new Error("Empty exhibit");
      }
      const { lit, needsStudio, textures } = prepareMaterials(model);
      const studio = needsStudio ? await import("three/examples/jsm/environments/RoomEnvironment.js") : undefined;
      if (closed) return;
      // Allocate a GPU context only for the latest fully decoded asset.
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1;
      renderer.setClearColor(0x000000, 0);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      Object.assign(renderer.domElement.style, { width: "100%", height: "100%", display: "block" });
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.addEventListener("webglcontextlost", fail);
      element.append(renderer.domElement);

      const center = bounds.getCenter(new THREE.Vector3());
      const halfSize = size.clone().multiplyScalar(0.5);
      const scene = new THREE.Scene();
      stage = scene;
      scene.add(model);
      if (studio) {
        const room = new studio.RoomEnvironment();
        try {
          lighting = studioLighting(THREE, renderer, room);
        } finally {
          room.dispose();
        }
        scene.environment = lighting.texture;
        scene.environmentIntensity = 0.9;
      }
      if (lit) {
        // The street scene can use a direct fill instead of rendering a reflection
        // studio at startup. Keep environment reflections for the PBR samples.
        const key = new THREE.DirectionalLight(0xfff8ec, 0.85);
        key.position.set(3, 5, 4);
        scene.add(key, new THREE.HemisphereLight(0xffffff, 0xdce6ec, studio ? 0.28 : 2.95));
        if (!studio) {
          const rim = new THREE.DirectionalLight(0xe6f4ff, 1.25);
          rim.position.set(-3, 3, -4);
          scene.add(rim);
        }
        const shadow = groundShadow(THREE, center, size);
        if (shadow) scene.add(shadow);
      }
      // Shift the orbit pivot without moving the floor or rescaling the mesh.
      center.y += targetOffsetY * size.y;
      const camera = new THREE.PerspectiveCamera(36, 1, 0.01, 100);
      // Prepare with the same lighting and materials used for the first visible draw.
      // Asking the driver for an unfinished shader here used to block the particle animation.
      await renderer.compileAsync(scene, camera);
      if (closed) return;
      for (const texture of textures) {
        await nextUploadFrame(controller.signal);
        if (closed) return;
        renderer.initTexture(texture);
      }
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      let playing = gltf.animations.length > 0 && !reducedMotion.matches;
      let autoOrbit = !reducedMotion.matches;
      setOrbiting(autoOrbit);
      if (gltf.animations.length) {
        mixer = new THREE.AnimationMixer(model);
        mixer.clipAction(gltf.animations[0]).play();
        mixer.update(0);
        setPlayback(playing ? "playing" : "paused");
      }
      let inViewport = typeof IntersectionObserver === "undefined";
      let yaw = initialYaw, pitch = initialPitch, zoom = initialZoom;
      let lastBearing = 0;
      let cameraDirty = true;
      let lastTick = 0;
      let rendered = false;

      function paint(now: number) {
        frame = 0;
        if (!renderer || !inViewport || document.hidden) return;
        if (!element.clientWidth || !element.clientHeight) return;
        const animating = Boolean(mixer && playing);
        const moving = animating || autoOrbit;
        if (moving && !cameraDirty && lastTick && now - lastTick < 32) {
          requestPaint();
          return;
        }
        const dt = lastTick ? Math.min((now - lastTick) / 1000, 0.1) : 0;
        if (autoOrbit && dt) yaw = (yaw + dt * orbitRadiansPerSecond) % (2 * Math.PI);
        if (cameraDirty || autoOrbit) {
          camera.aspect = element.clientWidth / element.clientHeight;
          frameCamera(THREE, camera, center, halfSize, yaw, pitch, zoom);
          if (axes.current) {
            const cos = Math.cos(yaw), sin = Math.sin(yaw), elevation = Math.sin(pitch);
            axes.current.setAttribute("transform", `matrix(${cos} ${sin * elevation} ${-sin} ${cos * elevation} 22 25)`);
          }
          // Each exhibit's starting view is 000°. Update the dial only when its displayed degree changes.
          const bearing = THREE.MathUtils.euclideanModulo(Math.round(THREE.MathUtils.radToDeg(yaw - initialYaw)), 360);
          if (bearing !== lastBearing && compassNeedle.current && compassReading.current) {
            compassNeedle.current.setAttribute("transform", `rotate(${bearing} 14 14)`);
            compassReading.current.textContent = `${String(bearing).padStart(3, "0")}°`;
            graduation.current?.setAttribute("transform", `translate(${-(bearing % 30) * 2} 0)`);
            const angle = THREE.MathUtils.degToRad(bearing);
            orbitPosition.current?.setAttribute("cx", String(20 + 14 * Math.sin(angle)));
            orbitPosition.current?.setAttribute("cy", String(16 + 7 * Math.cos(angle)));
            lastBearing = bearing;
          }
          cameraDirty = false;
        }
        if (animating) mixer?.update(dt);
        lastTick = now;
        try {
          renderer.render(scene, camera);
        } catch {
          fail();
          return;
        }
        if (!rendered) {
          rendered = true;
          // WebGL normally discards its drawing buffer after compositing. Render and copy it in the same turn.
          const activeRenderer = renderer;
          renderFrame.current = () => { activeRenderer.render(scene, camera); return activeRenderer.domElement; };
          setPhase("ready");
        }
        if (moving) requestPaint();
      }
      function requestPaint() {
        if (!frame && inViewport && !document.hidden) frame = window.requestAnimationFrame(paint);
      }
      const updatePlayback = () => {
        lastTick = 0;
        setPlayback(playing ? "playing" : "paused");
        requestPaint();
      };
      const changeOrbit = (enabled: boolean) => {
        if (autoOrbit === enabled) return;
        autoOrbit = enabled;
        setOrbiting(enabled);
        // Resume from the visible pose, excluding any time spent paused.
        lastTick = 0;
        requestPaint();
      };
      const visibilityChanged = () => {
        window.cancelAnimationFrame(frame);
        frame = lastTick = 0;
        requestPaint();
      };
      document.addEventListener("visibilitychange", visibilityChanged, { signal: controller.signal });
      if (typeof IntersectionObserver !== "undefined") {
        viewport = new IntersectionObserver(([entry]) => {
          inViewport = entry.isIntersecting;
          visibilityChanged();
        });
        viewport.observe(element);
      }
      reducedMotion.addEventListener("change", () => {
        if (reducedMotion.matches) {
          changeOrbit(false);
          if (mixer) { playing = false; updatePlayback(); }
        }
      }, { signal: controller.signal });
      function invalidateCamera() {
        cameraDirty = true;
        requestPaint();
      }
      orbit.current = {
        stopOrbit() { changeOrbit(false); },
        toggleOrbit() { changeOrbit(!autoOrbit); },
        rotate(dx, dy) {
          changeOrbit(false);
          yaw += dx;
          pitch = THREE.MathUtils.clamp(pitch + dy, Math.min(initialPitch, 0.035), Math.max(initialPitch, 1.32));
          invalidateCamera();
        },
        zoom(factor) {
          changeOrbit(false);
          zoom = THREE.MathUtils.clamp(zoom * factor, initialZoom * 0.78, initialZoom * 1.6);
          invalidateCamera();
        },
        reset() {
          changeOrbit(false);
          yaw = initialYaw; pitch = initialPitch; zoom = initialZoom;
          invalidateCamera();
        },
        togglePlayback() { if (mixer) { playing = !playing; updatePlayback(); } },
      };
      const resize = () => {
        if (!renderer) return;
        renderer.setSize(element.clientWidth, element.clientHeight, false);
        invalidateCamera();
      };
      observer = new ResizeObserver(resize);
      observer.observe(element);
      resize();
    }
    void start(host).catch(fail);
    return () => { closed = true; release(); };
  }, [url, initialYaw, initialPitch, initialZoom, targetOffsetY, openingSignal]);

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!orbit.current || event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case "ArrowLeft": orbit.current.rotate(-keyboardStep, 0); break;
      case "ArrowRight": orbit.current.rotate(keyboardStep, 0); break;
      case "ArrowUp": orbit.current.rotate(0, keyboardStep); break;
      case "ArrowDown": orbit.current.rotate(0, -keyboardStep); break;
      case "+": case "=": orbit.current.zoom(1.12); break;
      case "-": orbit.current.zoom(1 / 1.12); break;
      case "Home": orbit.current.reset(); break;
      default: return;
    }
    event.preventDefault();
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!orbit.current || !event.isPrimary || event.button !== 0) return;
    if (event.pointerType !== "touch") orbit.current.stopOrbit();
    pointer.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY, dragging: event.pointerType !== "touch",
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const last = pointer.current;
    if (!last || last.id !== event.pointerId || !orbit.current) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    if (!last.dragging) {
      if (Math.abs(dx) < 7 || Math.abs(dx) <= Math.abs(dy)) return;
      last.dragging = true;
    }
    last.x = event.clientX;
    last.y = event.clientY;
    orbit.current.rotate(-dx * 0.009, event.pointerType === "touch" ? 0 : dy * 0.009);
  }
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id === event.pointerId) pointer.current = null;
  }

  return (
    <div className={`home-model ${className}`.trim()} style={fill} data-phase={phase}
      data-handoff={still ? (present ? "blending" : "holding") : undefined}>
      <div className="home-model-surface">
        <div className="viewfinder" aria-hidden="true">
          <svg className="viewfinder-scale" viewBox="0 0 180 20" fill="none">
            <g ref={graduation} stroke="currentColor">
              {[0, 60, 120, 180].map(x => <path key={x} transform={`translate(${x}.5 0)`}
                d="M0 1v4M10 1v4M20 1v4M30 1v9M40 1v4M50 1v4" />)}
            </g>
            <path d="M86 18l4-5 4 5Z" fill="currentColor" />
          </svg>
          <svg className="viewfinder-axes" viewBox="0 0 44 42" fill="none" stroke="currentColor">
            <path d="M22 25V6m-2 3 2-3 2 3" />
            <g ref={axes}>
              <path d="M19 0H0V19" vectorEffect="non-scaling-stroke" />
              <path d="M-10 0H0V-10" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
            </g>
            <circle cx="22" cy="25" r="1.8" fill="currentColor" />
          </svg>
        </div>
        <div className="home-model-image" style={fill} ref={imageLayer} aria-hidden={Boolean(still && !present)}>
          <img ref={posterRef} className="home-model-poster" src={poster}
            alt={phase === "ready" || posterState === "failed" ? "" : label} draggable={false}
            hidden={posterState === "failed"} fetchPriority="high" style={{ ...fill, objectFit: "contain" }} />
          <div ref={hostRef} className="home-model-canvas" tabIndex={phase === "ready" ? 0 : -1}
            role="group" aria-label={label} aria-roledescription="交互式三维模型"
            title="拖动或用方向键旋转，+ / − 缩放，Home 复位"
            aria-hidden={phase !== "ready"} aria-describedby={instructions}
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home + -"
            style={{ ...fill, touchAction: "pan-y pinch-zoom", cursor: phase === "ready" ? "grab" : undefined }}
            onKeyDown={onKey} onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} />
        </div>
        {still && <div ref={heldLayer} className="home-model-held" aria-hidden="true" />}
      </div>
      {phase !== "ready" && <span className="home-model-status" role="status">
        {phase === "loading" ? "正在载入三维模型…" : posterState === "failed"
          ? (still ? "无法载入此展品，已保留上一画面。可选择其他模型。" : "无法载入此展品，可选择其他模型。")
          : posterState === "decoded" ? "当前显示静态预览" : "正在载入静态预览…"}
      </span>}
      {phase === "ready" && <div className="home-model-tools" role="group" aria-label="模型控制">
        <span id={instructions}>拖动<span className="home-model-key-hint">或用方向键</span>旋转</span>
        <div className="home-model-zoom">
          <button type="button" aria-label="缩小模型" title="缩小模型 (−)" onClick={() => orbit.current?.zoom(1 / 1.15)}>−</button>
          <button type="button" aria-label="放大模型" title="放大模型 (+)" onClick={() => orbit.current?.zoom(1.15)}>+</button>
        </div>
        <button className="home-model-orbit" data-orbiting={orbiting} type="button"
          title="绕模型缓慢旋转观察" onClick={() => orbit.current?.toggleOrbit()}>
          <svg className="orbit-globe" viewBox="0 0 40 32" fill="currentColor"
            aria-hidden="true" focusable="false">
            <g transform="rotate(-16 20 16)">
              <ellipse cx="20" cy="16" rx="14" ry="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <circle cx="20" cy="16" r="2" />
              <circle ref={orbitPosition} className="orbit-position" cx="20" cy="23" r="2.9" />
            </g>
          </svg>
          <span>{orbiting ? "暂停环绕" : "开启环绕"}</span>
        </button>
        {playback !== "none" && <button type="button"
          onClick={() => orbit.current?.togglePlayback()}>{playback === "playing" ? "暂停动画" : "播放动画"}</button>}
        <button className="home-model-reset" type="button" aria-label="复位" aria-describedby={bearingDescription}
          title="恢复初始视角与缩放 (Home)" onClick={() => orbit.current?.reset()}>
          <svg className="home-model-compass" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
            <circle cx="14" cy="14" r="11.3" fill="none" stroke="currentColor" opacity=".55" />
            <path d="M14 1.5v4m12 8.5h-3M14 26v-3M2 14h3" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <g ref={compassNeedle} transform="rotate(0 14 14)" fill="currentColor">
              <path d="m14 5.8 3.1 9-3.1-1.4-3.1 1.4z" />
              <path d="m14 22.2 2.3-6.7-2.3-1-2.3 1z" opacity=".45" />
            </g>
          </svg>
          <span className="home-model-reset-label">
            <span>复位</span>
            <span id={bearingDescription} className="home-model-bearing">
              <span className="visually-hidden">方位相对本展品初始视角，</span><span ref={compassReading}>000°</span>
            </span>
          </span>
        </button>
      </div>}
    </div>
  );
}
