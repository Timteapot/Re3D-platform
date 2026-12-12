import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

import { App } from "./App";
import { ApiError } from "./auth/api";
import { AuthProvider } from "./auth/AuthContext";

const apiMocks = vi.hoisted(() => ({
  confirmEmailVerification: vi.fn(),
  confirmPasswordReset: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  refreshSession: vi.fn(),
  register: vi.fn(),
  requestPasswordReset: vi.fn(),
}));

vi.mock("./auth/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("./auth/api")>();
  return { ...original, ...apiMocks };
});

function renderRoute(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("application authentication routes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    apiMocks.refreshSession.mockRejectedValue(new ApiError(401, "missing refresh token"));
    window.history.replaceState({}, "", "/");
  });

  it("redirects an anonymous workspace visit to login", async () => {
    renderRoute("/workspace");

    expect(await screen.findByRole("heading", { level: 1, name: "登录" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByLabelText("用户名或邮箱")).toBeInTheDocument();
  });

  it("lets keyboard and pointer users bend and release the login field and keeps it off registration", async () => {
    const user = userEvent.setup();
    renderRoute("/auth/login");

    const fieldName = "随指针弯曲的线场";
    const drawing = await screen.findByRole("img", { name: fieldName });
    expect(drawing.tagName.toLowerCase()).toBe("svg");
    const lines = () => Array.from(drawing.querySelectorAll("path"), path => path.getAttribute("d"));
    const restingLines = lines();
    screen.getByRole("link", { name: /返回首页/ }).focus();
    await user.tab();
    expect(drawing).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    const isResting = () => {
      const current = lines();
      return current.length === restingLines.length && current.every((line, i) => line === restingLines[i]);
    };
    await waitFor(() => expect(isResting()).toBe(false));
    await user.keyboard("{Escape}");
    expect(isResting()).toBe(true);

    vi.spyOn(drawing, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 160));
    fireEvent.pointerMove(drawing, { isPrimary: true, pointerType: "mouse", clientX: 160, clientY: 80 });
    await waitFor(() => expect(isResting()).toBe(false));
    fireEvent.pointerLeave(drawing, { isPrimary: true, pointerType: "mouse" });
    await waitFor(() => expect(isResting()).toBe(true), { timeout: 2500 });

    await user.click(screen.getByRole("link", { name: "创建账户" }));
    expect(await screen.findByRole("heading", { level: 1, name: "创建账户" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "注册" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: fieldName })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: /登录/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "登录" })).toBeInTheDocument();
  });

  it("keeps the login illustration static and outside the tab order with reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) =>
      Object.assign(new EventTarget(), { matches: query.includes("prefers-reduced-motion: reduce"), media: query }));
    const frame = vi.spyOn(window, "requestAnimationFrame");
    renderRoute("/auth/login");
    const drawing = await screen.findByRole("img", { name: "随指针弯曲的线场" });
    const resting = drawing.innerHTML;
    expect(drawing.tabIndex).toBeLessThan(0);
    frame.mockClear();
    fireEvent.keyDown(drawing, { key: "ArrowRight" });
    fireEvent.pointerMove(drawing, { pointerType: "mouse", clientX: 80, clientY: 50 });
    expect(frame).not.toHaveBeenCalled();
    expect(drawing.innerHTML).toBe(resting);
  });

  it("rejects mismatched registration passwords before calling the API", async () => {
    const user = userEvent.setup();
    renderRoute("/auth/register");
    await screen.findByRole("heading", { level: 1, name: "创建账户" });

    const username = screen.getByLabelText("用户名");
    const password = screen.getByLabelText("密码", { exact: true });
    expect(username).toHaveAccessibleDescription(/3.*32/);
    expect(password).toHaveAccessibleDescription(/12/);
    await user.type(username, "learner");
    await user.type(screen.getByLabelText("邮箱"), "learner@example.com");
    await user.type(password, "a valid password");
    await user.type(screen.getByLabelText("确认密码"), "a different password");
    await user.click(screen.getByRole("button", { name: "创建账户" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("两次输入的密码不一致");
    expect(apiMocks.register).not.toHaveBeenCalled();
  });

  it("shows a generic result after requesting a password reset", async () => {
    apiMocks.requestPasswordReset.mockResolvedValue({ detail: "accepted" });
    const user = userEvent.setup();
    renderRoute("/auth/forgot-password");

    await user.type(await screen.findByLabelText("注册邮箱"), "learner@example.com");
    await user.click(screen.getByRole("button", { name: "发送重置邮件" }));

    expect(apiMocks.requestPasswordReset).toHaveBeenCalledWith("learner@example.com");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "如果邮箱对应有效账号，将收到密码重置邮件",
    );
  });

  it("confirms an email token from the URL fragment", async () => {
    apiMocks.confirmEmailVerification.mockResolvedValue({
      id: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
      username: "learner",
      email: "learner@example.com",
      role: "user",
      is_active: true,
      email_verified: true,
      created_at: "2026-09-24T00:00:00Z",
      last_login_at: null,
    });
    window.history.replaceState({}, "", "/#token=verify-token");

    renderRoute("/auth/verify-email");

    expect(await screen.findByRole("status")).toHaveTextContent("邮箱验证成功");
    expect(apiMocks.confirmEmailVerification).toHaveBeenCalledWith("verify-token");
    expect(window.location.hash).toBe("");
  });

  it("rejects mismatched reset passwords without consuming the token", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/#token=reset-token");
    renderRoute("/auth/reset-password");

    await user.type(await screen.findByLabelText("新密码"), "a secure password");
    await user.type(screen.getByLabelText("确认新密码"), "a different password");
    await user.click(screen.getByRole("button", { name: "更新密码" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("两次输入的密码不一致");
    expect(apiMocks.confirmPasswordReset).not.toHaveBeenCalled();
  });
});
