"""Public branch labels shared by task submission, reporting and downloads."""
from typing import Literal, get_args


LEGACY_BRANCHES = ("A-v4", "B-v2", "C")
TaskMode = Literal["standard", "selection"]
BranchName = Literal["A-v4", "B-v2", "C", "DA3-Large-1.1"]
BRANCHES: tuple[str, ...] = get_args(BranchName)
BRANCH_IDS = {"A-v4": "a", "B-v2": "b", "C": "c", "DA3-Large-1.1": "da3"}
