import { useId, useState } from "react";

// Top view. The horizontal distance between the optical centres is the baseline.
const bearings = [-58, -29, 0, 29, 58];

export function CapturePlan() {
  const [moving, setMoving] = useState(true);
  const id = useId();
  return (
    <figure className="capture-plan">
      <div className="capture-choice" role="group" aria-label="拍摄位置示意">
        <button type="button" aria-pressed={moving} onClick={() => setMoving(true)}>移动机位</button>
        <button type="button" aria-pressed={!moving} onClick={() => setMoving(false)}>原地转动</button>
      </div>
      <svg viewBox="0 0 400 212" role="img" aria-labelledby={id} fill="none" stroke="currentColor">
        <g className="plan-datum">
          <path d="M22 68H378M200 8V204" strokeDasharray="2 4" />
          <circle cx="200" cy="68" r="53" strokeDasharray="3 4" />
          <path d="M88.1 137.95A132 132 0 0 0 311.9 137.95" />
        </g>
        <g transform="translate(200 68)">
          {bearings.map((bearing, i) => (
            <g key={bearing} transform={`rotate(${moving ? bearing : 0}) translate(0 120) rotate(${moving ? 0 : bearing * .63})`}>
              <path d="M0 0L-39 -120H39Z" className="plan-view" />
              <path d="M0 0V-120" className="plan-ray" strokeDasharray="3 4" />
              {(moving || i === 2) && (
                <g className="plan-camera">
                  <path d="M-11 2H-4L-3 -2H3L4 2H11V12H-11Z" />
                  <circle cx="0" cy="7" r="3" />
                </g>
              )}
            </g>
          ))}
          <g className="plan-house">
            <path d="M-31 -19H31V19H-31Z" />
            <path d="M-31 -19L-17 0H17L31 -19M-31 19L-17 0M17 0L31 19M-31 -14H-35V14H-31" />
            <circle r="3" />
          </g>
        </g>
      </svg>
      <figcaption id={id} aria-live="polite">
        {moving ? "绕主体移动，让相邻照片保留共同细节。" : "只转动相机，缺少估计深度所需的视差。"}
      </figcaption>
    </figure>
  );
}
