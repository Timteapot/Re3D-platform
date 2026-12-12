import { TOKYO_MODEL, type HomeExhibitModel } from "./HomeModel";

interface Exhibit {
  id: string;
  name: string;
  category: string;
  model: HomeExhibitModel;
  source: string;
  href: string;
  credits: { label: string; value: string; href?: string }[];
}

const samples = "https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models";

export const reconstruction: Exhibit = {
  id: "palace187", name: "Palace187", category: "多视图重建",
  model: {
    url: "/visuals/palace187-home.glb", poster: "/visuals/palace187-home.webp",
    label: "Palace187，由 187 张合成视图重建的中式楼阁",
    yaw: 5.35, pitch: 0.22, zoom: 1.21, targetOffsetY: -0.11,
  },
  source: "Re3D 重建样本", href: "/visuals/palace187-home-credits.txt",
  credits: [
    { label: "原作", value: "Mikel007", href: "https://www.blendswap.com/blend/14878" },
    { label: "重建", value: "C · 187 图" },
    { label: "许可", value: "CC BY-NC-SA", href: "/visuals/palace187-home-credits.txt" },
  ],
};

export const exhibits: Exhibit[] = [
  {
    id: "tokyo", name: "Littlest Tokyo", category: "动态街景", model: TOKYO_MODEL,
    source: "Three.js 交互示例", href: "https://threejs.org/examples/#webgl_animation_keyframes",
    credits: [
      { label: "作者", value: "Glen Fox", href: "https://sketchfab.com/3d-models/littlest-tokyo-94b24a60dc1b48248de50bf087c0f042" },
      { label: "许可", value: "CC BY 4.0", href: "/visuals/littlest-tokyo-credits.txt" },
    ],
  },
  reconstruction,
  {
    id: "avocado", name: "Avocado", category: "手绘纹理",
    model: {
      url: "/visuals/avocado.glb", poster: "/visuals/avocado.webp",
      label: "Avocado，带果核和手绘纹理的牛油果剖面", yaw: -0.45, pitch: 0.20,
    },
    source: "Khronos 材质样本", href: samples + "/Avocado",
    credits: [
      { label: "制作", value: "Microsoft" },
      { label: "许可", value: "CC0", href: "/visuals/avocado-credits.txt" },
    ],
  },
  {
    id: "antique-camera", name: "Antique Camera", category: "摄影器材",
    model: {
      url: "/visuals/antique-camera.glb", poster: "/visuals/antique-camera.webp",
      label: "Antique Camera，装在三脚架上的古董相机", yaw: 0.68, pitch: 0.16, zoom: 0.88,
    },
    source: "Khronos 器物样本", href: samples + "/AntiqueCamera",
    credits: [
      { label: "制作", value: "UX3D" },
      { label: "许可", value: "CC0", href: "/visuals/antique-camera-credits.txt" },
    ],
  },
];
