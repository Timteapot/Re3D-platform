import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";

import { WorkspacePage } from "./WorkspacePage";

const request = vi.hoisted(() => vi.fn());
vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { id: "owner", email_verified: true },
    request,
  }),
}));

it("blocks submission until the pending second batch is uploaded or removed", async () => {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const images: File[] = [];
  const submit = vi.fn(() => ({ job_id: "draft", execution_mode: "simulated", status: "queued", progress: 0 }));
  request.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/v1/jobs?limit=20") return [];
    if (path === "/api/v1/uploads/quota") {
      return { used_bytes: 0, remaining_bytes: 1000, quota_bytes: 1000, job_reservation_bytes: 100 };
    }
    if (path === "/api/v1/uploads/draft/submit") return submit();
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

  const photo = (name: string) => new File([name], name, { type: "image/jpeg" });
  const picker = screen.getByLabelText("选择照片");
  const lock = screen.getByRole("button", { name: "锁定照片并创建任务" });
  await user.upload(picker, ["a.jpg", "b.jpg", "c.jpg"].map(photo));
  await user.click(screen.getByRole("button", { name: "上传所选图片" }));
  expect(await screen.findByText("服务端已验证 3 张")).toBeVisible();
  await waitFor(() => expect(lock).toBeEnabled());

  await user.upload(picker, photo("d.jpg"));
  expect(screen.getByText("还有 1 张待上传。请先上传或移除这些照片，再锁定任务。")).toBeVisible();
  expect(lock).toBeDisabled();
  await user.click(lock);
  expect(submit).not.toHaveBeenCalled();

  await user.click(screen.getByRole("button", { name: "移除 d.jpg" }));
  expect(lock).toBeEnabled();
  await user.click(lock);
  expect(await screen.findByText("输入已冻结，任务已进入模拟队列。")).toBeVisible();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(images.map((file) => file.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
});
