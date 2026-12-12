import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JobTimeline } from "./JobTimeline";

const job = {
  status: "queued",
  created_at: "2026-10-15T12:00:00Z",
  queued_at: "2026-10-15T12:00:02Z",
  started_at: null,
  finished_at: null,
};

describe("job timestamps", () => {
  it("uses the current phase without fabricating intermediate timings", () => {
    const { container, rerender } = render(<JobTimeline job={job} />);
    expect(container.querySelector('[aria-current="step"]')).toHaveTextContent("排队中");
    expect(container.querySelectorAll("time")).toHaveLength(2);
    rerender(<JobTimeline job={{ ...job, status: "meshing", started_at: "2026-10-15T12:01:33Z" }} />);
    expect(container.querySelector('[aria-current="step"]')).toHaveTextContent("开始执行");
    expect(container.querySelectorAll("time")).toHaveLength(3);
    expect(screen.getByText("等待中")).toBeInTheDocument();
  });

  it("keeps the absent start time when cancelled in queue", () => {
    const { container } = render(<JobTimeline job={{ ...job, status: "cancelled", finished_at: "2026-10-15T12:00:07Z" }} />);
    expect(screen.getByText("开始执行").parentElement).toHaveTextContent("无记录");
    expect(container.querySelector('[aria-current="step"]')).toHaveTextContent("已取消");
    expect(container.querySelectorAll("time")).toHaveLength(3);
  });
});
