from __future__ import annotations

import copy
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from backend.evaluation import RealEvaluator
from backend.re3d_adapter.contracts import load_json_contract
from backend.re3d_adapter.errors import (
    IntegrityError,
    PipelineCancelled,
    PipelineTimedOut,
)
from backend.re3d_adapter.io import atomic_write_json, sha256_file
from backend.re3d_adapter.process import run_managed_process
from backend.re3d_adapter.real import (
    RealDryRunRunner,
    RealPipelineRunner,
    _git_value,
    build_re3d_environment,
    map_re3d_step,
    parse_dry_run_steps,
    parse_re3d_step_line,
    verify_re3d_installation,
)
from tests.unit.test_worker_simulation import create_task


FAKE_STEPS = (
    "00-prepare-input",
    "01-colmap",
    "10-c-interface",
    "13-c-texture",
    "20-a-mapanything",
    "21-a-scale-calibration",
    "22-a-crossview-v4",
    "23-a-export-dmap",
    "25-a-reconstruct",
    "26-a-texture",
    "30-b-mvsanywhere",
    "31-b-scale-calibration",
    "32-b-crossview-v2",
    "33-b-export-dmap",
    "35-b-reconstruct",
    "36-b-texture",
)


def make_real_request(layout: Path, request: dict) -> dict:
    real_request = copy.deepcopy(request)
    real_request["execution_mode"] = "real"
    atomic_write_json(layout, real_request)
    return real_request


def create_fake_drivers(root: Path) -> Path:
    script = root / "scripts" / "run_pipeline.py"
    script.parent.mkdir(parents=True)
    # The local driver delegates to the same fake stages, including the
    # supervised child-process fixture installed by the disk guard tests.
    script.with_name("run_local_pipeline.py").write_text(
        "import runpy, sys\nfrom pathlib import Path\n"
        "assert '--config' not in sys.argv\n"
        "runpy.run_path(str(Path(__file__).with_name('run_pipeline.py')))\n",
        encoding="utf-8",
    )
    return script


def create_fake_re3d(root: Path) -> None:
    script = create_fake_drivers(root)
    lines = repr(list(FAKE_STEPS))
    script.write_text(
        f"for name in {lines}:\n    print(f'[run] {{name}}')\n",
        encoding="utf-8",
    )


def create_fake_real_re3d(root: Path, *, slow: bool = False) -> None:
    script = create_fake_drivers(root)
    if slow:
        script.write_text(
            "import time\n"
            "print('[run] 00-prepare-input', flush=True)\n"
            "time.sleep(30)\n",
            encoding="utf-8",
        )
        return
    steps = repr(list(FAKE_STEPS) + ["90-validate"])
    script.write_text(
        "import argparse, json\n"
        "from pathlib import Path\n"
        "parser = argparse.ArgumentParser()\n"
        "parser.add_argument('--work-dir', type=Path, required=True)\n"
        "parser.add_argument('--output-dir', type=Path, required=True)\n"
        "args, _ = parser.parse_known_args()\n"
        f"for name in {steps}:\n"
        "    print(f'[run] {name}', flush=True)\n"
        "sfm = args.work_dir / 'shared' / 'colmap'\n"
        "sfm.mkdir(parents=True, exist_ok=True)\n"
        "(sfm / 'reconstruction_metrics.json').write_text(json.dumps({\n"
        "    'registered_images': 3, 'mean_reprojection_error_px': 0.8\n"
        "}), encoding='utf-8')\n"
        "for folder in ('a_mapanything/depth-v4', 'b_mvsanywhere/depth-v2'):\n"
        "    target = args.work_dir / 'branches' / folder\n"
        "    target.mkdir(parents=True, exist_ok=True)\n"
        "    (target / 'consistency_manifest.json').write_text(\n"
        "        json.dumps({'retained_valid_fraction': 0.75}), encoding='utf-8')\n"
        "validation = {'all_passed': True, 'branches': {}}\n"
        "for branch in ('A-v4', 'B-v2', 'C'):\n"
        "    target = args.output_dir / branch\n"
        "    target.mkdir(parents=True, exist_ok=True)\n"
        "    (target / 'mesh.glb').write_bytes(b'glTF-real')\n"
        "    (target / 'mesh.obj').write_text('v 0 0 0\\nf 1 1 1\\n', encoding='utf-8')\n"
        "    (target / 'mesh.mtl').write_text('map_Kd texture.jpg\\n', encoding='utf-8')\n"
        "    (target / 'texture.jpg').write_bytes(b'jpeg-real')\n"
        "    validation['branches'][branch] = {\n"
        "        'status': 'pass', 'errors': [], 'glb_vertices': 12, 'glb_faces': 4\n"
        "    }\n"
        "args.output_dir.mkdir(parents=True, exist_ok=True)\n"
        "(args.output_dir / 'validation.json').write_text(\n"
        "    json.dumps(validation), encoding='utf-8')\n",
        encoding="utf-8",
    )


class RealAdapterTests(unittest.TestCase):
    def test_git_identity_check_trusts_only_configured_re3d_root(self) -> None:
        re3d_root = Path("D:/configured/Re3D")
        with patch("backend.re3d_adapter.real.subprocess.run") as run:
            run.return_value.returncode = 0
            run.return_value.stdout = "abc123\n"

            self.assertEqual(_git_value(re3d_root, "rev-parse", "HEAD"), "abc123")

        command = run.call_args.args[0]
        self.assertEqual(
            command,
            [
                "git",
                "-c",
                f"safe.directory={re3d_root}",
                "-C",
                str(re3d_root),
                "rev-parse",
                "HEAD",
            ],
        )

    def test_maps_re3d_steps_to_platform_stages(self) -> None:
        self.assertEqual(map_re3d_step("00-prepare-input"), ("preparing", "shared"))
        self.assertEqual(map_re3d_step("11-c-densify"), ("c_geometry", "C"))
        self.assertEqual(map_re3d_step("24a-a-verify-handoff"), ("a_fusion", "A-v4"))
        self.assertEqual(map_re3d_step("36-b-normalize"), ("b_texturing", "B-v2"))

    def test_verified_export_preflight_does_not_advance_queue_twice(self) -> None:
        observed = []
        for label in ("A-v4", "B-v2", "C", "DA3-Large-1.1"):
            name = f"preflight-{label}-normalize"
            line = f"[verified-skip] {name}: D:/output/{label}/artifact_manifest.json"
            self.assertEqual(parse_re3d_step_line(line), {
                "action": "skip", "re3d_step": name, "platform_stage": "preparing", "branch": label,
            })
            RealPipelineRunner._handle_line(line, observed.append, [label])
        self.assertEqual(observed, [])
        RealPipelineRunner._handle_line("[verified-skip] 13-c-normalize: marker", observed.append, ["C"])
        self.assertEqual([item["platform_stage"] for item in observed], ["c_texturing"])
        with self.assertRaises(IntegrityError):
            parse_re3d_step_line("[verified-skip] preflight-unknown-normalize: marker")

    def test_local_entry_is_mandatory_and_does_not_relax_installation_checks(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            script = create_fake_drivers(root)
            config = root / "configs/pipeline.json"
            atomic_write_json(config, {})
            atomic_write_json(config.with_name("paths.local.json"), {})
            pin = {"commit": "a" * 40, "tag": "re3d-pipeline-v1.2.0", "config_sha256": sha256_file(config)}
            for head, tag, status in [
                ("b" * 40, pin["commit"], ""),
                (pin["commit"], "b" * 40, ""),
                (pin["commit"], pin["commit"], " M scripts/run_local_pipeline.py"),
            ]:
                with patch("backend.re3d_adapter.real._git_value", side_effect=[head, tag, status]):
                    with self.assertRaises(IntegrityError):
                        verify_re3d_installation(root, pin)
            script.with_name("run_local_pipeline.py").unlink()
            with self.assertRaisesRegex(IntegrityError, "missing required"):
                verify_re3d_installation(root, pin)

    def test_real_process_environment_excludes_platform_credentials(self) -> None:
        environment = build_re3d_environment(
            {
                "PATH": "safe-path",
                "SYSTEMROOT": "safe-system-root",
                "CUDA_VISIBLE_DEVICES": "0",
                "RE3D_MAP_PYTHON": "map-python",
                "DATABASE_URL": "postgresql://secret",
                "JWT_SECRET": "secret",
                "SMTP_PASSWORD": "secret",
            }
        )
        self.assertEqual(environment["PATH"], "safe-path")
        self.assertEqual(environment["CUDA_VISIBLE_DEVICES"], "0")
        self.assertEqual(environment["RE3D_MAP_PYTHON"], "map-python")
        self.assertNotIn("DATABASE_URL", environment)
        self.assertNotIn("JWT_SECRET", environment)
        self.assertNotIn("SMTP_PASSWORD", environment)

    def test_parses_all_three_branches_from_dry_run_output(self) -> None:
        stdout = "\n".join(f"[run] {name}" for name in FAKE_STEPS)
        steps = parse_dry_run_steps(stdout)
        self.assertEqual(len(steps), len(FAKE_STEPS))
        self.assertEqual({step["branch"] for step in steps}, {"shared", "A-v4", "B-v2", "C"})
        self.assertEqual(
            [step["sequence"] for step in steps],
            list(range(1, len(steps) + 1)),
        )

        self.assertEqual(
            parse_re3d_step_line("[skip] 24a-a-verify-handoff: marker"),
            {
                "action": "skip",
                "re3d_step": "24a-a-verify-handoff",
                "platform_stage": "a_fusion",
                "branch": "A-v4",
            },
        )

    def test_selected_da3_routes_use_shared_templates_and_require_selected_outputs(self) -> None:
        stdout = "\n".join(f"[run] {name}" for name in (
            "01-colmap", "10-c-interface", "11-c-densify", "40-da3-inference",
            "44-da3-fuse", "46-da3-texture", "90-da3-validate",
        ))
        steps = parse_dry_run_steps(stdout, ["DA3-Large-1.1"])
        self.assertEqual({item["branch"] for item in steps}, {"shared", "DA3-Large-1.1"})
        self.assertEqual(parse_re3d_step_line("[verified-skip] 44a-da3-verify-handoff"), {
            "action": "skip", "re3d_step": "44a-da3-verify-handoff",
            "platform_stage": "da3_fusion", "branch": "DA3-Large-1.1",
        })
        with self.assertRaises(IntegrityError):
            parse_dry_run_steps(stdout, ["A-v4", "DA3-Large-1.1"])
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            layout, request = create_task(base)
            runner = RealPipelineRunner(layout, re3d_root=base / "core", driver_python=Path(sys.executable))
            for branches, ids, driver in [
                (["B-v2"], "b", "run_local_pipeline.py"),
                (["DA3-Large-1.1"], "da3", "shared_da3_driver.py"),
                (["A-v4", "B-v2", "C", "DA3-Large-1.1"], "a,b,c,da3", "shared_da3_driver.py"),
            ]:
                command = runner.build_command({**request, "branches": branches})
                self.assertEqual(Path(command[1]).name, driver)
                self.assertEqual(command[command.index("--branches") + 1], ids)
                self.assertEqual("--local-pipeline" in command, "da3" in ids)
                self.assertEqual("--config" in command, "da3" in ids)
                legacy = {**request["pipeline"], "tag": "re3d-pipeline-v1.1.3",
                          "commit": "e517a161b4c0895f8be4258fb339272e4f99e1d6"}
                old = runner.build_command({**request, "pipeline": legacy, "branches": branches})
                self.assertEqual(Path(old[1]).name, "shared_da3_driver.py" if "da3" in ids else "run_pipeline.py")
                self.assertIn("--config", old)
                self.assertNotIn("--local-pipeline", old)

    @unittest.skipUnless(os.environ.get("RE3D_RUN_LOCAL_PIPELINE_TESTS") == "1",
                         "Optional sibling Re3D command planning only")
    def test_native_plans_preserve_branch_seam_policies_and_shared_stages(self) -> None:
        core = Path(__file__).resolve().parents[3] / "Re3D"
        if not (core / "configs/paths.local.json").is_file():
            self.skipTest("No local Re3D installation")
        with tempfile.TemporaryDirectory() as temporary:
            layout, request = create_task(Path(temporary))
            atomic_write_json(layout.resolve("runtime/work/input/input-manifest.json"),
                              {"uniform_size": [1024, 768]})
            runner = RealDryRunRunner(layout, re3d_root=core, driver_python=Path(sys.executable))
            routes = ["A-v4", "B-v2", "C", "DA3-Large-1.1"]
            for selected in (routes[:3], routes, routes[3:], ["B-v2", routes[3]]):
                with self.subTest(selected=selected):
                    command = runner.build_command({**request, "branches": selected})
                    plan = subprocess.run(
                        [command[0], "-B", *command[1:]], cwd=core, capture_output=True,
                        text=True, encoding="utf-8", timeout=30, env=build_re3d_environment(),
                    )
                    self.assertEqual(plan.returncode, 0, plan.stderr)
                    steps = parse_dry_run_steps(plan.stdout, selected)
                    self.assertEqual(sum(s["re3d_step"] == "11-c-densify" for s in steps), 1)
                    lines = plan.stdout.splitlines()
                    for label, stage in zip(routes, ("26-a", "36-b", "13-c", "46-da3")):
                        texture = f"[run] {stage}-texture"
                        if label not in selected:
                            self.assertNotIn(texture, lines)
                            continue
                        args = lines[lines.index(texture) + 1]
                        self.assertIn("--global-seam-leveling 0", args)
                        self.assertIn(f"--local-seam-leveling {int(label in ('B-v2', 'C'))}", args)
                    if routes[3] in selected:
                        self.assertEqual(steps[-1]["re3d_step"], "90-da3-validate")
                        self.assertIn("--branches " + " ".join(selected) + " --report", plan.stdout)

    def test_builds_isolated_command_and_writes_dry_run_report(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            layout, request = create_task(base)
            request = make_real_request(layout.request_path, request)
            fake_re3d = base / "Re3D"
            create_fake_re3d(fake_re3d)
            runner = RealDryRunRunner(
                layout,
                re3d_root=fake_re3d,
                driver_python=Path(sys.executable),
                installation_verifier=lambda _root, _pipeline: None,
            )

            command = runner.build_command(request)
            self.assertIn(str(layout.resolve("runtime/work")), command)
            self.assertIn(str(layout.resolve("runtime/logs")), command)
            self.assertIn(str(layout.resolve("output")), command)
            self.assertEqual(command[-1], "--dry-run")

            outcome = runner.run()
            self.assertEqual(outcome.report["status"], "pass")
            self.assertEqual(outcome.report["operation"], "real_pipeline_dry_run")
            self.assertEqual(outcome.report["command_contract"]["script"], "scripts/run_local_pipeline.py")
            self.assertEqual(outcome.report["step_count"], len(FAKE_STEPS))
            self.assertTrue(outcome.report_path.is_file())
            self.assertTrue(runner.log_path.is_file())
            serialized = outcome.report_path.read_text(encoding="utf-8")
            self.assertNotIn(str(layout.root), serialized)
            self.assertNotIn(str(fake_re3d), serialized)

    def test_real_pipeline_collects_artifacts_and_writes_evaluation(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            layout, request = create_task(base)
            request = make_real_request(layout.request_path, request)
            fake_re3d = base / "Re3D"
            create_fake_real_re3d(fake_re3d)
            observed_steps: list[dict[str, str]] = []
            runner = RealPipelineRunner(
                layout,
                re3d_root=fake_re3d,
                driver_python=Path(sys.executable),
                installation_verifier=lambda _root, _pipeline: None,
            )

            outcome = runner.run(
                on_step=observed_steps.append,
                poll_seconds=0.01,
            )

            self.assertFalse(outcome.reused)
            result = load_json_contract(outcome.result_path, "pipeline-result")
            self.assertEqual(result["execution_mode"], "real")
            self.assertEqual(result["input_summary"]["registered_images"], 3)
            self.assertEqual(len(observed_steps), len(FAKE_STEPS) + 1)
            for branch in ("A-v4", "B-v2", "C"):
                self.assertEqual(len(result["branches"][branch]["artifacts"]), 4)
                self.assertEqual(result["branches"][branch]["metrics"]["faces"], 4)

            evaluation = RealEvaluator(layout).run()
            self.assertEqual(evaluation.report["overall"]["status"], "pass")
            self.assertIsNone(evaluation.report["overall"]["score"])
            self.assertEqual(evaluation.report["branches"]["C"]["status"], "pass")

            repeated = runner.run(poll_seconds=0.01)
            self.assertTrue(repeated.reused)
            self.assertTrue(RealEvaluator(layout).run().reused)

            # The result and its evaluation hash still match each other.
            request["pipeline"].update(
                tag="re3d-pipeline-v1.1.3",
                commit="e517a161b4c0895f8be4258fb339272e4f99e1d6",
            )
            atomic_write_json(layout.request_path, request)
            with self.assertRaisesRegex(IntegrityError, "existing real result identity"):
                runner.run(poll_seconds=0.01)
            with self.assertRaisesRegex(IntegrityError, "real evaluation input identity"):
                RealEvaluator(layout).run()

    def test_real_pipeline_rejects_mismatched_recovered_result(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            layout, request = create_task(base)
            make_real_request(layout.request_path, request)
            fake_re3d = base / "Re3D"
            create_fake_real_re3d(fake_re3d)
            runner = RealPipelineRunner(
                layout,
                re3d_root=fake_re3d,
                driver_python=Path(sys.executable),
                installation_verifier=lambda _root, _pipeline: None,
            )
            runner.run(poll_seconds=0.01)
            result = load_json_contract(layout.result_path, "pipeline-result")
            result["input_summary"]["manifest_sha256"] = "f" * 64
            atomic_write_json(layout.result_path, result)

            with self.assertRaisesRegex(
                IntegrityError,
                "existing real result identity does not match request",
            ):
                runner.run(poll_seconds=0.01)

    def test_real_pipeline_cancellation_terminates_managed_process(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            layout, request = create_task(base)
            make_real_request(layout.request_path, request)
            fake_re3d = base / "Re3D"
            create_fake_real_re3d(fake_re3d, slow=True)
            runner = RealPipelineRunner(
                layout,
                re3d_root=fake_re3d,
                driver_python=Path(sys.executable),
                installation_verifier=lambda _root, _pipeline: None,
            )
            checks = 0

            def cancel_requested() -> bool:
                nonlocal checks
                checks += 1
                return checks >= 3

            started = time.monotonic()
            with self.assertRaises(PipelineCancelled):
                runner.run(
                    cancel_requested=cancel_requested,
                    poll_seconds=0.05,
                )
            self.assertLess(time.monotonic() - started, 5)
            self.assertFalse(layout.result_path.exists())
            self.assertIn(
                "managed Re3D process started",
                runner.log_path.read_text(encoding="utf-8"),
            )

    def test_real_pipeline_timeout_terminates_managed_process(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            base = Path(temporary)
            log_path = base / "timeout.log"

            started = time.monotonic()
            with self.assertRaises(PipelineTimedOut):
                run_managed_process(
                    [sys.executable, "-c", "import time; time.sleep(30)"],
                    cwd=base,
                    log_path=log_path,
                    timeout_seconds=1,
                    poll_seconds=0.05,
                )
            self.assertLess(time.monotonic() - started, 5)
            self.assertTrue(log_path.is_file())


if __name__ == "__main__":
    unittest.main()
