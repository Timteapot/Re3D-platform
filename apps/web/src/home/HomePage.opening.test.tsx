import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { HomePage } from "../pages/HomePage";

// An unresolved preview must never hold back the page text or its links.
vi.mock("./HomeModel", async (original) => ({
  ...await original<typeof import("./HomeModel")>(), default: () => null,
}));
afterEach(() => vi.unstubAllGlobals());

function OtherPage() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}

function renderPages(initialPath = "/") {
  let allowMotion = true;
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: allowMotion && query.startsWith("(prefers-reduced-motion: no-preference)"),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  render(<StrictMode><MemoryRouter initialEntries={[initialPath]}>
    <Link to="/">Home</Link><Link to="/other">Other</Link>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/other" element={<OtherPage />} />
    </Routes>
  </MemoryRouter></StrictMode>);
  return {
    hero: () => screen.getByRole("region", { name: "Photos to 3D." }),
    reduceMotion: () => { allowMotion = false; },
  };
}

function completeAnimation(element: Element, name: string) {
  // jsdom lacks AnimationEvent; the browser supplies animationName on this event.
  const event = createEvent.animationEnd(element);
  Object.defineProperty(event, "animationName", { value: name });
  fireEvent(element, event);
}

it("starts before the preview, skips on interaction, and distinguishes links from history", () => {
  const { hero, reduceMotion } = renderPages();
  expect(hero()).toHaveAttribute("data-opening", "playing");
  fireEvent.keyDown(window, { key: "Tab" });
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "ready");
  fireEvent.click(screen.getByText("Other"));
  fireEvent.click(screen.getByText("Back"));
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "ready");
  fireEvent.click(screen.getByText("Other"));
  fireEvent.click(screen.getByText("Home"));
  expect(hero()).toHaveAttribute("data-opening", "playing");
  fireEvent.click(screen.getByRole("button", { name: /切换模型/ }));
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(screen.getByRole("radio", { name: /Palace187/ })).toBeChecked();

  fireEvent.click(screen.getByText("Other"));
  reduceMotion();
  fireEvent.click(screen.getByText("Home"));
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "ready");
});

it("keeps the same accessible page title when the visitor skips the opening", () => {
  const { hero } = renderPages("/other");
  fireEvent.click(screen.getByText("Home"));
  expect(hero()).toHaveAttribute("data-opening", "playing");
  const heading = screen.getByRole("heading", { level: 1, name: "Photos to 3D." });
  expect(screen.getAllByRole("heading", { level: 1 })).toEqual([heading]);
  expect(document.querySelector(".home-opening-screen")).toHaveAttribute("aria-hidden", "true");
  const enterWorkspace = screen.getByRole("link", { name: "进入重建工作台" });
  fireEvent.pointerDown(enterWorkspace, { pointerType: "touch" });
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(document.querySelector(".home-opening-screen")).toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toBe(heading);
  expect(enterWorkspace).toHaveAttribute("href", "/workspace");
});

it("opens the matching Palace187 exhibit from the surface comparison", () => {
  renderPages();
  expect(screen.getByRole("link", { name: "Palace187 数据来源" })).toHaveAttribute("href", "/visuals/palace187-home-credits.txt");
  fireEvent.click(screen.getByRole("button", { name: "查看完整模型" }));
  const model = screen.getByRole("radio", { name: /Palace187/ });
  expect(model).toBeChecked();
  expect(model).toHaveFocus();
});

it("starts the page entrance only after the second word lands and ends on the picker", () => {
  const { hero } = renderPages("/other");
  fireEvent.click(screen.getByText("Home"));
  const heading = screen.getByRole("heading", { name: "Photos to 3D.", level: 1 });
  const words = [...heading.querySelectorAll(".opening-word")];
  expect(words.map((word) => word.textContent)).toEqual(["Photos", "to 3D."]);

  completeAnimation(words[0], "home-title-lands");
  expect(hero()).toHaveAttribute("data-opening", "playing");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "opening");
  completeAnimation(words[1], "unrelated-animation");
  expect(hero()).toHaveAttribute("data-opening", "playing");
  completeAnimation(words[1], "home-title-lands");
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "arriving");
  expect(document.querySelector(".home-opening-screen")).toBeNull();
  expect(screen.getByRole("heading", { level: 1 })).toBe(heading);
  completeAnimation(screen.getByRole("radiogroup", { name: "选择展品" }), "home-content-arrives");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "arriving");
  const switchNote = screen.getByRole("button", { name: /切换模型/ });
  completeAnimation(document.querySelector(".source-note")!, "home-note-arrives");
  completeAnimation(switchNote.firstElementChild!, "home-note-arrives");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "arriving");
  completeAnimation(switchNote, "home-note-arrives");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "ready");
});

it("releases the content immediately when the visitor interrupts its staggered entrance", () => {
  renderPages("/other");
  fireEvent.click(screen.getByText("Home"));
  completeAnimation(document.querySelector(".title-result > .opening-word")!, "home-title-lands");
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "arriving");
  fireEvent.keyDown(window, { key: "Tab" });
  expect(screen.getByRole("main")).toHaveAttribute("data-entry", "ready");
  expect(screen.getByRole("link", { name: "进入重建工作台" })).toHaveAttribute("href", "/workspace");
});

it("releases the opening when the viewport changes or a pointer interacts outside the exhibit", () => {
  const { hero } = renderPages("/other");
  fireEvent.click(screen.getByText("Home"));
  expect(hero()).toHaveAttribute("data-opening", "playing");
  vi.stubGlobal("innerWidth", window.innerWidth + 80);
  fireEvent.resize(window);
  expect(hero()).not.toHaveAttribute("data-opening");
  fireEvent.click(screen.getByText("Other"));
  fireEvent.click(screen.getByText("Home"));
  expect(hero()).toHaveAttribute("data-opening", "playing");
  fireEvent.pointerDown(screen.getByText("Other"), { pointerType: "touch" });
  expect(hero()).not.toHaveAttribute("data-opening");
  expect(document.querySelector(".home-opening-screen")).toBeNull();
});

it("keeps the entrance for the initial scrollbar and releases it for pinch zoom", () => {
  const viewport = Object.assign(new EventTarget(), { width: 1024, height: 768, scale: 1 });
  vi.stubGlobal("visualViewport", viewport);
  const { hero } = renderPages("/other");
  fireEvent.click(screen.getByText("Home"));
  viewport.width -= 15;
  act(() => { viewport.dispatchEvent(new Event("resize")); });
  expect(hero()).toHaveAttribute("data-opening", "playing");
  viewport.scale = 1.25;
  act(() => { viewport.dispatchEvent(new Event("resize")); });
  expect(hero()).not.toHaveAttribute("data-opening");
});

it("keeps the curtain lettering aligned when the heading moves during the opening", () => {
  let headingTop = 145;
  let remeasure = () => {};
  const observe = vi.fn();
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { remeasure = callback; }
    observe = observe;
    disconnect() {}
  });
  const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("home-opening-screen")) return new DOMRect(0, 0, 1060, 760);
    if (this.parentElement?.id === "exhibit-title") {
      return new DOMRect(48, headingTop + (this.classList.contains("title-result") ? 56 : 0), 155, 50);
    }
    return new DOMRect();
  });
  try {
    renderPages("/other");
    fireEvent.click(screen.getByText("Home"));
    const curtain = document.querySelector<HTMLElement>(".home-opening-screen")!;
    const slots = Array.from(curtain.querySelectorAll<HTMLElement>(".opening-ink-slot"));
    expect(observe).toHaveBeenCalledWith(document.querySelector("#exhibit-title > span"));
    expect(slots.map(slot => slot.style.top)).toEqual(["145px", "201px"]);
    headingTop += 40;
    remeasure();
    expect(slots.map(slot => slot.style.top)).toEqual(["185px", "241px"]);
  } finally {
    measure.mockRestore();
  }
});

it.each([
  { layout: "desktop", width: 1000, height: 600, boxes: [new DOMRect(40, 200, 155, 50), new DOMRect(40, 253, 114, 48)] },
  { layout: "narrow", width: 320, height: 568, boxes: [new DOMRect(16, 105, 141, 44), new DOMRect(166, 105, 101, 44)] },
  { layout: "short", width: 1280, height: 280, boxes: [new DOMRect(65, 118, 294, 86), new DOMRect(65, 213, 227, 84)] },
])("brings the words in from opposite edges to a centered pose on the $layout viewport", ({ layout, width, height, boxes }) => {
  // jsdom has no layout. Model the slots at their final, responsive home positions.
  const screenBox = new DOMRect(0, 0, width, height);
  const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("home-opening-screen")) return screenBox;
    if (this.parentElement?.id === "exhibit-title") return boxes[this.classList.contains("title-result") ? 1 : 0];
    return new DOMRect();
  });
  const style = document.createElement("style");
  style.textContent = "#exhibit-title > span { font-size: 56px; }";
  document.head.append(style);
  try {
    renderPages("/other");
    fireEvent.click(screen.getByText("Home"));
    const heading = screen.getByRole("heading", { name: "Photos to 3D." });
    const fragments = [...heading.querySelectorAll<HTMLElement>(":scope > span")].map((slot, i) => {
      const scale = Number(slot.style.getPropertyValue("--opening-scale"));
      const entryX = parseFloat(slot.style.getPropertyValue("--entry-x"));
      const x = parseFloat(slot.style.getPropertyValue("--opening-x"));
      const y = parseFloat(slot.style.getPropertyValue("--opening-y"));
      const box = boxes[i];
      const pose = new DOMRect(box.x + x, box.y + y, box.width * scale, box.height * scale);
      const entryLeft = box.left + entryX;
      if (i === 0) expect(entryLeft + pose.width).toBeLessThanOrEqual(screenBox.left);
      else expect(entryLeft).toBeGreaterThanOrEqual(screenBox.right);
      return pose;
    });
    const [first, last] = fragments;
    const left = Math.min(first.left, last.left), right = Math.max(first.right, last.right);
    const top = Math.min(first.top, last.top), bottom = Math.max(first.bottom, last.bottom);
    expect(left).toBeGreaterThan(screenBox.left);
    expect(top).toBeGreaterThan(screenBox.top);
    expect(right).toBeLessThan(screenBox.right);
    expect(bottom).toBeLessThan(screenBox.bottom);
    expect((left + right) / 2).toBeCloseTo(screenBox.width / 2);
    expect((top + bottom) / 2).toBeCloseTo(screenBox.height / 2);
    expect(first.left).toBeLessThan(last.left);
    expect(first.top + first.height / 2).toBeLessThan(last.top + last.height / 2);
    expect(first.right < last.left || first.bottom <= last.top).toBe(true);
    if (layout === "desktop") {
      expect(first.width).toBeGreaterThan(1.5 * boxes[0].width);
      const slots = heading.querySelectorAll<HTMLElement>(":scope > span");
      slots.forEach((slot, i) => {
        const midLeft = boxes[i].left + parseFloat(slot.style.getPropertyValue("--mid-x"));
        expect(midLeft).toBeCloseTo(boxes[i].left);
      });
    }
  } finally {
    measure.mockRestore();
    style.remove();
  }
});
