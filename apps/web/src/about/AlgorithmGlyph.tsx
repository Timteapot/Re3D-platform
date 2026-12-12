type GlyphStage = "poses" | "depth" | "surface";

export function AlgorithmGlyph({ stage }: { stage: GlyphStage }) {
  return (
    <svg className={`algorithm-glyph glyph-${stage}`} viewBox="0 0 46 24"
      aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      {stage === "poses" && <>
        <path className="glyph-guide" d="M4 8V3h7m24 0h7v5M4 16v5h7m24 0h7v-5" />
        <path d="M12 17V9h11" />
        <path className="glyph-pose-fit" d="M18 13V5h11" />
      </>}
      {stage === "depth" && <>
        <path className="glyph-guide" d="M7 3v18m0-14h32M7 17h32" />
        <path d="M7 7h13m-2-2 2 2-2 2" />
        <path className="glyph-depth-shift" d="M7 17h24m-2-2 2 2-2 2" />
      </>}
      {stage === "surface" && <>
        <path className="glyph-face" d="m4 20 11-16 26 12Z" />
        <path className="glyph-guide" d="m9.5 12 13 6" />
        <circle cx="4" cy="20" r="1.4" /><circle cx="15" cy="4" r="1.4" /><circle cx="41" cy="16" r="1.4" />
        <circle className="glyph-surface-sample" cx="16" cy="15" r="2.2" />
      </>}
    </svg>
  );
}
