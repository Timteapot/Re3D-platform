"""Run the pinned Re3D baseline and DA3 offline stages in the same task Scene.

The Worker launches this driver only for selections containing DA3. All CLI
directories come from the validated task request. The two RE3D_DA3_*_ROOT
variables are deployment settings and never come from a submitted job.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import os
from pathlib import Path
import sys


LABEL = "DA3-Large-1.1"
LABELS = {"a": "A-v4", "b": "B-v2", "c": "C", "da3": LABEL}
OFFLINE_REVISION = "66f1dfb19d8effedb1952dfe7c170fa4165cafc7"
SOURCE_DIGEST = "275921cd0cd8f5ef17f2f71a20fea280c4c5fff5fef1b33c5a72bdb435b1ae11"
# These four Git blobs define the published DA3 entry, configuration and helpers.
OFFLINE_BLOBS = {
    "scripts/run_da3_offline.py": "02940223d4eb889ff5e04b4fc81455d8bbdf5ff8",
    "scripts/run_depthanything3_batched.py": "2968b87e777fc3ba1584c10bb69374a335c0eba6",
    "scripts/da3_adapter.py": "72f65a0515a2734fab41654d938a9a754038c98b",
    "configs/da3-offline.example.json": "de0ef42d0c3262a4bd936d9db528029d881a6ae3",
}
MODEL_FILES = {
    "model.safetensors": "739905c423cf0d6ccaf9e61a8401d82ba1ac32d7f4d3ee6dca8f92b377633f64",
    "config.json": "744dcaf53859490ed92fc6cb98d68d3daf624b8c54533aaf604bdb53f06321f5",
}


def check_release(root: Path) -> None:
    for name, expected in OFFLINE_BLOBS.items():
        path = root / name
        if not path.is_file():
            raise FileNotFoundError(f"Install the published DA3 entry or set RE3D_DA3_CODE_ROOT: {path}")
        data = path.read_bytes().replace(b"\r\n", b"\n")
        blob = b"blob " + str(len(data)).encode("ascii") + b"\0" + data
        if hashlib.sha1(blob).hexdigest() != expected:
            raise ValueError(f"DA3 code/config differs from {OFFLINE_REVISION}: {name}")


def run(args: argparse.Namespace) -> None:
    core = args.config.resolve().parents[1]
    code = Path(os.environ.get("RE3D_DA3_CODE_ROOT") or core).resolve()
    runtime = Path(os.environ.get("RE3D_DA3_RUNTIME_ROOT") or core).resolve()
    selected = args.branches.split(",")
    if "da3" not in selected or len(set(selected)) != len(selected) or not set(selected) <= LABELS.keys():
        raise ValueError("Expected a unique selection including da3")
    labels = [LABELS[key] for key in selected]
    check_release(code)

    # Resolve all common stages from the verified A/B/C installation, even if
    # the supplemental checkout contains a different version of run_pipeline.
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(core / "scripts"))
    from run_pipeline import read_json
    if args.local_pipeline:
        from run_local_pipeline import LocalPipeline as CorePipeline
    else:
        from run_pipeline import Pipeline as CorePipeline

    spec = importlib.util.spec_from_file_location("run_da3_offline", code / "scripts/run_da3_offline.py")
    offline = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(offline)

    # Put the offline class first so LocalPipeline's super() resolves directly
    # to Pipeline. Its B/C texture policy must never enter DA3's stage journal.
    class SharedScene(offline.DA3OfflinePipeline, CorePipeline):
        def __init__(self):
            CorePipeline.__init__(self, args.scene, args.images, set(selected) - {"da3"},
                                  args.config, args.paths, args.dry_run, args.work_dir,
                                  args.output_dir, args.log_dir)
            self.offline = read_json(code / "configs/da3-offline.example.json")
            self.validate_offline_config()
            self.da3_python = Path(os.environ.get("RE3D_DA3_PYTHON") or runtime / self.offline["da3_python"])
            self.model = runtime / self.offline["model"]
            self.source_dir = runtime / self.offline["source_dir"]
            self.da3_depth = self.branch_root / "da3_large11"
            self.raw = self.da3_depth / "raw"
            self.calibrated = self.da3_depth / "depth-sparse-calibrated"
            self.optimized = self.da3_depth / "depth-crossview"
            self.canonical = self.branch_root / "da3_openmvs_input"
            self.staging = self.branch_root / "da3_openmvs"
            self.stop_after = "complete"
            self.camera_hash = None
            self.base_env.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", PYTHONDONTWRITEBYTECODE="1")

        def script(self, name):
            if name == "run_depthanything3_batched.py":
                return code / "scripts" / name
            return super().script(name)

        def step(self, name, command, marker=None):
            if name == "90-da3-validate":
                # Validate the actual selection in one report; the offline
                # entry ordinarily writes a DA3-only validation.json here.
                command = [self.map_python, self.script("validate_outputs.py"), "--outputs",
                           self.outputs, "--branches", *labels, "--report", marker]
                if args.local_pipeline:
                    # Always recheck the joint report on recovery. A DA3-only
                    # stage receipt cannot attest to the other selected models.
                    return CorePipeline.step(self, name, command, marker)
            if name.startswith("4") or name == "90-da3-validate":
                return offline.DA3OfflinePipeline.step(self, name, command, marker)
            return CorePipeline.step(self, name, command, marker)

        def run_selected(self):
            identity = {"release": OFFLINE_REVISION, "branches": selected}
            if args.local_pipeline:
                identity["driver"] = "run_local_pipeline.py"
            if not self.dry_run:
                if not self.da3_python.is_file():
                    raise FileNotFoundError(f"Missing DA3 interpreter: {self.da3_python}")
                model = offline.model_records(self.model)
                if {name: record["sha256"] for name, record in model.items() if name in MODEL_FILES} != MODEL_FILES:
                    raise ValueError("Local DA3-LARGE-1.1 model files do not match the verified release")
                source_digest = offline.object_hash(offline.source_records(self.source_dir))
                if source_digest != SOURCE_DIGEST:
                    raise ValueError("Local depth-anything-3 code/config differs from the verified release")
                identity.update(model=model, source_digest=source_digest, python=offline.file_record(self.da3_python),
                                config=offline.sha256(args.config), paths=offline.sha256(args.paths))
            self.journal = offline.RunJournal(self.work, self.outputs, self.logs, identity,
                                              resume=True, dry_run=self.dry_run)
            self.journal.bind("platform", identity)
            if args.local_pipeline and not self.dry_run:
                output = self.outputs / LABEL
                if self._existing_normalization(output):
                    self.normalization_step(f"preflight-{LABEL}-normalize",
                                            self.normalization_command(self.staging, output),
                                            output / "artifact_manifest.json")
            # Let the pinned runner perform its own A/B/C recovery checks and
            # scheduling. Its validate hook runs DA3 and one joint validation.
            CorePipeline.run(self)

        def prepare(self):
            self.dimensions = super().prepare()
            return self.dimensions

        def cameras(self):
            self.camera_file = super().cameras()
            return self.camera_file

        def c_geometry(self):
            super().c_geometry()
            if not self.dry_run:
                self.camera_hash = offline.sha256(self.camera_file)
                dmaps = sorted(self.c_openmvs.glob("depth*.dmap"))
                if not dmaps:
                    raise FileNotFoundError("No shared C depth templates")
                self.journal.bind("shared-inputs", {
                    "images": offline.image_records(self.input / "images"),
                    "camera_sha256": self.camera_hash,
                    "sparse": offline.tree_records(self.shared / "colmap/mapper/0"),
                    "templates": {p.name: offline.file_record(p) for p in [self.c_openmvs / "scene.mvs", *dmaps]},
                })

        def validate(self):
            self.da3_branch(self.camera_file, *self.dimensions)

    SharedScene().run_selected()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scene", required=True)
    parser.add_argument("--branches", required=True)
    parser.add_argument("--local-pipeline", action="store_true")
    for option in ("images", "config", "paths", "work-dir", "output-dir", "log-dir"):
        parser.add_argument(f"--{option}", type=Path, required=True)
    parser.add_argument("--dry-run", action="store_true")
    run(parser.parse_args())
