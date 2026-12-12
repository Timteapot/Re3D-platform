import { render, screen } from "@testing-library/react";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import HomeModel, { frameCamera } from "./HomeModel";

describe("home exhibit", () => {
  it("uses the matching local poster when WebGL is unavailable", () => {
    const { rerender } = render(<HomeModel />);
    expect(screen.getByRole("img", { name: "Littlest Tokyo 立体街景模型" }))
      .toHaveAttribute("src", "/visuals/littlest-tokyo.webp");
    expect(screen.queryByRole("button", { name: "暂停动画" })).not.toBeInTheDocument();
    rerender(<HomeModel model={{ url: "/scan.glb", poster: "/scan.webp", label: "扫描样本" }} />);
    expect(screen.getByRole("img", { name: "扫描样本" })).toHaveAttribute("src", "/scan.webp");
    expect(screen.getByRole("status")).toHaveTextContent("静态预览");
  });

  it("fits all eight corners at home, side and rear views on wide and narrow stages", () => {
    const center = new THREE.Vector3(13, 42, -5);
    const half = new THREE.Vector3(18, 11, 8);
    for (const aspect of [0.65, 2]) {
      const camera = new THREE.PerspectiveCamera(36, aspect);
      for (const yaw of [0.56, Math.PI / 2, Math.PI]) {
        frameCamera(THREE, camera, center, half, yaw, 0.25, 1);
        camera.updateMatrixWorld();
        for (const x of [-half.x, half.x]) {
          for (const y of [-half.y, half.y]) {
            for (const z of [-half.z, half.z]) {
              const point = new THREE.Vector3(x, y, z).add(center).project(camera);
              expect(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z))).toBeLessThan(1);
            }
          }
        }
      }
    }
  });
});
