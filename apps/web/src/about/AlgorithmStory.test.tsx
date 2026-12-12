import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AlgorithmStory } from "./AlgorithmStory";
import { CapturePlan } from "./CapturePlan";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows different camera centres for movement and one for in-place rotation", () => {
  const { container } = render(<CapturePlan />);
  expect(container.querySelectorAll(".plan-camera")).toHaveLength(5);
  const turn = screen.getByRole("button", { name: "原地转动" });
  fireEvent.click(turn);
  expect(turn).toHaveAttribute("aria-pressed", "true");
  expect(container.querySelectorAll(".plan-camera")).toHaveLength(1);
  expect(screen.getByRole("img")).toHaveAccessibleName(/缺少估计深度所需的视差/);
  fireEvent.click(screen.getByRole("button", { name: "移动机位" }));
  expect(container.querySelectorAll(".plan-camera")).toHaveLength(5);
  expect(screen.getByRole("img")).toHaveAccessibleName(/保留共同细节/);
});

it("keeps an accessible focus target independent of the animated formula glyph", () => {
  render(<AlgorithmStory />);
  for (const name of ["空间点 X", "相机间距 B", "顶点 v₁"]) {
    const term = screen.getByRole("term", { name });
    expect(term).not.toHaveAttribute("title");
    expect(term).toHaveAttribute("tabindex", "0");
    expect(term.querySelector("span")).toHaveTextContent(term.textContent!);
  }
});

it("keeps projected points and disparity readouts in sync when the baseline changes", () => {
  render(<AlgorithmStory />);
  const slider = screen.getByRole("slider", { name: "相机间距 B" });
  const leftProjection = document.querySelector(".depth-far-points circle")!;
  expect(slider).toHaveAttribute("aria-valuetext", "224 厘米，近点视差 101.8 像素，远点视差 70.0 像素");
  expect(Number(leftProjection.getAttribute("cx"))).toBeCloseTo(103 + 115 * 40 / 128);
  fireEvent.change(slider, { target: { value: "160" } });
  expect(slider).toHaveAttribute("aria-valuetext", "160 厘米，近点视差 72.7 像素，远点视差 50.0 像素");
  expect(screen.getByText("50.0 px")).toBeVisible();
  expect(Number(leftProjection.getAttribute("cx"))).toBeCloseTo(135 + 83 * 40 / 128);
  expect(document.querySelector(".measure-baseline")).toHaveAttribute("d", "M135 193H295m0 -4v8M135 189v8");
});

function mockViewport() {
  const preference = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal("matchMedia", () => preference);
  vi.stubGlobal("scrollY", 0);
  vi.stubGlobal("innerHeight", 800);
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  const observers = new Set<TestObserver>();
  class TestObserver {
    targets = new Set<Element>();
    constructor(readonly notify: (entries: IntersectionObserverEntry[], source: TestObserver) => void) {
      observers.add(this);
    }
    observe(target: Element) { this.targets.add(target); }
    unobserve(target: Element) { this.targets.delete(target); }
    disconnect() { this.targets.clear(); }
  }
  vi.stubGlobal("IntersectionObserver", TestObserver);
  function intersect(elements: Element[], ratio: number, top = window.innerHeight - 180 * ratio) {
    const rootBounds = new DOMRect(0, 0, 1000, window.innerHeight);
    const bounds = new DOMRect(60, top, 320, 180);
    act(() => {
      for (const observer of observers) {
        const entries = elements.filter(el => observer.targets.has(el)).map(target => ({
          target, time: performance.now(), boundingClientRect: bounds, rootBounds,
          intersectionRect: ratio ? new DOMRect(60, Math.max(top, 0), 320, 180 * ratio) : new DOMRect(),
          intersectionRatio: ratio, isIntersecting: ratio > 0,
        }));
        if (entries.length) observer.notify(entries, observer);
      }
    });
  }
  function placeArticle(article: Element, documentTop: number) {
    vi.spyOn(article, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(60, documentTop - window.scrollY, 800, 500),
    );
  }
  function scrollTo(y: number) {
    vi.stubGlobal("scrollY", y);
    fireEvent.scroll(window);
    advance(32);
  }
  return { intersect, placeArticle, scrollTo, preference, observers };
}

const progress = (step: HTMLElement, property: string) =>
  Number(step.style.getPropertyValue(property) || 1);
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

it("finishes after entry without further scrolling and stays open when read past the top", () => {
  const { intersect, placeArticle, scrollTo } = mockViewport();
  render(<AlgorithmStory />);
  const [step, laterStep] = screen.getAllByRole("article");
  const plate = step.querySelector(".algorithm-plate-slot")!;
  const title = step.querySelector("h3")!;
  const drawing = () => progress(step, "--plate-progress");

  placeArticle(step, 1200);
  intersect([plate], 0);
  advance(200);
  expect(drawing()).toBe(0);
  scrollTo(950);
  intersect([plate, title], .65);
  advance(450);
  expect(drawing()).toBeGreaterThan(0);
  expect(drawing()).toBeLessThan(1);
  expect(step).not.toHaveAttribute("data-looping");
  // Scrolling down moves the complete article above the reader.
  const partial = drawing();
  intersect([plate], .8);
  advance(32);
  expect(drawing()).toBeGreaterThan(partial);
  scrollTo(1800);
  intersect([title, plate], 0, -200);
  advance(1800);
  expect(drawing()).toBe(1);
  expect(progress(step, "--title-at")).toBe(1);
  expect(progress(step, "--formula-at")).toBe(0);
  expect(progress(laterStep, "--plate-progress")).toBe(0);

  scrollTo(1000);
  intersect([plate], .8);
  advance(32);
  expect(drawing()).toBe(1);
  expect(step).toHaveAttribute("data-looping");
  intersect([step.querySelector(".algorithm-formula")!, step.querySelector(".algorithm-key")!], .7);
  advance(1800);
  expect(progress(step, "--formula-at")).toBe(1);
  expect(progress(step, "--key-at")).toBe(1);
});

it("re-arms each part independently after the whole article moves below the viewport", () => {
  const { intersect, placeArticle, scrollTo } = mockViewport();
  render(<AlgorithmStory />);
  const [previous, step] = screen.getAllByRole("article");
  const title = step.querySelector("h3")!;
  const text = step.querySelector(".algorithm-copy > p")!;
  const plate = step.querySelector(".algorithm-plate-slot")!;
  const formula = step.querySelector(".algorithm-formula")!;
  const key = step.querySelector(".algorithm-key")!;
  const parts = [title, text, plate, formula, key];
  const values = () => ["--title-at", "--text-at", "--plate-progress", "--formula-at", "--key-at"]
    .map(property => progress(step, property));

  placeArticle(previous, 600);
  placeArticle(step, 1200);
  scrollTo(950);
  intersect([previous.querySelector("h3")!, ...parts], .8);
  advance(1800);
  expect(values()).toEqual([1, 1, 1, 1, 1]);
  // The figure can disappear below the fold while the heading is still visible.
  scrollTo(450); // 50 pixels of the article remain visible.
  intersect([plate, formula, key], 0);
  expect(values()).toEqual([1, 1, 1, 1, 1]);
  scrollTo(400); // Its stable top is exactly at the viewport bottom.
  expect(values()).toEqual([0, 0, 0, 0, 0]);
  expect(progress(previous, "--title-at")).toBe(1);

  scrollTo(550);
  intersect([title], .8);
  advance(1800);
  expect(values()).toEqual([1, 0, 0, 0, 0]);
  intersect([text, plate, formula, key], .8);
  advance(1800);
  expect(values()).toEqual([1, 1, 1, 1, 1]);
});

it("cancels an unfinished drawing on a fast upward jump and starts it afresh on re-entry", () => {
  const { intersect, placeArticle, scrollTo } = mockViewport();
  render(<AlgorithmStory />);
  const step = screen.getAllByRole("article")[0];
  const plate = step.querySelector(".algorithm-plate-slot")!;
  const drawing = () => progress(step, "--plate-progress");
  placeArticle(step, 1200);
  scrollTo(950);
  intersect([plate], .8);
  advance(450);
  expect(drawing()).toBeGreaterThan(0);
  expect(drawing()).toBeLessThan(1);
  scrollTo(1800);
  intersect([plate], 0, -200);
  // Both endpoints are offscreen, so a jump to the top supplies no new IO entry.
  scrollTo(0);
  advance(2000);
  expect(drawing()).toBe(0);
  expect(step).not.toHaveAttribute("data-looping");
  scrollTo(950);
  intersect([plate], .8);
  advance(450);
  expect(drawing()).toBeGreaterThan(0);
  expect(drawing()).toBeLessThan(1);
  advance(1500);
  expect(drawing()).toBe(1);
});

it("keeps the reading state when a resize puts a completed article below the viewport", () => {
  const { intersect, placeArticle, scrollTo } = mockViewport();
  render(<AlgorithmStory />);
  const step = screen.getAllByRole("article")[0];
  const title = step.querySelector("h3")!;
  placeArticle(step, 1200);
  scrollTo(600);
  intersect([title], .8);
  advance(1800);
  expect(progress(step, "--title-at")).toBe(1);
  vi.stubGlobal("innerHeight", 500);
  fireEvent(window, new Event("resize"));
  intersect([title], 0);
  advance(200);
  expect(progress(step, "--title-at")).toBe(1);
});

it("keeps viewport reveals separate from pausing the visible loop", () => {
  const { intersect } = mockViewport();
  render(<AlgorithmStory />);
  const section = screen.getByRole("region", { name: "核心算法说明" });
  const [first, second] = screen.getAllByRole("article");
  const plates = [first, second].map(step => step.querySelector(".algorithm-plate-slot")!);
  const glyph = first.querySelector(".algorithm-glyph")!;
  intersect([glyph, ...plates], .8);
  fireEvent.click(screen.getByRole("button", { name: "暂停循环演示" }));
  advance(2000);
  expect(section).toHaveAttribute("data-paused");
  expect(progress(first, "--plate-progress")).toBe(1);
  expect(progress(second, "--plate-progress")).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "继续循环演示" }));
  expect(section).not.toHaveAttribute("data-paused");
  expect(first).toHaveAttribute("data-glyph-looping");
  expect(section.querySelectorAll("[data-looping]")).toHaveLength(1);
  intersect([glyph, ...plates], 0);
  advance(32);
  expect(first).not.toHaveAttribute("data-glyph-looping");
  expect(section.querySelectorAll("[data-looping]")).toHaveLength(0);
});

it("clears in-flight motion and releases observers on a reduced-motion change", () => {
  const { intersect, preference, observers } = mockViewport();
  const { unmount } = render(<AlgorithmStory />);
  const step = screen.getAllByRole("article")[0];
  intersect([step.querySelector(".algorithm-plate-slot")!], .8);
  advance(350);
  expect(progress(step, "--plate-progress")).toBeLessThan(1);
  preference.matches = false;
  act(() => preference.dispatchEvent(new Event("change")));
  advance(1800);
  expect(step.style.getPropertyValue("--plate-progress")).toBe("");
  expect(step).not.toHaveAttribute("data-looping");
  for (const observer of observers) expect(observer.targets.size).toBe(0);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["reduced motion", "missing observer"])("shows the complete static drawing with %s", (mode) => {
  const { preference } = mockViewport();
  if (mode === "reduced motion") preference.matches = false;
  else vi.stubGlobal("IntersectionObserver", undefined);
  render(<AlgorithmStory />);
  expect(screen.getAllByRole("img")).toHaveLength(3);
  for (const step of screen.getAllByRole("article")) {
    expect(step.style.getPropertyValue("--plate-progress")).toBe("");
    expect(step.style.getPropertyValue("--title-at")).toBe("");
  }
  expect(vi.getTimerCount()).toBe(0);
});
