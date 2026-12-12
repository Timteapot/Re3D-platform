import { Link } from "react-router-dom";
import { AlgorithmStory } from "../about/AlgorithmStory";
import { CapturePlan } from "../about/CapturePlan";
import { readingMotion } from "../components/usePageMotion";
import "../about/about.css";
import "../about/about-intro.css";

export function AboutPage() {
  return (
    <main className="page content-page about-page" ref={readingMotion}>
      <div className="about-reading" aria-hidden="true" />
      <div className="page-first-view">
        <header className="page-intro about-masthead">
          <div className="intro-copy">
            <h1 data-route-reveal="title">项目说明<span className="about-heading-tail">与使用边界</span></h1>
            <p data-route-reveal="lead">
              Re3D ——从不同角度拍摄的照片重建为带纹理的三维模型
            </p>
          </div>
          <nav className="contents-links" aria-label="本页目录">
            <a href="#how-it-works">使用简介<span aria-hidden="true">↘</span></a>
            <a href="#core-algorithms">核心算法说明<span aria-hidden="true">↘</span></a>
            <a href="#photo-input">输入图片建议<span aria-hidden="true">↘</span></a>
            <a href="#third-party">第三方引用与非商业说明<span aria-hidden="true">↘</span></a>
          </nav>
        </header>

        <section className="content-section about-start" id="how-it-works" tabIndex={-1}>
          <div className="section-index">01</div>
          <div className="about-usage">
            <h2 data-route-reveal="detail">使用简介</h2>
            <p>
              在工作台上传同一场景的照片，选择重建路线并提交。完成后，可在任务详情中旋转模型、比较各路线的表面和纹理，也可以下载结果。
            </p>
            <Link className="text-link about-workspace-link" to="/workspace">进入重建工作台 <span aria-hidden="true">→</span></Link>
          </div>
        </section>
      </div>

      <AlgorithmStory />

      <section className="content-section" id="photo-input" tabIndex={-1}>
        <div className="section-index">03</div>
        <div>
          <h2>输入图片建议</h2>
          <div className="capture-layout">
            <ol className="instruction-list">
              <li><div><strong>让视角有变化</strong>围绕静止的主体移动，拍摄至少三张有重叠区域的照片。</div></li>
              <li><div><strong>保持细节清晰</strong>固定曝光和焦距，避开强反光、透明表面、运动模糊和大片纯色。</div></li>
              <li><div><strong>检查照片内容</strong>上传前确认照片中重建目标主体没有被大幅遮挡，背景没有大量杂色误导。</div></li>
            </ol>
            <CapturePlan />
          </div>
        </div>
      </section>

      <section className="content-section" id="third-party" tabIndex={-1}>
        <div className="section-index">04</div>
        <div>
          <h2>第三方引用与非商业说明</h2>
          <a
            className="text-link"
            href="https://github.com/Timteapot/Re3D-platform/blob/main/THIRD_PARTY_NOTICES.md"
            rel="noreferrer"
            target="_blank"
          >
            完整第三方声明
          </a>
          {" · "}
          <a className="text-link" href="/third-party/three-LICENSE.txt">
            查看 Three.js 许可证
          </a>
          <p>
            首页的 <i lang="en">Littlest Tokyo</i> 由 Glen Fox 创作，按 CC BY 4.0 授权。Palace187 由 Re3D C 路线从 NSVF 的 187 张合成视图重建，原作是 Mikel007 的 <i lang="en">Chinese palace</i>（CC BY-NC-SA）。Avocado 和 Antique Camera 分别由 Microsoft 和 UX3D 提供，收录在 Khronos 的 glTF 样本集中。英文字体 Archivo 按 SIL OFL 1.1 授权。
          </p>
          <a className="text-link" href="/visuals/littlest-tokyo-credits.txt">Littlest Tokyo 署名</a>
          {" · "}
          <a className="text-link" href="/visuals/palace187-home-credits.txt">Palace187 来源与署名</a>
          {" · "}
          <a className="text-link" href="/visuals/avocado-credits.txt">Avocado 署名</a>
          {" · "}
          <a className="text-link" href="/visuals/antique-camera-credits.txt">Antique Camera 署名</a>
          {" · "}
          <a className="text-link" href="/third-party/archivo-OFL.txt">字体许可证</a>
        </div>
      </section>
    </main>
  );
}
