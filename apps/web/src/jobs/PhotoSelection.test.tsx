import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PhotoSelection } from "./PhotoSelection";

afterEach(() => vi.unstubAllGlobals());

it("limits local previews to four, handles failed decoding and releases URLs on page changes and unmount", () => {
  const files = Array.from({ length: 5 }, (_, i) => new File(["example"], `view-${i}.jpg`, { type: "image/jpeg" }));
  const create = vi.fn((file: File) => `blob:${file.name}`);
  const revoke = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }));
  const onRemove = vi.fn();
  const { container, rerender, unmount } = render(<PhotoSelection files={files} onRemove={onRemove} disabled={false} />);
  expect(screen.getByText("另有 1 张图片")).toBeVisible();
  expect(container.querySelectorAll("img")).toHaveLength(4);
  expect(create).toHaveBeenCalledTimes(4);
  fireEvent.error(container.querySelector("img")!);
  expect(screen.getByText("无预览")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "下一组照片" }));
  expect(revoke).toHaveBeenCalledTimes(4);
  expect(container.querySelector("img")).toHaveAttribute("src", "blob:view-4.jpg");
  fireEvent.click(screen.getByRole("button", { name: "移除 view-4.jpg" }));
  expect(onRemove).toHaveBeenCalledWith(4);
  rerender(<PhotoSelection files={files.slice(0, 4)} onRemove={onRemove} disabled />);
  expect(screen.getByRole("button", { name: "移除 view-0.jpg" })).toBeDisabled();
  expect(revoke).toHaveBeenCalledWith("blob:view-4.jpg");
  unmount();
  expect(revoke).toHaveBeenCalledTimes(create.mock.calls.length);
});

it("keeps same-name files removable by position when previews are unavailable", () => {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: undefined }));
  const files = [new File(["first"], "same.png"), new File(["second"], "same.png")];
  const onRemove = vi.fn();
  render(<PhotoSelection files={files} onRemove={onRemove} disabled={false} />);
  expect(screen.getAllByText("无预览")).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "移除 same.png" })[1]);
  expect(onRemove).toHaveBeenCalledWith(1);
});
