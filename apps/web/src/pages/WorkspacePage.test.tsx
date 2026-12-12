import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { ApiError } from "../api/http";
import { WorkspacePage } from "./WorkspacePage";

const request = vi.hoisted(() => vi.fn());
vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { id: "owner", email_verified: true },
    request,
  }),
}));

const queued = {
  job_id: "draft", execution_mode: "real", status: "queued", progress: 0,
  created_at: "2026-12-12T00:00:00Z", queued_at: "2026-12-12T00:00:01Z",
};
const ordinaryRequest = { execution_mode: "real", task_mode: "standard", branches: ["A-v4", "B-v2", "C"] };
const photo = (name: string) => new File([name], name, { type: "image/jpeg" });

async function uploadDraft() {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const images: File[] = [];
  const submit = vi.fn().mockResolvedValue(queued);
  request.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/v1/jobs?limit=20") return [];
    if (path === "/api/v1/uploads/quota") {
      return { used_bytes: 0, remaining_bytes: 1000, quota_bytes: 1000, job_reservation_bytes: 100 };
    }
    if (path === "/api/v1/uploads/draft/submit") {
      return submit(init?.method, typeof init?.body === "string" ? JSON.parse(init.body) : null);
    }
    if (path === "/api/v1/uploads/draft/images" && init?.body instanceof FormData) {
      images.push(init.body.get("file") as File);
    } else if (path !== "/api/v1/uploads") {
      throw new Error(`Unexpected request: ${path}`);
    }
    return {
      upload_id: "draft",
      image_count: images.length,
      total_bytes: images.reduce((sum, file) => sum + file.size, 0),
      images: images.map((file) => ({
        id: file.name, original_name: file.name, size_bytes: file.size, width: 10, height: 10,
      })),
    };
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><WorkspacePage /></MemoryRouter>
    </QueryClientProvider>,
  );

  const picker = screen.getByLabelText("选择照片");
  const lock = screen.getByRole("button", { name: "提交真实重建" });
  expect(lock).toBeDisabled();
  await user.upload(picker, ["a.jpg", "b.jpg", "c.jpg"].map(photo));
  await user.click(screen.getByRole("button", { name: "上传所选图片" }));
  expect(await screen.findByText("服务端已验证 3 张")).toBeVisible();
  await waitFor(() => expect(lock).toBeEnabled());
  return { user, picker, lock, submit, images };
}

it("blocks real submission until the pending second batch is uploaded or removed", async () => {
  const { user, picker, lock, submit, images } = await uploadDraft();
  await user.upload(picker, photo("d.jpg"));
  expect(screen.getByText("还有 1 张待上传。请先上传或移除这些照片，再锁定任务。")).toBeVisible();
  expect(lock).toBeDisabled();
  await user.click(lock);
  expect(submit).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "移除 d.jpg" }));
  expect(lock).toBeEnabled();
  await user.click(lock);
  expect(await screen.findByText(/普通任务已进入真实重建队列（3 条路线）/)).toBeVisible();
  expect(screen.getByRole("link", { name: "查看任务进度" })).toHaveAttribute("href", "/workspace/jobs/draft");
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith("POST", ordinaryRequest);
  expect(images.map((file) => file.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
});

it("sends the user's edited selection to the real queue", async () => {
  const { user, lock, submit } = await uploadDraft();
  await user.click(screen.getByRole("radio", { name: "选型任务" }));
  await user.click(screen.getByRole("checkbox", { name: "B-v2" }));
  await user.click(lock);
  expect(await screen.findByText(/选型任务已进入真实重建队列（3 条路线）/)).toBeVisible();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith("POST", {
    execution_mode: "real", task_mode: "selection", branches: ["A-v4", "C", "DA3-Large-1.1"],
  });
});

it("locks controls while submitting and keeps the four-route receipt after the form resets", async () => {
  const { user, picker, lock, submit } = await uploadDraft();
  await user.click(screen.getByRole("radio", { name: "选型任务" }));
  expect(lock).toHaveAccessibleDescription(/3 张照片.*4 条路线/);
  let resolveSubmit!: (value: typeof queued) => void;
  submit.mockReturnValueOnce(new Promise<typeof queued>((resolve) => { resolveSubmit = resolve; }));
  await user.click(lock);
  expect(lock).toBeDisabled();
  expect(picker).toBeDisabled();
  expect(screen.getByRole("radio", { name: "普通任务" })).toBeDisabled();
  await user.click(lock);
  expect(submit).toHaveBeenCalledTimes(1);
  resolveSubmit(queued);
  expect(await screen.findByText(/选型任务已进入真实重建队列（4 条路线）/)).toBeVisible();
  expect(screen.getByRole("radio", { name: "普通任务" })).toBeChecked();
  await user.upload(picker, photo("next.jpg"));
  expect(screen.queryByRole("link", { name: "查看任务进度" })).not.toBeInTheDocument();
});

it("warns when the server returns a simulated job instead of reporting real success", async () => {
  const { user, lock, submit } = await uploadDraft();
  submit.mockResolvedValueOnce({ ...queued, execution_mode: "simulated" });
  await user.click(lock);
  expect(await screen.findByRole("alert")).toHaveTextContent("模拟任务");
  expect(screen.queryByText(/已进入真实重建队列/)).not.toBeInTheDocument();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith("POST", ordinaryRequest);
});

it("keeps the uploaded draft on mode rejection and retries the same real request", async () => {
  const { user, lock, submit, images } = await uploadDraft();
  submit.mockRejectedValueOnce(new ApiError(422, "execution mode is unavailable in this environment"));
  await user.click(lock);
  expect(await screen.findByRole("alert")).toHaveTextContent("当前环境不支持真实重建");
  expect(screen.getByText("服务端已验证 3 张")).toBeVisible();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(lock).toBeEnabled();
  await user.click(lock);
  expect(await screen.findByText(/已进入真实重建队列/)).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(submit.mock.calls).toEqual([["POST", ordinaryRequest], ["POST", ordinaryRequest]]);
  expect(request.mock.calls.filter(([path]) => path === "/api/v1/uploads")).toHaveLength(1);
  expect(images).toHaveLength(3);
});
