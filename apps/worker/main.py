from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

from backend.branches import BRANCHES
from backend.db.errors import SchedulerError
from backend.db.queue import JobQueue
from backend.db.runtime import (
    DatabaseSettings,
    SchedulerSettings,
    create_database_engine,
    create_session_factory,
)
from backend.jobs import (
    FailedJobCleanupSettings,
    FailedJobStorageCleaner,
    SuccessRetentionRunner,
    SuccessRetentionSettings,
)
from backend.monitoring import ResourceMonitorSettings
from backend.re3d_adapter import (
    AdapterError,
    RealDryRunRunner,
    SimulatedCrash,
    SimulationRunner,
    TaskLayout,
)
from backend.re3d_adapter.settings import Re3DSettings, WorkerSettings
from backend.uploads import UploadService, UploadSettings
from backend.worker import (
    QueuedRealWorker,
    QueuedSimulationWorker,
    check_worker_runtime_preflight,
)


class RealQueueWorker(Protocol):
    def run_once(self): ...


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Re3D Platform development worker")
    subparsers = parser.add_subparsers(dest="command", required=True)
    simulate = subparsers.add_parser(
        "simulate", description="Simulate the branches selected in the task request"
    )
    simulate.add_argument("--job-id", required=True)
    simulate.add_argument("--data-root")
    simulate.add_argument("--worker-id")
    simulate.add_argument(
        "--crash-after-branch",
        choices=BRANCHES,
        help="Development-only recovery test hook",
    )
    real_dry_run = subparsers.add_parser(
        "real-dry-run",
        description="Validate the installed Re3D baseline and preview all commands",
    )
    real_dry_run.add_argument("--job-id", required=True)
    real_dry_run.add_argument("--data-root")
    real_dry_run.add_argument("--worker-id")
    real_dry_run.add_argument("--re3d-root")
    real_dry_run.add_argument("--driver-python")
    queued = subparsers.add_parser(
        "run-queued-once",
        description="Claim and execute at most one simulated PostgreSQL job",
    )
    queued.add_argument("--data-root")
    queued.add_argument("--worker-id")
    queued.add_argument("--database-url")
    queued.add_argument("--resource-key")
    queued.add_argument("--lease-seconds", type=int)
    queued.add_argument("--heartbeat-seconds", type=int)
    queued_real = subparsers.add_parser(
        "run-real-queued-once",
        description="Claim and supervise at most one real PostgreSQL Re3D job",
    )
    queued_real.add_argument("--data-root")
    queued_real.add_argument("--worker-id")
    queued_real.add_argument("--database-url")
    queued_real.add_argument("--resource-key")
    queued_real.add_argument("--lease-seconds", type=int)
    queued_real.add_argument("--heartbeat-seconds", type=int)
    queued_real.add_argument("--re3d-root")
    queued_real.add_argument("--driver-python")
    queued_real_loop = subparsers.add_parser(
        "run-real-queued-loop",
        description="Continuously claim and supervise real PostgreSQL Re3D jobs",
    )
    queued_real_loop.add_argument("--data-root")
    queued_real_loop.add_argument("--worker-id")
    queued_real_loop.add_argument("--database-url")
    queued_real_loop.add_argument("--resource-key")
    queued_real_loop.add_argument("--lease-seconds", type=int)
    queued_real_loop.add_argument("--heartbeat-seconds", type=int)
    queued_real_loop.add_argument("--re3d-root")
    queued_real_loop.add_argument("--driver-python")
    queued_real_loop.add_argument("--poll-seconds", type=float)
    cleanup = subparsers.add_parser(
        "cleanup-stale-uploads",
        description="Cancel stale uploads and remove their task directories",
    )
    cleanup.add_argument("--data-root")
    cleanup.add_argument("--database-url")
    cleanup.add_argument("--stale-after-hours", type=int)
    cleanup.add_argument("--limit", type=int)
    cleanup_jobs = subparsers.add_parser(
        "cleanup-failed-job-storage",
        description=(
            "Remove failed/cancelled task directories while retaining database audit"
        ),
    )
    cleanup_jobs.add_argument("--data-root")
    cleanup_jobs.add_argument("--database-url")
    cleanup_jobs.add_argument("--grace-minutes", type=int)
    cleanup_jobs.add_argument("--limit", type=int)
    cleanup_success = subparsers.add_parser(
        "cleanup-success-job-storage",
        description=(
            "Dry-run or execute tiered retention for successful task storage"
        ),
    )
    cleanup_success.add_argument("--data-root")
    cleanup_success.add_argument("--database-url")
    cleanup_success.add_argument(
        "--env-file",
        help="Load process environment from a local file without echoing secrets",
    )
    cleanup_success.add_argument(
        "--trigger",
        choices=["manual", "scheduled"],
        default="manual",
        help="Audit source for this run (default: manual)",
    )
    cleanup_success.add_argument(
        "--execute",
        action="store_true",
        help="Delete configured tiers; omission is a read-only dry-run",
    )
    cleanup_success.add_argument(
        "--confirm-delete",
        action="store_true",
        help="Required with --execute after backup and dry-run review",
    )
    cleanup_success.add_argument("--limit", type=int)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        env_file = getattr(args, "env_file", None)
        if env_file is not None:
            _load_environment_file(env_file)
        settings = WorkerSettings.from_environment(
            data_root=args.data_root,
            worker_id=getattr(args, "worker_id", None),
        )
        if args.command == "simulate":
            layout = TaskLayout.from_data_root(settings.data_root, args.job_id)
            outcome = SimulationRunner(layout, worker_id=settings.worker_id).run(
                crash_after_branch=args.crash_after_branch
            )
            response = {
                "job_id": outcome.result["job_id"],
                "status": outcome.result["status"],
                "execution_mode": outcome.result["execution_mode"],
                "reused": outcome.reused,
                "result": str(outcome.result_path),
            }
        elif args.command == "real-dry-run":
            layout = TaskLayout.from_data_root(settings.data_root, args.job_id)
            re3d = Re3DSettings.from_environment(
                root=args.re3d_root,
                driver_python=args.driver_python,
            )
            outcome = RealDryRunRunner(
                layout,
                re3d_root=re3d.root,
                driver_python=re3d.driver_python,
            ).run()
            response = {
                "job_id": outcome.report["job_id"],
                "status": outcome.report["status"],
                "execution_mode": "real",
                "operation": outcome.report["operation"],
                "step_count": outcome.report["step_count"],
                "report": str(outcome.report_path),
            }
        elif args.command == "cleanup-stale-uploads":
            database = DatabaseSettings.from_environment(args.database_url)
            engine = create_database_engine(database)
            try:
                sessions = create_session_factory(engine)
                uploads = UploadService(
                    sessions,
                    JobQueue(sessions),
                    data_root=settings.data_root,
                    settings=UploadSettings.from_environment(),
                )
                response = {
                    "operation": "cleanup-stale-uploads",
                    **uploads.cleanup_stale(
                        stale_after_hours=args.stale_after_hours,
                        limit=args.limit,
                    ),
                }
            finally:
                engine.dispose()
        elif args.command == "cleanup-failed-job-storage":
            database = DatabaseSettings.from_environment(args.database_url)
            engine = create_database_engine(database)
            try:
                cleaner = FailedJobStorageCleaner(
                    create_session_factory(engine),
                    data_root=settings.data_root,
                    settings=FailedJobCleanupSettings.from_environment(),
                )
                response = {
                    "operation": "cleanup-failed-job-storage",
                    **cleaner.cleanup_terminal_jobs(
                        grace_minutes=args.grace_minutes,
                        limit=args.limit,
                    ),
                }
            finally:
                engine.dispose()
        elif args.command == "cleanup-success-job-storage":
            if args.execute != args.confirm_delete:
                raise ValueError(
                    "--execute and --confirm-delete must be supplied together"
                )
            database = DatabaseSettings.from_environment(args.database_url)
            engine = create_database_engine(database)
            try:
                runner = SuccessRetentionRunner(
                    create_session_factory(engine),
                    data_root=settings.data_root,
                    settings=SuccessRetentionSettings.from_environment(),
                )
                response = {
                    "operation": "cleanup-success-job-storage",
                    **runner.run(
                        execute=args.execute,
                        trigger=args.trigger,
                        limit=args.limit,
                    ),
                }
            finally:
                engine.dispose()
        elif args.command in {
            "run-queued-once",
            "run-real-queued-once",
            "run-real-queued-loop",
        }:
            database = DatabaseSettings.from_environment(args.database_url)
            scheduler = SchedulerSettings.from_environment(
                resource_key=args.resource_key,
                lease_seconds=args.lease_seconds,
                heartbeat_seconds=args.heartbeat_seconds,
            )
            engine = create_database_engine(database)
            try:
                sessions = create_session_factory(engine)
                queue = JobQueue(sessions)
                if args.command in {"run-real-queued-once", "run-real-queued-loop"}:
                    re3d = Re3DSettings.from_environment(
                        root=args.re3d_root,
                        driver_python=args.driver_python,
                    )
                    if args.command == "run-real-queued-loop":
                        monitor_settings = ResourceMonitorSettings.from_environment()
                        preflight = check_worker_runtime_preflight(
                            data_root=settings.data_root,
                            re3d_root=re3d.root,
                            driver_python=re3d.driver_python,
                            resource_key=scheduler.resource_key,
                            nvidia_smi_path=monitor_settings.nvidia_smi_path,
                        )
                        print(
                            json.dumps(
                                {
                                    "operation": "worker-runtime-preflight",
                                    **_worker_runtime_evidence(),
                                    **preflight,
                                },
                                ensure_ascii=False,
                            ),
                            flush=True,
                        )
                    worker = QueuedRealWorker(
                        queue,
                        data_root=settings.data_root,
                        re3d_root=re3d.root,
                        driver_python=re3d.driver_python,
                        worker_id=settings.worker_id,
                        resource_key=scheduler.resource_key,
                        lease_seconds=scheduler.lease_seconds,
                        heartbeat_seconds=scheduler.heartbeat_seconds,
                    )
                else:
                    worker = QueuedSimulationWorker(
                        queue,
                        data_root=settings.data_root,
                        worker_id=settings.worker_id,
                        resource_key=scheduler.resource_key,
                        lease_seconds=scheduler.lease_seconds,
                        heartbeat_seconds=scheduler.heartbeat_seconds,
                    )
                if args.command == "run-real-queued-loop":
                    cleanup_settings = FailedJobCleanupSettings.from_environment()
                    retention_settings = SuccessRetentionSettings.from_environment()
                    _run_real_worker_loop(
                        worker,
                        poll_seconds=_worker_poll_seconds(args.poll_seconds),
                        cleanup=FailedJobStorageCleaner(
                            sessions,
                            data_root=settings.data_root,
                            settings=cleanup_settings,
                        ),
                        cleanup_interval_seconds=cleanup_settings.interval_seconds,
                        success_retention=(
                            SuccessRetentionRunner(
                                sessions,
                                data_root=settings.data_root,
                                settings=retention_settings,
                            )
                            if retention_settings.scheduled_dry_run_enabled
                            else None
                        ),
                        retention_interval_seconds=(
                            retention_settings.scheduled_dry_run_interval_seconds
                        ),
                    )
                    return 0
                outcome = worker.run_once()
            finally:
                engine.dispose()
            response = {
                "claimed": outcome.claimed,
                "job_id": outcome.job_id,
                "status": outcome.status,
                "recovered": outcome.recovered,
            }
        else:
            raise ValueError(f"unsupported worker command: {args.command}")
    except SimulatedCrash as exc:
        print(str(exc), file=sys.stderr)
        return 75
    except AdapterError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except (SchedulerError, ValueError) as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130
    print(
        json.dumps(
            response,
            ensure_ascii=False,
        )
    )
    return 0


def _run_real_worker_loop(
    worker: RealQueueWorker,
    *,
    poll_seconds: float,
    cleanup: FailedJobStorageCleaner | None = None,
    cleanup_interval_seconds: int = 300,
    success_retention: SuccessRetentionRunner | None = None,
    retention_interval_seconds: int = 86_400,
) -> None:
    print(
        json.dumps(
            {
                "operation": "real-worker-loop",
                "status": "started",
                **_worker_runtime_evidence(),
                "poll_seconds": poll_seconds,
                "success_retention_dry_run_enabled": success_retention is not None,
                "success_retention_interval_seconds": (
                    retention_interval_seconds if success_retention is not None else None
                ),
            }
        ),
        flush=True,
    )
    next_cleanup_at = 0.0
    next_retention_at = 0.0
    while True:
        current = time.monotonic()
        if cleanup is not None and current >= next_cleanup_at:
            cleanup_report = cleanup.cleanup_terminal_jobs()
            print(
                json.dumps(
                    {
                        "operation": "cleanup-failed-job-storage",
                        **cleanup_report,
                    },
                    ensure_ascii=False,
                ),
                flush=True,
            )
            next_cleanup_at = current + cleanup_interval_seconds
        if success_retention is not None and current >= next_retention_at:
            retention_report = success_retention.run(
                execute=False,
                trigger="scheduled",
            )
            print(
                json.dumps(
                    {
                        "operation": "cleanup-success-job-storage",
                        **retention_report,
                    },
                    ensure_ascii=False,
                ),
                flush=True,
            )
            next_retention_at = current + retention_interval_seconds
        outcome = worker.run_once()
        if outcome.claimed:
            print(
                json.dumps(
                    {
                        "claimed": True,
                        "job_id": outcome.job_id,
                        "status": outcome.status,
                        "recovered": outcome.recovered,
                    },
                    ensure_ascii=False,
                ),
                flush=True,
            )
        else:
            time.sleep(poll_seconds)


def _worker_runtime_evidence() -> dict[str, int | str]:
    """Identify a log record as evidence from the currently running worker."""

    return {
        "process_id": os.getpid(),
        "emitted_at_utc": datetime.now(timezone.utc).isoformat(),
    }


def _worker_poll_seconds(configured: float | None) -> float:
    if configured is None:
        raw = os.environ.get("RE3D_WORKER_POLL_SECONDS", "5")
        try:
            configured = float(raw)
        except ValueError as exc:
            raise ValueError("RE3D_WORKER_POLL_SECONDS must be a number") from exc
    if not 0.5 <= configured <= 60:
        raise ValueError("RE3D_WORKER_POLL_SECONDS must be between 0.5 and 60")
    return configured


def _load_environment_file(path: str) -> None:
    env_path = Path(path).expanduser().resolve()
    if not env_path.is_file():
        raise ValueError(f"environment file does not exist: {env_path}")
    for line_number, raw_line in enumerate(
        env_path.read_text(encoding="utf-8-sig").splitlines(),
        start=1,
    ):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        key, separator, value = line.partition("=")
        key = key.strip()
        if not separator or not key.isidentifier():
            raise ValueError(
                f"invalid environment assignment at {env_path.name}:{line_number}"
            )
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'\"', "'"}:
            value = value[1:-1]
        os.environ.setdefault(key, value)


if __name__ == "__main__":
    raise SystemExit(main())
