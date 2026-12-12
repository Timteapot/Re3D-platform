import { StrictMode, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readingMotion, usePageMotion } from "./usePageMotion";

const cancel = vi.fn();
const anchorScroll = vi.fn();
const titleAnimation = vi.fn(() => ({ cancel }));
const capture = vi.fn();
const preference = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };

function Job() {
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(30);
  return <main>{ready ? <header className="job-detail-header">
    <h1 data-route-reveal="title" ref={(el) => { if (el) Object.assign(el, { animate: titleAnimation }); }}>{progress}%</h1>
    <button onClick={() => setProgress(60)}>Update</button>
  </header> : <button onClick={() => setReady(true)}>Load detail</button>}</main>;
}

function Pages() {
  usePageMotion();
  const navigate = useNavigate();
  const attachAnimation = (node: HTMLElement | null) => {
    if (node) Object.assign(node, { animate: titleAnimation });
  };
  return <>
    <Link to="/b">B</Link><Link to="/c">C</Link><Link to="/a?mode=x#draft">Draft</Link>
    <button onClick={() => navigate(-1)}>Back</button>
    <Link to="/workspace/jobs/demo">Job</Link>
    <div id="main-content">
    <Routes>
      <Route path="/" element={<section id="routes" ref={(node) => {
        if (node) node.scrollIntoView = anchorScroll;
      }}>Routes</section>} />
      <Route path="/about" element={<section id="core-algorithms" ref={(node) => {
        if (node) node.scrollIntoView = anchorScroll;
      }}>Algorithms</section>} />
      <Route path="/a" element={<main><h1>A page</h1><input aria-label="Draft text" /></main>} />
      <Route path="/b" element={<main className="content-page"><header className="page-intro" ref={attachAnimation}>
        <h1 data-route-reveal="title" ref={attachAnimation}>B page</h1><p data-route-reveal="lead" ref={attachAnimation}>B intro</p>
      </header><h2 data-route-reveal="detail" ref={attachAnimation}>B section</h2><p ref={attachAnimation}>B body</p></main>} />
      <Route path="/c" element={<main className="auth-layout"><section className="auth-context" ref={attachAnimation}>
        <h1 data-route-reveal="title" ref={attachAnimation}>C page</h1></section><form ref={attachAnimation}><input aria-label="C field" /></form></main>} />
      <Route path="/workspace/jobs/demo" element={<Job />} />
    </Routes>
    </div>
  </>;
}

beforeEach(() => {
  vi.clearAllMocks();
  preference.matches = false;
  vi.stubGlobal("matchMedia", () => preference);
  Object.defineProperty(document, "startViewTransition", { configurable: true, value: capture });
});
afterEach(() => {
  Reflect.deleteProperty(document, "startViewTransition");
  vi.unstubAllGlobals();
});
function open() {
  render(<MemoryRouter initialEntries={["/a"]}><Pages /></MemoryRouter>);
}

function openSection(type: PerformanceNavigationTiming["type"], path: string) {
  vi.stubGlobal("performance", Object.assign(Object.create(performance), {
    getEntriesByType: () => [{ type }],
  }));
  render(<StrictMode><MemoryRouter initialEntries={[path]}><Pages /></MemoryRouter></StrictMode>);
}

it.each([
  ["/about#core-algorithms", "Algorithms"], ["/#routes", "Routes"],
])("lands on %s once and preserves its position on a later Back", (path, label) => {
  openSection("navigate", path);
  expect(anchorScroll).toHaveBeenCalledExactlyOnceWith({ behavior: "instant" });
  fireEvent.click(screen.getByText("B"));
  fireEvent.click(screen.getByText("Back"));
  expect(screen.getByText(label)).toBeVisible();
  expect(anchorScroll).toHaveBeenCalledTimes(1);
});

it.each([
  ["back_forward", "#core-algorithms", 0], ["reload", "#core-algorithms", 0],
  ["navigate", "#core-algorithms", 150], ["navigate", "#unknown", 0],
] as const)("preserves restored or unmatched About locations (%s %s at %i)", (type, hash, y) => {
  vi.stubGlobal("scrollY", y);
  openSection(type, "/about" + hash);
  expect(anchorScroll).not.toHaveBeenCalled();
});

it("reveals title, introduction and section in separate beats and keeps the form usable", () => {
  open();
  fireEvent.click(screen.getByText("B"));
  expect(screen.getByText("B body")).toBeVisible();
  expect(screen.queryByText("A page")).toBeNull();
  expect(titleAnimation.mock.contexts).toEqual(["B page", "B intro", "B section"].map((label) => screen.getByText(label)));
  for (const [index, delay, duration] of [[1, 0, 230], [2, 250, 180], [3, 450, 160]]) {
    expect(titleAnimation).toHaveBeenNthCalledWith(index,
      [expect.objectContaining({ clipPath: "inset(0 0 100% 0)" }), expect.objectContaining({ transform: "none" })],
      expect.objectContaining({ delay, duration, fill: "backwards" }));
  }
  fireEvent.click(screen.getByText("C"));
  expect(cancel).toHaveBeenCalled();
  expect(titleAnimation.mock.contexts[3]).toBe(screen.getByText("C page"));
  fireEvent.change(screen.getByLabelText("C field"), { target: { value: "ready" } });
  expect(screen.getByLabelText("C field")).toHaveValue("ready");
  fireEvent.click(screen.getByText("Back"));
  expect(screen.getByText("B page")).toBeVisible();
  expect(titleAnimation).toHaveBeenCalledTimes(4);
  expect(capture).not.toHaveBeenCalled();
});

it("preserves the form draft and element across same-path navigation", () => {
  open();
  const draft = screen.getByLabelText("Draft text");
  fireEvent.change(draft, { target: { value: "in progress" } });
  fireEvent.click(screen.getByText("Draft"));
  expect(screen.getByLabelText("Draft text")).toBe(draft);
  expect(draft).toHaveValue("in progress");
  expect(titleAnimation).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
});

it("reveals the fetched job heading once and leaves subsequent progress updates at rest", async () => {
  open();
  fireEvent.click(screen.getByText("Job"));
  expect(titleAnimation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Load detail"));
  expect(screen.getByText("30%")).toBeVisible();
  await waitFor(() => expect(titleAnimation).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByText("Update"));
  expect(screen.getByText("60%")).toBeVisible();
  expect(titleAnimation).toHaveBeenCalledTimes(1);
});

it.each(["static", "missing"])("commits the route with no animation when motion preference is %s", (mode) => {
  if (mode === "missing") vi.stubGlobal("matchMedia", undefined);
  else preference.matches = true;
  open();
  fireEvent.click(screen.getByText("B"));
  expect(screen.getByRole("heading", { name: "B page" })).toBeVisible();
  expect(titleAnimation).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
});

it("eases in scrolled text once while cards, initial text, live values and inputs stay still", () => {
  const observe = vi.fn(), unobserve = vi.fn(), disconnect = vi.fn();
  let intersect!: (nodes: Element[], visible: boolean) => void;
  vi.stubGlobal("IntersectionObserver", class {
    constructor(notify: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
      intersect = (nodes, visible) => notify(nodes.map((target) => ({ target, isIntersecting: visible })));
    }
    observe = observe;
    unobserve = unobserve;
    disconnect = disconnect;
  });
  const main = document.createElement("main");
  main.innerHTML = `<section class="detail-heading"><div><h2>产物</h2><p>查看文件</p></div></section>
    <div class="branch-grid"><article><h3>路线</h3></article></div>
    <div aria-live="polite">75 %</div><input aria-label="筛选" />`;
  const cancel = vi.fn();
  const animate = vi.fn((_frames: Keyframe[], _timing: KeyframeAnimationOptions) => ({
    finished: new Promise(() => {}), cancel,
  }));
  for (const node of [main, ...main.querySelectorAll("*")]) Object.assign(node, { animate });
  const cleanup = readingMotion(main);
  const material = Array.from(main.querySelectorAll("h2, p"));
  const visibleTitle = main.querySelector("h3")!;
  expect(observe.mock.calls.map(([node]) => node)).toEqual([...material, visibleTitle]);
  intersect([visibleTitle], true);
  intersect(material, false);
  expect(animate).not.toHaveBeenCalled();
  intersect(material, true);
  intersect(material, true);
  expect(animate.mock.calls.map(([, timing]) => timing.delay)).toEqual([0, 65]);
  expect(animate.mock.calls.map(([, timing]) => timing.duration)).toEqual([260, 260]);
  expect(animate.mock.calls[0][0]).toEqual([
    { opacity: .78, transform: "translateY(4px)" }, { opacity: 1, transform: "none" },
  ]);
  cleanup?.();
  expect(cancel).toHaveBeenCalledTimes(2);
  preference.matches = true;
  observe.mockClear();
  expect(readingMotion(main)).toBeUndefined();
  expect(observe).not.toHaveBeenCalled();
});
