import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

import { AccessField, AccessSheet, AccessSubmit, AccessSwitch } from "../auth/AccessSheet";
import {
  ApiError,
  confirmPasswordReset,
  requestPasswordReset,
} from "../auth/api";
import { useAuth } from "../auth/AuthContext";
import { ActionArrow } from "../components/ActionArrow";

type RecoveryMode = "verify-email" | "forgot-password" | "reset-password";

function fragmentToken(): string | null {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
  return token?.trim() || null;
}

function clearFragment(): void {
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}`,
  );
}

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 400) return "链接无效、已过期或已经使用，请重新发起请求。";
    if (error.status === 422) return `输入未通过校验：${error.message}`;
    if (error.status === 429) return "请求过于频繁，请稍后重试。";
    return error.message;
  }
  return "认证服务暂时不可用，请稍后重试。";
}

export function AccountRecoveryPage({ mode }: { mode: RecoveryMode }) {
  const auth = useAuth();
  const initialToken = useRef(fragmentToken());
  const verificationStarted = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  useEffect(() => {
    if (mode !== "verify-email" || verificationStarted.current) return;
    verificationStarted.current = true;
    const token = initialToken.current;
    if (token === null) {
      setError("验证链接缺少令牌，请在工作区重新发送验证邮件。");
      return;
    }
    setSubmitting(true);
    void auth
      .confirmEmailVerification(token)
      .then(() => {
        clearFragment();
        setCompleted(true);
      })
      .catch((requestError: unknown) => setError(messageFor(requestError)))
      .finally(() => setSubmitting(false));
  }, [auth, mode]);

  async function submitForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const data = new FormData(event.currentTarget);
    try {
      await requestPasswordReset(String(data.get("email") ?? ""));
      setCompleted(true);
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password !== confirmation) {
      setError("两次输入的密码不一致。");
      return;
    }
    const token = initialToken.current;
    if (token === null) {
      setError("重置链接缺少令牌，请重新申请密码重置邮件。");
      return;
    }
    setSubmitting(true);
    try {
      await confirmPasswordReset(token, password);
      await auth.logout().catch(() => undefined);
      clearFragment();
      setCompleted(true);
    } catch (requestError) {
      setError(messageFor(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  const content = {
    "verify-email": {
      display: "Verify",
      title: "验证邮箱",
      description: "验证成功后，即可上传照片并创建重建任务。",
      success: "邮箱验证成功。",
    },
    "forgot-password": {
      display: "Recover",
      title: "找回密码",
      description: "使用注册邮箱接收一次性重置链接。",
      success: "请求已受理。如果邮箱对应有效账号，将收到密码重置邮件。",
    },
    "reset-password": {
      display: "Reset",
      title: "重置密码",
      description: "重置后，请使用新密码重新登录。",
      success: "密码已更新，请使用新密码登录。",
    },
  }[mode];
  const forgot = mode === "forgot-password";
  const returnToWorkspace = mode === "verify-email" && auth.status === "authenticated";
  const submit = forgot ? submitForgotPassword : submitPasswordReset;

  return (
    <AccessSheet display={content.display} title={content.title} description={content.description}>
      {completed || mode === "verify-email" ? (
        <div className="access-form">
          {completed && <div className="form-notice success" role="status">{content.success}</div>}
          {error && <div className="form-notice error" role="alert">{error}</div>}
          {completed || error ? (
            <Link className="button primary access-submit" to={returnToWorkspace ? "/workspace" : "/auth/login"}>
              {returnToWorkspace ? "返回工作区" : forgot ? "返回登录" : "前往登录"}
              <ActionArrow />
            </Link>
          ) : (
            <p className="access-progress" aria-live="polite">正在校验一次性令牌…</p>
          )}
        </div>
      ) : (
        <>
          <form className="access-form" aria-labelledby="access-heading" onSubmit={(event) => void submit(event)}>
            {error && <div className="form-notice error" role="alert">{error}</div>}
            {forgot ? (
              <AccessField label="注册邮箱" id="recovery-email" name="email" autoComplete="email" type="email" maxLength={320} />
            ) : (
              <>
                <AccessField
                  label="新密码"
                  id="new-password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  hint="至少 12 个非空白字符"
                />
                <AccessField
                  label="确认新密码"
                  id="new-password-confirmation"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  type="password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                />
              </>
            )}
            <AccessSubmit submitting={submitting}>
              {forgot ? (submitting ? "正在提交…" : "发送重置邮件") : (submitting ? "正在更新…" : "更新密码")}
            </AccessSubmit>
          </form>
          <AccessSwitch to="/auth/login" label="返回登录" />
        </>
      )}
    </AccessSheet>
  );
}
