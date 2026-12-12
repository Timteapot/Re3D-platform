import "./opening-latches.css";

type LatchHalf = "upper" | "lower";

export default function OpeningLatches({ half }: { half: LatchHalf }) {
  const upper = half === "upper";

  // Both panels crop the same drawing at y=27, including the sliding tongue.
  return (["left", "right"] as const).map(side => (
    <svg key={side} className={`opening-latch opening-latch--${half} opening-latch--${side}`}
      viewBox={upper ? "0 0 64 27" : "0 27 64 27"} aria-hidden="true" focusable="false">
      <g transform={side === "right" ? "translate(64 0) scale(-1 1)" : undefined}>
        {upper ? <>
          <path className="latch-plate" d="M7 27V12l6-6h37l6 6v15Z" />
          <g className="latch-bolt">
            <circle className="latch-metal" cx="19" cy="16" r="6.5" />
            <path className="latch-slot" d="M15 16h8" />
          </g>
        </> : <path className="latch-plate" d="M33 27v9l3 3h11l3-3v-9" />}
        <path className="latch-tongue latch-metal" d="M37 17h9v16l-2 2h-5l-2-2Z" />
      </g>
    </svg>
  ));
}
