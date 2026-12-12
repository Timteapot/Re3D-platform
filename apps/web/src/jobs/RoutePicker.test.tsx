import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { defaultSelection } from "./branches";
import { RoutePicker } from "./RoutePicker";

function Draft() {
  const [selection, setSelection] = useState(() => defaultSelection("standard"));
  return <RoutePicker value={selection} onChange={setSelection} disabled={false} />;
}

it("uses three routes for ordinary tasks, four for selection tasks, and accepts edits", async () => {
  const user = userEvent.setup();
  render(<Draft />);
  const da3 = screen.getByRole("checkbox", { name: "DA3-Large-1.1" });
  expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(3);
  expect(da3).not.toBeChecked();
  await user.click(screen.getByRole("radio", { name: "选型任务" }));
  expect(da3).toBeChecked();
  for (const route of screen.getAllByRole("checkbox")) await user.click(route);
  expect(screen.getByText("请至少选择一条执行路线。")).toBeInTheDocument();
  await user.click(da3);
  expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(1);
  await user.click(screen.getByRole("radio", { name: "普通任务" }));
  expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(3);
  expect(da3).not.toBeChecked();
});
