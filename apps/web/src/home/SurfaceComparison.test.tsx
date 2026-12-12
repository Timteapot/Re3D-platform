import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SurfaceComparison from "./SurfaceComparison";

afterEach(() => vi.unstubAllGlobals());

it("keeps the split and its percentage labels aligned through both slider endpoints", () => {
  const { container } = render(<SurfaceComparison />);
  const slider = screen.getByRole("slider", { name: "灰模显示比例" });
  const figure = container.querySelector("figure")!;
  for (const value of [50, 0, 75, 100]) {
    fireEvent.change(slider, { target: { value: String(value) } });
    expect(figure.querySelector("figcaption")).toHaveTextContent(`灰模 ${value}%贴图 ${100 - value}%`);
    expect(figure.style.getPropertyValue("--split")).toBe(`${value}%`);
    expect(slider).toHaveAttribute("aria-valuetext", `灰模 ${value}%，贴图 ${100 - value}%`);
  }
});

it("keeps both panes aligned at the chosen detail when switching surfaces and returning to the full image", () => {
  const onViewModel = vi.fn();
  render(<SurfaceComparison onViewModel={onViewModel} />);
  const figure = screen.getByRole("figure");
  const slider = screen.getByRole("slider");
  const select = (name: RegExp) => {
    const button = screen.getByRole("button", { name });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
  };
  fireEvent.change(slider, { target: { value: "36" } });
  select(/屋檐/);
  expect(figure.style.getPropertyValue("--zoom")).toBe("2");
  const roof = figure.style.getPropertyValue("--detail-origin");
  expect(figure.style.getPropertyValue("--split")).toBe("36%");
  select(/^灰模$/);
  expect(slider).toHaveValue("100");
  select(/^贴图$/);
  expect(slider).toHaveValue("0");
  expect(figure.style.getPropertyValue("--detail-origin")).toBe(roof);
  select(/台阶/);
  expect(figure.style.getPropertyValue("--detail-origin")).not.toBe(roof);
  select(/^对比$/);
  expect(slider).toHaveValue("50");
  select(/^全图$/);
  expect(figure.style.getPropertyValue("--zoom")).toBe("1");
  expect(figure.style.getPropertyValue("--split")).toBe("50%");
  fireEvent.click(screen.getByRole("button", { name: "查看完整模型" }));
  expect(onViewModel).toHaveBeenCalledOnce();
});

it("waits for both images and gives the divider to the visitor during the preview", () => {
  const observe = vi.fn(), disconnect = vi.fn();
  let show!: (ratio: number) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(notify: (entries: { intersectionRatio: number }[]) => void) {
      show = ratio => notify([{ intersectionRatio: ratio }]);
    }
    observe = observe;
    disconnect = disconnect;
  });
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: true }));
  let next!: FrameRequestCallback;
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { next = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", cancel);
  render(<SurfaceComparison />);
  const slider = screen.getByRole("slider");
  for (const image of screen.getAllByRole("img")) {
    expect(observe).not.toHaveBeenCalled();
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 1200 } });
    fireEvent.load(image);
  }
  expect(observe).toHaveBeenCalledWith(screen.getByRole("figure"));
  show(.4);
  expect(next).toBeUndefined();
  show(1);
  act(() => next(0));
  act(() => next(400));
  expect(Number(slider.getAttribute("value"))).toBeGreaterThan(50);
  fireEvent.pointerDown(slider);
  expect(cancel).toHaveBeenCalledWith(1);
  expect(disconnect).toHaveBeenCalledOnce();
  fireEvent.change(slider, { target: { value: "24" } });
  expect(slider).toHaveAttribute("aria-valuetext", "灰模 24%，贴图 76%");
});
