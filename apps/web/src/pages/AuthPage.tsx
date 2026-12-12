import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { AccessField, AccessSheet, AccessSubmit, AccessSwitch } from "../auth/AccessSheet";
import { ApiError } from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import { safeReturnPath } from "../auth/navigation";
import { ThreadField } from "../auth/ThreadField";

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "用户名、邮箱或密码不正确。";
    if (error.status === 409) return "用户名或邮箱已经被注册。";
    if (error.status === 422) return `输入未通过校验：${error.message}`;
    return error.message;
  }
  return "认证服务暂时不可用，请稍后重试。";
}

export function AuthPage() {
  const { mode } = useParams();
  if (mode !== "login" && mode !== "register") return <Navigate to="/auth/login" replace />;
  return <AccountAccess key={mode} mode={mode} />;
}

function AccountAccess({ mode }: { mode: "login" | "register" }) {
  const isRegister = mode === "register";
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  if (auth.status === "authenticated") {
    return <Navigate to="/workspace" replace />;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);

    if (isRegister && password !== confirmation) {
      setError("两次输入的密码不一致。");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await auth.register({
          username: String(data.get("username") ?? ""),
          email: String(data.get("email") ?? ""),
          password,
        });
        navigate("/auth/login", {
          replace: true,
          state: { notice: "注册成功。登录后请发送并完成邮箱验证，才能创建重建任务。" },
        });
      } else {
        await auth.login({
          identifier: String(data.get("identifier") ?? ""),
          password,
        });
        navigate(safeReturnPath(searchParams.get("returnTo")), { replace: true });
      }
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  const locationState = location.state as { notice?: unknown } | null;
  const notice = typeof locationState?.notice === "string" ? locationState.notice : null;

  return (
    <AccessSheet
      display={isRegister ? "Register" : "Sign in"}
      title={isRegister ? "创建账户" : "登录"}
      description={isRegister ? "上传照片前，需要先验证邮箱。" : "继续你的重建任务。"}
      illustration={!isRegister && <ThreadField />}
    >
      <form className="access-form" aria-labelledby="access-heading" onSubmit={(event) => void submit(event)}>
        {notice && <div className="form-notice success" role="status">{notice}</div>}
        {error && <div className="form-notice error" role="alert">{error}</div>}
        {isRegister ? (
          <>
            <AccessField
              label="用户名"
              id="username"
              name="username"
              autoComplete="username"
              minLength={3}
              maxLength={32}
              pattern={"[A-Za-z0-9][A-Za-z0-9_.\\-]{2,31}"}
              hint="3–32 位字母、数字、点、下划线或连字符"
            />
            <AccessField label="邮箱" id="email" name="email" autoComplete="email" type="email" maxLength={320} />
          </>
        ) : (
          <AccessField label="用户名或邮箱" id="identifier" name="identifier" autoComplete="username" maxLength={320} />
        )}
        <AccessField
          label="密码"
          id="password"
          name="password"
          type="password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          minLength={isRegister ? 12 : 1}
          maxLength={128}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={isRegister ? "至少 12 个非空白字符" : undefined}
          action={!isRegister && <Link to="/auth/forgot-password">忘记密码？</Link>}
        />
        {isRegister && (
          <AccessField
            label="确认密码"
            id="confirmation"
            name="confirmation"
            autoComplete="new-password"
            type="password"
            minLength={12}
            maxLength={128}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        )}
        <AccessSubmit submitting={submitting}>
          {submitting ? "正在提交…" : isRegister ? "创建账户" : "登录"}
        </AccessSubmit>
      </form>
      <AccessSwitch
        prompt={isRegister ? "已有账户？" : "还没有账户？"}
        to={isRegister ? "/auth/login" : "/auth/register"}
        label={isRegister ? "直接登录" : "创建账户"}
      />
    </AccessSheet>
  );
}
