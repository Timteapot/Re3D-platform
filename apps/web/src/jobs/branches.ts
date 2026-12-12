export const ROUTES = ["A-v4", "B-v2", "C", "DA3-Large-1.1"] as const;
export type RouteName = (typeof ROUTES)[number];
export type TaskMode = "standard" | "selection";

export const ROUTE_INFO: Record<RouteName, { method: string; detail: string }> = {
  "A-v4": { method: "MapAnything", detail: "从多视角图像预测几何，以共享相机校准深度尺度。" },
  "B-v2": { method: "MVSAnywhere", detail: "结合多视角匹配预测深度，再融合成表面网格。" },
  C: { method: "OpenMVS", detail: "从已标定的照片估计深度，经多视角融合生成网格。" },
  "DA3-Large-1.1": { method: "Depth Anything 3 · Large 1.1", detail: "在相机位姿条件下分批估计深度，与其他路线共享融合和导出流程。" },
};

export interface RouteSelection {
  task_mode: TaskMode;
  branches: RouteName[];
}

export const MODE_LABELS: Record<TaskMode, string> = {
  standard: "普通任务",
  selection: "选型任务",
};

export function defaultSelection(mode: TaskMode): RouteSelection {
  return {
    task_mode: mode,
    branches: mode === "selection" ? [...ROUTES] : ["A-v4", "B-v2", "C"],
  };
}
