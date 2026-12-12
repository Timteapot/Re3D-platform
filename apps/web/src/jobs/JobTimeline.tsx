import type { Job } from "./api";
import { statusLabels, TERMINAL_STATUSES } from "./jobStatus";

type TimedJob = Pick<Job, "status" | "created_at" | "queued_at" | "started_at" | "finished_at">;

// Only the job lifecycle has timestamps. Branch stages may overlap or repeat.
export function JobTimeline({ job }: { job: TimedJob }) {
  const ended = TERMINAL_STATUSES.has(job.status);
  const queued = job.status === "queued";
  const current = ended ? 3 : queued ? 1 : 2;
  const label = statusLabels[job.status] ?? job.status;
  const steps = [
    { title: "创建", at: job.created_at },
    { title: queued ? label : "入队", at: job.queued_at },
    { title: "开始执行", at: job.started_at },
    { title: ended ? label : "结束", at: job.finished_at },
  ];
  return (
    <ol className="job-timeline" aria-label="任务时间线" data-status={job.status} data-route-reveal="detail">
      {steps.map(({ title, at }, index) => (
        <li key={index} aria-current={index === current ? "step" : undefined} data-recorded={!!at}>
          <strong>{title}</strong>
          {at ? <time dateTime={at}>{new Date(at).toLocaleString("zh-CN", { hour12: false })}</time>
            : <span>{index > current ? "等待中" : "无记录"}</span>}
        </li>
      ))}
    </ol>
  );
}
