import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoxGeometry, Group, Mesh, Vector3, type PerspectiveCamera } from "three";

import type { AuthorizedFetch, ResultBranchSummary } from "./api";
import GlbViewer from "./GlbViewer";

const viewerMocks = vi.hoisted(() => ({
  loadAsync: vi.fn(),
  rendererConstructed: vi.fn(),
  cameras: [] as { camera: PerspectiveCamera; target: Vector3 }[],
}));

vi.mock("three", async (importOriginal) => {
  const original = await importOriginal<typeof import("three")>();

  class FakeWebGLRenderer {
    readonly domElement = document.createElement("canvas");
    outputColorSpace = original.SRGBColorSpace;
    toneMapping = original.NoToneMapping;
    toneMappingExposure = 1;

    constructor() {
      viewerMocks.rendererConstructed();
    }

    setPixelRatio(): void {}
    setSize(): void {}
    setAnimationLoop(): void {}
    render(): void {}
    dispose(): void {}
    forceContextLoss(): void {}
  }

  return { ...original, WebGLRenderer: FakeWebGLRenderer };
});

vi.mock("three/examples/jsm/controls/OrbitControls.js", () => ({
  OrbitControls: class FakeOrbitControls {
    enableDamping = false;
    dampingFactor = 0;
    screenSpacePanning = false;
    minDistance = 0;
    maxDistance = 0;
    readonly target = new Vector3();

    constructor(camera: PerspectiveCamera) {
      viewerMocks.cameras.push({ camera, target: this.target });
    }

    update(): void {}
    dispose(): void {}
  },
}));

vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class FakeGltfLoader {
    loadAsync = viewerMocks.loadAsync;
  },
}));

function branches(downloadUrl: string | null): ResultBranchSummary[] {
  return [{
    name: "A-v4",
    status: "succeeded",
    duration_seconds: 1,
    artifacts: [{
      kind: "glb",
      size_bytes: 1024,
      content_type: "model/gltf-binary",
      download_url: downloadUrl,
    }],
    metrics: { vertices: 3, faces: 1 },
  }];
}

describe("GlbViewer lifecycle", () => {
  beforeEach(() => {
    viewerMocks.cameras.length = 0;
    viewerMocks.loadAsync.mockReset();
    viewerMocks.loadAsync.mockResolvedValue({ scene: new Group() });
    viewerMocks.rendererConstructed.mockReset();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:re3d-test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("carries camera direction, relative pan, zoom and XYZ only on linked branch changes", async () => {
    const first = branches("/api/v1/jobs/job-id/artifacts/A-v4/glb")[0];
    const second = { ...branches("/api/v1/jobs/job-id/artifacts/C/glb")[0], name: "C" };
    const fetchAuthorized = vi.fn(async () => new Response(new Blob(["glTF"])));
    for (const scale of [1, 3, 1]) {
      const scene = new Group();
      scene.add(new Mesh(new BoxGeometry(scale, scale, scale)));
      viewerMocks.loadAsync.mockResolvedValueOnce({ scene });
    }
    render(<GlbViewer branches={[first, second]} executionMode="real" fetchAuthorized={fetchAuthorized} />);
    const button = (name: string) => screen.getByRole("button", { name });
    await screen.findByRole("button", { name: "重置视角" });
    const { camera, target } = viewerMocks.cameras[0];
    const fit = camera.position.length();
    fireEvent.click(button("放大模型"));
    expect(camera.position.length()).toBeLessThan(fit);
    fireEvent.click(button("重置视角"));
    expect(camera.position.length()).toBeCloseTo(fit);
    expect(button("XYZ")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button("XYZ"));
    expect(button("XYZ")).toHaveAttribute("aria-expanded", "true");
    const axis = () => screen.getByRole("slider", { name: "模型 Y 轴旋转角度" });
    fireEvent.change(axis(), { target: { value: "90" } });
    target.set(1, 0, 0);
    camera.position.set(1, 1, 2);
    const link = screen.getByRole("checkbox", { name: "切换时沿用视角" });
    fireEvent.click(link);
    expect(fetchAuthorized).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("tab", { name: "C" }));
    await screen.findByRole("button", { name: "重置视角" });
    expect(axis()).toHaveValue("90");
    expect(target.x).toBeCloseTo(3);
    expect(camera.position.distanceTo(new Vector3(3, 3, 6))).toBeCloseTo(0);
    fireEvent.click(link);
    fireEvent.click(screen.getByRole("tab", { name: "A-v4" }));
    await screen.findByRole("button", { name: "重置视角" });
    expect(axis()).toHaveValue("0");
    expect(target.length()).toBeCloseTo(0);
    expect(fetchAuthorized).toHaveBeenCalledTimes(3);
    expect(viewerMocks.rendererConstructed).toHaveBeenCalledTimes(1);
  });

  it("preserves relative zoom when the viewport narrows and refits reset to its new width", async () => {
    const scene = new Group();
    scene.add(new Mesh(new BoxGeometry(2, 2, 2)));
    viewerMocks.loadAsync.mockResolvedValueOnce({ scene });
    const fetchAuthorized = vi.fn(async () => new Response(new Blob(["glTF"])));
    vi.stubGlobal("ResizeObserver", undefined);
    try {
      render(<GlbViewer branches={branches("/api/v1/demo.glb")} executionMode="real" fetchAuthorized={fetchAuthorized} />);
      const reset = await screen.findByRole("button", { name: "重置视角" });
      const stage = screen.getByRole("tabpanel");
      const { camera } = viewerMocks.cameras[0];
      const fit = camera.position.length();
      fireEvent.click(screen.getByRole("button", { name: "放大模型" }));
      const zoom = camera.position.length() / fit;
      Object.defineProperties(stage, { clientWidth: { value: 300 }, clientHeight: { value: 600 } });
      fireEvent(window, new Event("resize"));
      const distance = camera.position.length();
      fireEvent.click(reset);
      expect(camera.aspect).toBe(.5);
      expect(camera.position.length()).toBeGreaterThan(fit);
      expect(distance / camera.position.length()).toBeCloseTo(zoom);
      expect(fetchAuthorized).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("initializes once when a preview becomes available after the first render", async () => {
    const fetchAuthorized = vi.fn(
      async () => new Response(new Blob(["glTF"])),
    ) as unknown as AuthorizedFetch;
    const { container, rerender } = render(
      <GlbViewer
        branches={branches(null)}
        executionMode="real"
        fetchAuthorized={fetchAuthorized}
      />,
    );

    expect(screen.getByText("没有可预览的 GLB 模型。"))
      .toBeInTheDocument();
    expect(container.querySelector("canvas")).not.toBeInTheDocument();
    expect(viewerMocks.rendererConstructed).not.toHaveBeenCalled();

    rerender(
      <GlbViewer
        branches={branches("/api/v1/jobs/job-id/artifacts/A-v4/glb")}
        executionMode="real"
        fetchAuthorized={fetchAuthorized}
      />,
    );

    await waitFor(() => {
      expect(container.querySelector("canvas.glb-viewer-canvas")).toBeInTheDocument();
      expect(fetchAuthorized).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole("img", { name: "三维重建结果交互视图" }))
      .toBeInTheDocument();
    await waitFor(() => {
      expect(viewerMocks.loadAsync).toHaveBeenCalledWith("blob:re3d-test");
    });
    expect(await screen.findByText("该 GLB 已加载，但没有有效包围盒。"))
      .toBeInTheDocument();
    expect(fetchAuthorized).toHaveBeenCalledWith(
      "/api/v1/jobs/job-id/artifacts/A-v4/glb",
      expect.objectContaining({
        headers: { Accept: "model/gltf-binary" },
        signal: expect.any(AbortSignal),
      }),
    );
    expect(viewerMocks.rendererConstructed).toHaveBeenCalledTimes(1);

    rerender(
      <GlbViewer
        branches={branches("/api/v1/jobs/job-id/artifacts/A-v4/glb")}
        executionMode="real"
        fetchAuthorized={fetchAuthorized}
      />,
    );

    expect(viewerMocks.rendererConstructed).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("canvas.glb-viewer-canvas")).toHaveLength(1);
  });
});
