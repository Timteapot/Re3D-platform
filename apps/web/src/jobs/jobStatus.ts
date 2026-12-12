export const TERMINAL_STATUSES = new Set([
  "succeeded",
  "failed_input",
  "failed_pipeline",
  "failed_evaluation",
  "cancelled",
  "expired",
]);

export const statusLabels: Record<string, string> = {
  queued: "排队中",
  preparing: "准备中",
  sfm: "相机位姿",
  dense_reconstruction: "稠密重建",
  meshing: "网格生成",
  texturing: "纹理生成",
  validating_output: "产物校验",
  evaluating: "自动评估",
  succeeded: "已完成",
  cancelled: "已取消",
  expired: "已过期",
  failed_input: "输入失败",
  failed_pipeline: "管线失败",
  failed_evaluation: "评估失败",
};
