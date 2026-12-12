import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { ApiError } from "../api/http";
import { useAuth } from "../auth/AuthContext";
import { readingMotion } from "../components/usePageMotion";
import { defaultSelection, MODE_LABELS, type RouteSelection } from "../jobs/branches";
import { RoutePicker } from "../jobs/RoutePicker";
import { PhotoSelection } from "../jobs/PhotoSelection";
import { statusLabels } from "../jobs/jobStatus";
import { WorkbenchIcon } from "../jobs/WorkbenchIcon";
import {
  cancelUpload,
  createUpload,
  deleteUploadedImage,
  getStorageQuota,
  listJobs,
  submitUpload,
  uploadImage,
  type UploadSession,
} from "../jobs/api";

const MAX_IMAGES = 300;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
const ACTIVE_STATUSES = new Set([
  "queued",
  "preparing",
  "sfm",
  "dense_reconstruction",
  "meshing",
  "texturing",
  "validating_output",
  "evaluating",
]);

function readableError(error: unknown): string {
  if (error instanceof DOMException && error.name === "AbortError") {
    return "上传请求已停止，正在取消上传会话。";
  }
  if (error instanceof ApiError) {
    if (error.status === 403 && error.message === "email verification is required") {
      return "请先完成邮箱验证，再创建或提交重建任务。";
    }
    if (error.status === 413) return "图片或任务总大小超过后端限制。";
    if (error.status === 507 && error.message === "user storage quota exceeded") {
      return "账号存储配额不足。请删除未提交图片，或等待已有任务按保留策略清理。";
    }
    if (error.status === 507) return "服务器存储安全余量不足，请稍后再试。";
    if (error.status === 409 && error.message.startsWith("upload was already submitted")) {
      return "这批照片已提交，无法更改执行方式或路线。请在最近任务中查看原任务。";
    }
    if (error.status === 409) return `上传冲突：${error.message}`;
    if (error.status === 422 && error.message === "execution mode is unavailable in this environment") {
      return "当前环境不支持真实重建。已上传的照片仍可保留，请检查任务服务配置。";
    }
    if (error.status === 422) return `图片未通过校验：${error.message}`;
    return error.message;
  }
  return "无法连接任务服务，请检查 API 和数据库是否已经启动。";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GiB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function WorkspacePage() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const draftKey = useRef(crypto.randomUUID());
  const uploadAbort = useRef<AbortController | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [operationNotice, setOperationNotice] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [batchTotal, setBatchTotal] = useState(0);
  const [uploadSession, setUploadSession] = useState<UploadSession | null>(null);
  const [routes, setRoutes] = useState(() => defaultSelection("standard"));
  const [verificationSending, setVerificationSending] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const emailVerified = auth.user?.email_verified === true;

  const totalBytes = useMemo(
    () => files.reduce((total, file) => total + file.size, 0),
    [files],
  );

  const jobs = useQuery({
    queryKey: ["jobs", auth.user?.id],
    queryFn: () => listJobs(auth.request),
    enabled: auth.status === "authenticated",
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.some((job) => ACTIVE_STATUSES.has(job.status)) ? 3000 : false;
    },
  });
  const storageQuota = useQuery({
    queryKey: ["storage-quota", auth.user?.id],
    queryFn: () => getStorageQuota(auth.request),
    enabled: auth.status === "authenticated",
  });

  function refreshStorageQuota() {
    void queryClient.invalidateQueries({
      queryKey: ["storage-quota", auth.user?.id],
    });
  }

  const uploadFiles = useMutation({
    mutationFn: async (selected: File[]) => {
      const controller = new AbortController();
      uploadAbort.current = controller;
      setUploadedCount(0);
      setBatchTotal(selected.length);
      setOperationNotice(null);

      let session = uploadSession;
      if (session === null) {
        session = await createUpload(
          auth.request,
          draftKey.current,
          controller.signal,
        );
        setUploadSession(session);
      }
      for (const [index, file] of selected.entries()) {
        session = await uploadImage(
          auth.request,
          session.upload_id,
          file,
          controller.signal,
        );
        setUploadSession(session);
        setUploadedCount(index + 1);
        setFiles(selected.slice(index + 1));
      }
      return session;
    },
    onSuccess: (session) => {
      setUploadSession(session);
      setFiles([]);
    },
    onSettled: () => {
      uploadAbort.current = null;
      setBatchTotal(0);
      setUploadedCount(0);
      refreshStorageQuota();
    },
  });

  const deleteImage = useMutation({
    mutationFn: (imageId: string) => {
      if (uploadSession === null) throw new Error("upload session is missing");
      return deleteUploadedImage(
        auth.request,
        uploadSession.upload_id,
        imageId,
      );
    },
    onSuccess: (session) => {
      setUploadSession(session);
      setOperationNotice("图片已从未提交上传中删除。");
      refreshStorageQuota();
    },
  });

  const submitDraft = useMutation({
    mutationFn: ({ uploadId, selection }: { uploadId: string; selection: RouteSelection }) =>
      submitUpload(auth.request, uploadId, { ...selection, execution_mode: "real" }),
    onSuccess: () => {
      setOperationNotice(null);
      setRoutes(defaultSelection("standard"));
      setUploadSession(null);
      setFiles([]);
      draftKey.current = crypto.randomUUID();
      void queryClient.invalidateQueries({ queryKey: ["jobs", auth.user?.id] });
      refreshStorageQuota();
    },
  });

  const cancelDraft = useMutation({
    mutationFn: async (uploadId: string) => {
      uploadAbort.current?.abort();
      return cancelUpload(auth.request, uploadId);
    },
    onSuccess: (cancelled) => {
      setRoutes(defaultSelection("standard"));
      setUploadSession(null);
      setFiles([]);
      setBatchTotal(0);
      setUploadedCount(0);
      draftKey.current = crypto.randomUUID();
      uploadFiles.reset();
      deleteImage.reset();
      submitDraft.reset();
      setOperationNotice(
        cancelled.storage_removed
          ? "上传已取消，未提交图片目录已经删除。"
          : "上传已取消，目录将由维护任务再次清理。",
      );
      refreshStorageQuota();
    },
  });

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    if (!emailVerified) {
      setSelectionError("请先完成邮箱验证，再选择重建图片。");
      event.target.value = "";
      return;
    }
    const selected = Array.from(event.target.files ?? []);
    uploadFiles.reset();
    submitDraft.reset();
    setUploadedCount(0);
    setOperationNotice(null);
    if (selected.length > MAX_IMAGES) {
      setFiles([]);
      setSelectionError(`一次最多选择 ${MAX_IMAGES} 张图片。`);
      event.target.value = "";
      return;
    }
    const oversized = selected.find((file) => file.size > MAX_FILE_BYTES);
    if (oversized) {
      setFiles([]);
      setSelectionError(`${oversized.name} 超过单张 25 MB 的开发限制。`);
      event.target.value = "";
      return;
    }
    const selectedBytes = selected.reduce((total, file) => total + file.size, 0);
    if (
      storageQuota.data !== undefined &&
      selectedBytes > storageQuota.data.remaining_bytes
    ) {
      setFiles([]);
      setSelectionError("所选图片超过账号当前剩余存储配额。");
      event.target.value = "";
      return;
    }
    const existingBytes = uploadSession?.total_bytes ?? 0;
    if (existingBytes + selectedBytes > MAX_TOTAL_BYTES) {
      setFiles([]);
      setSelectionError("当前会话与所选图片合计超过 1 GiB 的开发限制。");
      event.target.value = "";
      return;
    }
    const existingCount = uploadSession?.image_count ?? 0;
    if (existingCount + selected.length > MAX_IMAGES) {
      setFiles([]);
      setSelectionError(`当前上传会话累计不能超过 ${MAX_IMAGES} 张图片。`);
      event.target.value = "";
      return;
    }
    setFiles(selected);
    setSelectionError(null);
    event.target.value = "";
  }

  const operationError =
    uploadFiles.error ?? deleteImage.error ?? submitDraft.error ?? cancelDraft.error;
  const busy =
    uploadFiles.isPending ||
    deleteImage.isPending ||
    submitDraft.isPending ||
    cancelDraft.isPending;
  const canUpload = emailVerified && files.length > 0 && !busy;
  const hasSubmissionQuota =
    storageQuota.data === undefined ||
    uploadSession === null ||
    storageQuota.data.used_bytes - uploadSession.total_bytes +
      storageQuota.data.job_reservation_bytes <= storageQuota.data.quota_bytes;
  const canSubmit =
    emailVerified && uploadSession !== null && uploadSession.image_count >= 3 &&
    files.length === 0 && hasSubmissionQuota && routes.branches.length > 0 && !busy;
  const progress =
    batchTotal > 0 ? Math.round((uploadedCount / batchTotal) * 100) : 0;
  const recentJobs = jobs.data ?? [];
  const latestJob = submitDraft.data;
  const submittedRoutes = submitDraft.variables?.selection;
  // Show a successful submission immediately while the list is refreshing.
  const shownJobs = latestJob && !recentJobs.some((job) => job.job_id === latestJob.job_id)
    ? [latestJob, ...recentJobs]
    : recentJobs;

  return (
    <main className="page workspace-page" ref={readingMotion}>
      <header className="workspace-header">
        <h1 data-route-reveal="title">重建工作台</h1>
        {storageQuota.data ? (
          <div className="storage-quota" aria-live="polite">
            <div>
              <strong>账号存储 {formatBytes(storageQuota.data.used_bytes)} / {formatBytes(storageQuota.data.quota_bytes)}</strong>
              <span>剩余 {formatBytes(storageQuota.data.remaining_bytes)}</span>
            </div>
            <progress
              aria-label="账号存储用量"
              max={storageQuota.data.quota_bytes}
              value={Math.min(storageQuota.data.used_bytes, storageQuota.data.quota_bytes)}
            >
              {storageQuota.data.used_bytes} / {storageQuota.data.quota_bytes}
            </progress>
            <small>提交任务将预留 {formatBytes(storageQuota.data.job_reservation_bytes)}，清理完成后释放。</small>
          </div>
        ) : null}
      </header>

      {!emailVerified ? (
        <section className="verification-banner" aria-labelledby="verification-heading">
          <div>
            <h2 id="verification-heading">验证邮箱后再创建任务</h2>
            <p>
              验证邮件将发送至 {auth.user?.email}。已有任务仍可查看或取消。
            </p>
          </div>
          <button
            className="button primary"
            type="button"
            disabled={verificationSending}
            aria-busy={verificationSending}
            onClick={() => {
              setVerificationSending(true);
              setVerificationNotice(null);
              setVerificationError(null);
              void auth.requestEmailVerification()
                .then(() => setVerificationNotice("验证邮件请求已受理，请检查收件箱。"))
                .catch((error: unknown) => setVerificationError(readableError(error)))
                .finally(() => setVerificationSending(false));
            }}
          >
            {verificationSending ? "正在发送…" : "发送验证邮件"}
          </button>
          {verificationNotice ? <div className="form-notice success" role="status">{verificationNotice}</div> : null}
          {verificationError ? <div className="form-notice error" role="alert">{verificationError}</div> : null}
        </section>
      ) : null}

      <section className="workspace-grid">
        <article className="workspace-card upload-card">
          <h2 data-route-reveal="lead">创建任务</h2>
          <RoutePicker value={routes} onChange={setRoutes} disabled={busy} />
          <label className={`file-picker${busy || !emailVerified ? " disabled" : ""}`} htmlFor="reconstruction-images">
            <span id="workspace-image-action">{emailVerified ? "选择照片" : "验证邮箱后可选择照片"}</span>
            <WorkbenchIcon kind="add" />
            <small id="workspace-image-requirements">
              同场景多视角照片，可分批添加。<br />
              JPEG / PNG，<span>3–300 张</span>，<span>单张 ≤ 25 MB</span>，<span>合计 ≤ 1 GiB</span>
            </small>
          </label>
          <input
            className="visually-hidden"
            id="reconstruction-images"
            aria-labelledby="workspace-image-action"
            aria-describedby="workspace-image-requirements"
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            multiple
            disabled={busy || !emailVerified}
            onChange={selectFiles}
          />

          {files.length > 0 && !uploadFiles.isPending ? (
            <div className="selection-summary" aria-live="polite">
              <strong>待上传 {files.length} 张</strong>
              <span>合计 {formatBytes(totalBytes)}</span>
              <PhotoSelection
                files={files}
                disabled={busy}
                onRemove={(index) => setFiles((current) => current.filter((_, i) => i !== index))}
              />
            </div>
          ) : null}

          {uploadSession ? (
            <div className="server-upload" aria-live="polite">
              <div>
                <strong>服务端已验证 {uploadSession.image_count} 张</strong>
                <span>{formatBytes(uploadSession.total_bytes)}</span>
              </div>
              {uploadSession.images.length > 0 && (
                <ul>
                  {uploadSession.images.map((image) => (
                    <li key={image.id}>
                      <span>
                        <strong>{image.original_name}</strong>
                        <small>
                          {image.width}×{image.height} · {formatBytes(image.size_bytes)}
                        </small>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`删除 ${image.original_name}`}
                        onClick={() => deleteImage.mutate(image.id)}
                      >
                        删除
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {selectionError ? (
            <div className="form-notice error" role="alert">
              {selectionError}
            </div>
          ) : null}
          {operationError ? (
            <div className="form-notice error" role="alert">
              {readableError(operationError)}
            </div>
          ) : null}
          {operationNotice ? (
            <div className="form-notice success" role="status">
              {operationNotice}
            </div>
          ) : null}
          {latestJob && submittedRoutes && (
            <div
              className={`form-notice submission-receipt ${latestJob.execution_mode === "real" ? "success" : "error"}`}
              role={latestJob.execution_mode === "real" ? "status" : "alert"}
            >
              <span>
                {latestJob.execution_mode !== "real"
                  ? "服务端返回了模拟任务，未启动真实重建。请先核对任务详情。"
                  : latestJob.status === "queued"
                    ? `照片已锁定，${MODE_LABELS[submittedRoutes.task_mode]}已进入真实重建队列（${submittedRoutes.branches.length} 条路线）。`
                    : `照片已锁定，真实重建任务当前状态为“${statusLabels[latestJob.status] ?? latestJob.status}”。`}
              </span>
              <Link className="text-link" to={`/workspace/jobs/${latestJob.job_id}`}>查看任务进度</Link>
            </div>
          )}

          {uploadFiles.isPending ? (
            <div className="upload-progress" aria-live="polite">
              <div><span>上传并校验</span><strong>{uploadedCount}/{batchTotal}</strong></div>
              <progress aria-label="上传并校验" max={100} value={progress}>{progress}%</progress>
            </div>
          ) : null}

          {!latestJob && (
            <p className="reconstruction-note" id="reconstruction-note" aria-live="polite">
              {canSubmit
                ? `提交后将锁定 ${uploadSession.image_count} 张照片，按所选的 ${routes.branches.length} 条路线进行 GPU 重建。`
                : "上传只保存并校验照片。提交真实重建后，任务将排队使用 GPU。"}
            </p>
          )}
          <div className="upload-actions">
            <button
              className="button secondary"
              type="button"
              disabled={!canUpload}
              aria-busy={uploadFiles.isPending}
              onClick={() => uploadFiles.mutate(files)}
            >
              <WorkbenchIcon kind="upload" />
              {uploadFiles.isPending ? "正在上传…" : "上传所选图片"}
            </button>
            <button
              className="button primary"
              type="button"
              disabled={!canSubmit}
              aria-busy={submitDraft.isPending}
              aria-describedby={latestJob ? undefined : "reconstruction-note"}
              onClick={() => {
                if (canSubmit) submitDraft.mutate({ uploadId: uploadSession.upload_id, selection: routes });
              }}
            >
              {submitDraft.isPending ? "正在提交…" : "提交真实重建"}
              <WorkbenchIcon kind="next" />
            </button>
            {uploadSession ? (
              <button
                className="button danger"
                type="button"
                aria-busy={cancelDraft.isPending}
                disabled={
                  cancelDraft.isPending ||
                  deleteImage.isPending ||
                  submitDraft.isPending
                }
                onClick={() => {
                  const confirmed = window.confirm(
                    "取消后将删除本次尚未提交的全部图片，是否继续？",
                  );
                  if (confirmed) cancelDraft.mutate(uploadSession.upload_id);
                }}
              >
                {cancelDraft.isPending ? "正在取消…" : "取消并删除未提交图片"}
              </button>
            ) : null}
          </div>
          {uploadSession && uploadSession.image_count < 3 ? (
            <p className="upload-hint">还需至少 {3 - uploadSession.image_count} 张有效图片才能提交。</p>
          ) : null}
          {uploadSession && files.length > 0 && !busy ? (
            <p className="upload-hint">还有 {files.length} 张待上传。请先上传或移除这些照片，再锁定任务。</p>
          ) : null}
          {!hasSubmissionQuota ? (
            <p className="upload-hint">当前剩余配额不足以预留一个重建任务。</p>
          ) : null}
          <p className="privacy-note">上传会保留照片的 EXIF 元数据，其中可能包含位置。</p>
        </article>

        <article className="workspace-card recent-jobs">
          <div className="jobs-heading">
            <h2 data-route-reveal="detail">最近任务</h2>
            <button
              type="button"
              onClick={() => void jobs.refetch()}
              disabled={jobs.isFetching}
              aria-busy={jobs.isFetching}
            >
              <WorkbenchIcon kind="refresh" />
              刷新
            </button>
          </div>
          {jobs.isError && <div className="form-notice error" role="alert">{readableError(jobs.error)}</div>}
          {shownJobs.length > 0 ? (
            <div className="job-list">
              {shownJobs.map((job) => (
                <article key={job.job_id} data-status={job.status}>
                  <div>
                    <strong title={job.job_id}>{job.job_id}</strong>
                    <span>{new Date(job.created_at).toLocaleString("zh-CN")}</span>
                  </div>
                  <div className="job-status">
                    <span>{job.execution_mode === "simulated" ? "模拟" : "真实"}</span>
                    <strong aria-live={job.job_id === latestJob?.job_id ? "polite" : undefined}>
                      {statusLabels[job.status] ?? job.status}
                    </strong>
                    <small>{job.progress}%</small>
                    <Link to={`/workspace/jobs/${job.job_id}`} aria-label={`查看详情 ${job.job_id}`}>
                      查看详情 <WorkbenchIcon kind="next" />
                    </Link>
                  </div>
                  <progress aria-label={`任务 ${job.job_id} 进度`} max={100} value={job.progress} />
                </article>
              ))}
            </div>
          ) : (
            !jobs.isError && <p className="empty-state">{jobs.isLoading ? "正在读取任务…" : "暂无任务。"}</p>
          )}
        </article>
      </section>
    </main>
  );
}
