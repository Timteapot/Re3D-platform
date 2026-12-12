import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTitleLight } from "./useTitleLight";

function Trial({ exhibit = "avocado", pointer = true }) {
  const { lightRef, available } = useTitleLight(exhibit, pointer);
  return <><em ref={lightRef}>3D.</em><button>Model</button>{available && <span>Available</span>}</>;
}

const media = Object.assign(new EventTarget(), { matches: true });
let sequence = 0;
const frames = new Map<number, FrameRequestCallback>();
beforeEach(() => {
  media.matches = true;
  vi.stubGlobal("matchMedia", () => media);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(++sequence, cb);
    return sequence;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => {
  frames.clear();
  vi.unstubAllGlobals();
});

function open() {
  const view = render(<Trial />);
  const title = screen.getByText("3D.");
  vi.spyOn(title, "getBoundingClientRect").mockReturnValue(new DOMRect(40, 20, 80, 40));
  return { ...view, title };
}
function flush() {
  for (const [id, callback] of frames) {
    frames.delete(id);
    callback(100);
  }
}
function move(target: HTMLElement, x = 120, y = 40, pointerType = "mouse", buttons = 0) {
  fireEvent.pointerMove(target, { clientX: x, clientY: y, pointerType, buttons });
}

it("paints the last mouse position once per frame and leaves model interaction alone", () => {
  const { title } = open();
  move(screen.getByRole("button"));
  move(title, 100, 30, "touch");
  move(title, 100, 30, "pen");
  move(title, 100, 30, "mouse", 1);
  expect(frames.size).toBe(0);
  move(title, 40, 20);
  move(title, 100, 30);
  expect(frames.size).toBe(1);
  expect(title.style.getPropertyValue("--light-x")).toBe("");
  flush();
  expect(title.style.getPropertyValue("--light-x")).toBe("0.500");
  expect(title.style.getPropertyValue("--light-y")).toBe("-0.500");
  expect(frames.size).toBe(0);
  fireEvent.pointerLeave(title);
  expect(title.style.getPropertyValue("--light-x")).toBe("");
});

it("cancels queued light on a static choice, a new presented exhibit, or unmount", () => {
  const { title, rerender, unmount } = open();
  move(title);
  flush();
  move(title);
  rerender(<Trial pointer={false} />);
  expect(title.style.getPropertyValue("--light-x")).toBe("");
  expect(frames.size).toBe(0);
  move(title);
  expect(frames.size).toBe(0);
  rerender(<Trial />);
  move(title);
  flush();
  rerender(<Trial exhibit="antique-camera" />);
  expect(title.style.getPropertyValue("--light-x")).toBe("");
  move(title);
  unmount();
  expect(frames.size).toBe(0);
});

it("returns to static when pointer or accessibility preferences change", () => {
  media.matches = false;
  const { title } = open();
  expect(screen.queryByText("Available")).toBeNull();
  move(title);
  expect(frames.size).toBe(0);
  media.matches = true;
  act(() => media.dispatchEvent(new Event("change")));
  expect(screen.getByText("Available")).toBeVisible();
  move(title);
  flush();
  expect(title.style.getPropertyValue("--light-x")).toBe("1.000");
  media.matches = false;
  act(() => media.dispatchEvent(new Event("change")));
  expect(screen.queryByText("Available")).toBeNull();
  expect(title.style.getPropertyValue("--light-x")).toBe("");
});
