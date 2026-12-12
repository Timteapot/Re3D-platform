import { lazy, Suspense, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "../api/http";
import { useAuth } from "../auth/AuthContext";
import { readingMotion } from "../components/usePageMotion";
import {
  cancelJob,
  fetchJobArtifact,
  getJobDetail,
  type ArtifactSummary,
  type Job,
  type JobDetail,
} from "../jobs/api";
import { streamJobEvents } from "../jobs/events";
import { JobTerminationNotice } from "../jobs/JobTerminationNotice";
import { WorkbenchIcon } from "../jobs/WorkbenchIcon";
import { JobTimeline } from "../jobs/JobTimeline";
import { statusLabels, TERMINAL_STATUSES } from "../jobs/jobStatus";
import { MODE_LABELS } from "../jobs/branches";

const GlbViewer = lazy(() => import("../jobs/GlbViewer"));

const assessmentLabels: Record<string, string> = {
  pass: "通过",
  warning: "需关注",
  fail: "未通过",
  not_available: "不可评估",
  not_applicable: "不适用",
};

const warningLabels: Record<string, string> = {
  TASK_DIRECTORY_MISSING: "任务目录不存在，数据库状态与文件存储不一致。",
  TASK_CONTRACT_INVALID: "任务文件未通过契约或身份一致性校验，详情已停止展示。",
  TERMINAL_REPORT_MISSING: "任务已标记完成，但结果或评估报告缺失。",
};

function readableError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "无法读取任务详情，请检查 API 与网络连接。";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString("zh-CN") : "—";
}

function applyJobUpdate(detail: JobDetail | undefined, job: Job): JobDetail | undefined {
  return detail ? { ...detail, job } : detail;
}

function artifactFilename(
  jobId: string,
  branch: string,
  artifact: ArtifactSummary,
): string {
  const extension = artifact.kind === "texture"
    ? artifact.content_type === "image/png" ? "png" : "jpg"
    : artifact.kind;
  return `re3d-${jobId}-${branch}-${artifact.kind}.${extension}`;
}

const artifactLabels: Record<string, string> = {
  glb: "GLB 模型",
  obj: "OBJ 网格",
  mtl: "MTL 材质",
  texture: "纹理图片",
};

export function JobDetailPage() {
  const { jobId = "" } = useParams();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ["job-detail", auth.user?.id, jobId] as const;
  const [streamState, setStreamState] = useState<"connecting" | "live" | "fallback" | "closed">("connecting");
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const detail = useQuery({
    queryKey,
    queryFn: () => getJobDetail(auth.request, jobId),
    enabled: auth.status === "authenticated" && jobId.length > 0,
    refetchInterval: (query) => {
      const job = query.state.data?.job;
      return job && !TERMINAL_STATUSES.has(job.status) ? 5000 : false;
    },
  });

  const cancel = useMutation({
    mutationFn: () => cancelJob(auth.request, jobId),
    onSuccess: (job) => {
      queryClient.setQueryData<JobDetail | undefined>(queryKey, (current) =>
        applyJobUpdate(current, job),
      );
      void queryClient.invalidateQueries({ queryKey: ["jobs", auth.user?.id] });
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const currentStatus = detail.data?.job.status;
  useEffect(() => {
    if (
      auth.status !== "authenticated" ||
      !jobId ||
      !currentStatus ||
      TERMINAL_STATUSES.has(currentStatus)
    ) {
      setStreamState("closed");
      return;
    }
    const controller = new AbortController();
    setStreamState("connecting");
    void streamJobEvents(
      auth.fetchAuthorized,
      jobId,
      (job) => {
        setStreamState("live");
        queryClient.setQueryData<JobDetail | undefined>(queryKey, (current) =>
          applyJobUpdate(current, job),
        );
        if (TERMINAL_STATUSES.has(job.status)) {
          setStreamState("closed");
          void queryClient.invalidateQueries({ queryKey });
          void queryClient.invalidateQueries({ queryKey: ["jobs", auth.user?.id] });
        }
      },
      controller.signal,
    ).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStreamState("fallback");
      }
    });
    return () => controller.abort();
  }, [auth.fetchAuthorized, auth.status, auth.user?.id, currentStatus, jobId, queryClient]);

  if (detail.isLoading) {
    return (
      <main className="page narrow-page">
        <div className="status-card" role="status"><span className="spinner" aria-hidden="true" /><h1>正在读取任务…</h1></div>
      </main>
    );
  }
  if (detail.isError || !detail.data) {
    return (
      <main className="page narrow-page">
        <div className="status-card"><div><h1>无法显示任务</h1><p>{readableError(detail.error)}</p><Link className="text-link" to="/workspace">返回工作台</Link></div></div>
      </main>
    );
  }

  const value = detail.data;
  const job = value.job;
  const active = !TERMINAL_STATUSES.has(job.status);
  const hasPreview = value.result?.branches.some((branch) =>
    branch.artifacts.some((item) => item.kind === "glb" && item.download_url !== null),
  );
  const connectionLabel = streamState === "live"
    ? "实时状态已连接"
    : streamState === "fallback"
      ? "实时连接中断，5 秒轮询中"
      : streamState === "connecting"
        ? "正在连接实时状态"
        : "正在获取状态";

  async function downloadArtifact(branch: string, artifact: ArtifactSummary) {
    const key = `${branch}:${artifact.kind}`;
    setDownloading(key);
    setDownloadError(null);
    try {
      const blob = await fetchJobArtifact(auth.fetchAuthorized, artifact);
      const objectUrl = URL.createObjectURL(blob);
      try {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = artifactFilename(job.job_id, branch, artifact);
        document.body.append(link);
        link.click();
        link.remove();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
    } catch (error) {
      setDownloadError(readableError(error));
    } finally {
      setDownloading(null);
    }
  }

  return (
    <main className="page job-detail-page" ref={readingMotion}>
      <div className="page-first-view">
        <Link className="back-link job-back" to="/workspace">← 返回重建工作台</Link>
        <header className="job-detail-header">
          <div>
            <p className="eyebrow" data-route-reveal="lead">{job.execution_mode === "simulated" ? "模拟任务" : "重建任务"}</p>
            <h1 data-route-reveal="title">{statusLabels[job.status] ?? job.status}</h1>
            <code>{job.job_id}</code>
          </div>
          {active ? (
            <div className="job-live-state">
              <span className={`live-dot ${streamState}`} aria-hidden="true" />
              <span>{connectionLabel}</span>
            </div>
          ) : hasPreview ? (
            <a className="button primary" href="#job-preview">查看三维模型 <span aria-hidden="true">↓</span></a>
          ) : null}
        </header>

        {job.execution_mode === "simulated" ? (
          <div className="simulation-banner" role="note">
            这是模拟任务。产物和评分仅用于验证执行流程。
          </div>
        ) : null}
        {job.storage_cleaned_at ? (
          <div className="simulation-banner" role="note">
            该失败或取消任务的文件已按策略自动清理（{formatDate(job.storage_cleaned_at)}）；任务状态和错误码仍保留。
          </div>
        ) : null}
        {job.input_cleaned_at || job.runtime_cleaned_at || job.artifacts_cleaned_at ? (
          <div className="simulation-banner" role="note">
            成功任务已执行分层保留策略：
            {job.input_cleaned_at ? ` 原图已于 ${formatDate(job.input_cleaned_at)} 清理；` : ""}
            {job.runtime_cleaned_at ? ` 中间文件与日志已于 ${formatDate(job.runtime_cleaned_at)} 清理；` : ""}
            {job.artifacts_cleaned_at ? ` 可下载模型已于 ${formatDate(job.artifacts_cleaned_at)} 到期。` : ""}
          </div>
        ) : null}
        {value.warning_code ? (
          <div className="form-notice error" role="alert">
            {warningLabels[value.warning_code] ?? "任务详情存在一致性问题。"}
          </div>
        ) : null}
        {cancel.error ? <div className="form-notice error">{readableError(cancel.error)}</div> : null}
        <JobTerminationNotice status={job.status} errorCode={job.error_code} />
        {value.input && (
          <div className="task-route-summary">
            <strong>{MODE_LABELS[value.input.task_mode ?? "standard"]}</strong>
            <span>执行路线</span>
            <ul>{value.input.branches.map((name) => <li key={name}>{name}</li>)}</ul>
          </div>
        )}

        <section className="job-overview-grid" aria-label="任务概况">
          <article className="overview-progress">
            <span id="overview-progress-label">进度</span>
            <strong>{job.progress}%</strong>
            <progress aria-labelledby="overview-progress-label" max={100} value={job.progress}>{job.progress}%</progress>
          </article>
          <article><span>输入图片</span><strong>{value.input?.image_count ?? "—"}</strong><small>{value.input ? formatBytes(value.input.total_bytes) : "等待输入摘要"}</small></article>
          <article><span>执行尝试</span><strong>#{job.attempt}</strong><small>状态版本 {job.version}</small></article>
        </section>
        <JobTimeline job={job} />

        {active ? (
          <section className="job-action-panel" aria-label="任务操作">
            <p>排队任务立即取消。已启动的任务将在下一次状态检查时停止。</p>
            <button
              className="button danger"
              type="button"
              disabled={cancel.isPending || job.cancel_requested}
              aria-busy={cancel.isPending}
              onClick={() => {
                if (window.confirm("确定取消这个任务吗？取消终态写入后，任务文件将由 Worker 自动清理。")) cancel.mutate();
              }}
            >
              {job.cancel_requested ? "已请求取消" : cancel.isPending ? "正在取消…" : "取消任务"}
            </button>
          </section>
        ) : null}
      </div>

      <section className="detail-section">
        <div className="detail-heading"><h2>路线产物</h2></div>
        {downloadError ? <div className="form-notice error" role="alert">{downloadError}</div> : null}
        {value.result ? (
          <div className="result-branch-grid">
            {value.result.branches.map((branch) => {
              return (
                <article key={branch.name}>
                  <div><span>{branch.name}</span><strong>{statusLabels[branch.status] ?? branch.status}</strong></div>
                  <dl>
                    <div><dt>产物</dt><dd>{branch.artifacts.length} 个</dd></div>
                    <div><dt>体积</dt><dd>{formatBytes(branch.artifacts.reduce((sum, item) => sum + item.size_bytes, 0))}</dd></div>
                    <div><dt>顶点 / 面</dt><dd>{String(branch.metrics.vertices ?? "—")} / {String(branch.metrics.faces ?? "—")}</dd></div>
                  </dl>
                  <ul className="artifact-download-list">
                    {branch.artifacts.map((artifact) => {
                      const key = `${branch.name}:${artifact.kind}`;
                      return (
                        <li key={artifact.kind}>
                          <span><strong>{artifactLabels[artifact.kind] ?? artifact.kind}</strong><small>{formatBytes(artifact.size_bytes)}</small></span>
                          {artifact.download_url ? (
                            <button
                              className="artifact-download-button"
                              type="button"
                              aria-label={`下载 ${branch.name} ${artifactLabels[artifact.kind] ?? artifact.kind}`}
                              disabled={downloading !== null}
                              aria-busy={downloading === key}
                              onClick={() => void downloadArtifact(branch.name, artifact)}
                            >
                              {downloading === key ? "下载中…" : "下载"}
                              <WorkbenchIcon kind="download" />
                            </button>
                          ) : <small>不可下载</small>}
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="empty-state">{active ? "等待重建结果…" : "此任务没有结果摘要。"}</p>
        )}
      </section>

      <section className="detail-section" id="job-preview" tabIndex={-1}>
        <div className="detail-heading"><h2>三维预览</h2></div>
        {value.result ? (
          <Suspense fallback={<div className="viewer-loading-fallback" role="status"><span className="spinner" aria-hidden="true" /><span>正在加载查看器…</span></div>}>
            <GlbViewer
              branches={value.result.branches}
              executionMode={job.execution_mode}
              fetchAuthorized={auth.fetchAuthorized}
            />
          </Suspense>
        ) : (
          <p className="empty-state">{active ? "等待模型生成…" : "此任务没有可预览的模型。"}</p>
        )}
      </section>

      <section className="detail-section">
        <div className="detail-heading"><h2>结构评估</h2></div>
        {value.evaluation ? (
          <div className="evaluation-panel">
            <div className="evaluation-summary">
              <span>{assessmentLabels[value.evaluation.overall_status] ?? value.evaluation.overall_status}</span>
              <strong>{value.evaluation.score === null ? "不评分" : value.evaluation.score.toFixed(1)}</strong>
              <p>{value.evaluation.summary}</p>
              <small>规则 {value.evaluation.rules_version} · {value.evaluation.scope}</small>
            </div>
            <div className="evaluation-branches">
              {value.evaluation.branches.map((branch) => (
                <article key={branch.name}>
                  <div><strong>{branch.name}</strong><span>{assessmentLabels[branch.status] ?? branch.status}</span></div>
                  <p>{branch.summary}</p>
                  <small>产物完整性：{branch.artifact_status ? assessmentLabels[branch.artifact_status] ?? branch.artifact_status : "未报告"}</small>
                </article>
              ))}
            </div>
            <ul className="limitations">
              {value.evaluation.limitations.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </div>
        ) : (
          <p className="empty-state">{active ? "评估将在重建输出完成后生成。" : "该任务没有可展示的评估报告。"}</p>
        )}
      </section>
    </main>
  );
}
