import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import RouteCatalogue from "./RouteCatalogue";

it("keeps the route illustration and caption aligned for mouse, keyboard and touch", async () => {
  const user = userEvent.setup();
  render(<RouteCatalogue />);
  const [geometry, matching, mesh, depth] = screen.getAllByRole("radio");
  const figure = screen.getByRole("figure");
  expect(geometry).toBeChecked();
  expect(figure).toHaveTextContent("尺度校准");

  fireEvent.pointerMove(matching, { pointerType: "mouse", buttons: 0 });
  await waitFor(() => expect(figure).toHaveTextContent("跨视角匹配"));
  expect(geometry).toBeChecked();
  fireEvent.pointerLeave(screen.getByRole("radiogroup"));
  expect(figure).toHaveTextContent("尺度校准");
  await user.click(matching);
  expect(matching).toBeChecked();
  expect(figure).toHaveTextContent("跨视角匹配");
  screen.getByRole("link", { name: /对照灰模与贴图/ }).focus();
  await user.tab();
  expect(matching).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(mesh).toBeChecked();
  expect(figure).toHaveTextContent("网格重建");
  fireEvent.pointerMove(geometry, { pointerType: "mouse", buttons: 0 });
  fireEvent.pointerLeave(screen.getByRole("radiogroup"));

  fireEvent.pointerMove(depth, { pointerType: "touch", buttons: 1 });
  expect(mesh).toBeChecked();
  await user.click(screen.getByText("Depth Anything 3 · Large 1.1"));
  expect(depth).toBeChecked();
  expect(figure).toHaveTextContent("分批深度估计");
});
