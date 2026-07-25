"use client";

type WaveformSplitProps = {
  /** 0 = idle/static, 1 = actively processing, 2 = complete/settled */
  state: "idle" | "processing" | "done";
};

const BAR_COUNT = 28;

// Deterministic pseudo-random heights so the waveform looks organic but
// is stable across re-renders (no hydration mismatch from Math.random()).
function barHeight(i: number): number {
  const seed = Math.sin(i * 12.9898) * 43758.5453;
  const frac = seed - Math.floor(seed);
  return 0.25 + frac * 0.7;
}

export default function WaveformSplit({ state }: WaveformSplitProps) {
  const bars = Array.from({ length: BAR_COUNT }, (_, i) => barHeight(i));

  return (
    <div className="w-full max-w-md mx-auto">
      <svg
        viewBox="0 0 280 140"
        className="w-full h-auto"
        role="img"
        aria-label="Waveform splitting into clean and expressive streams"
      >
        {/* Center trunk: the raw incoming waveform */}
        <g opacity={state === "done" ? 0.25 : 1} style={{ transition: "opacity 0.6s ease" }}>
          {bars.slice(0, 14).map((h, i) => {
            const x = 8 + i * 9;
            const barH = h * 30;
            return (
              <rect
                key={`trunk-${i}`}
                x={x}
                y={40 - barH / 2}
                width={4}
                height={barH}
                rx={2}
                fill="var(--sand)"
                style={
                  state === "processing"
                    ? {
                        animation: `waveform-rise 1.1s ease-in-out infinite`,
                        animationDelay: `${i * 0.045}s`,
                        transformOrigin: "center",
                      }
                    : undefined
                }
              />
            );
          })}
        </g>

        {/* Split paths — visible once processing starts */}
        <g opacity={state === "idle" ? 0 : 1} style={{ transition: "opacity 0.5s ease" }}>
          <path
            d="M 8 70 Q 90 70 140 35 T 270 20"
            fill="none"
            stroke="var(--mint)"
            strokeWidth={1.5}
            strokeDasharray="3 4"
            opacity={0.5}
          />
          <path
            d="M 8 70 Q 90 70 140 105 T 270 120"
            fill="none"
            stroke="var(--paprika)"
            strokeWidth={1.5}
            strokeDasharray="3 4"
            opacity={0.5}
          />
        </g>

        {/* Upper stream: clean (mint) */}
        <g>
          {bars.slice(14, 21).map((h, i) => {
            const x = 150 + i * 16;
            const barH = h * 22;
            return (
              <rect
                key={`clean-${i}`}
                x={x}
                y={20 - barH / 2}
                width={4}
                height={barH}
                rx={2}
                fill="var(--mint-bright)"
                opacity={state === "idle" ? 0 : 1}
                style={{
                  transition: `opacity 0.4s ease ${0.3 + i * 0.05}s`,
                  animation: state === "processing" ? `waveform-rise 0.9s ease-in-out infinite` : undefined,
                  animationDelay: `${i * 0.05}s`,
                  transformOrigin: "center",
                }}
              />
            );
          })}
        </g>

        {/* Lower stream: expressive (paprika) */}
        <g>
          {bars.slice(21, 28).map((h, i) => {
            const x = 150 + i * 16;
            const barH = h * 26;
            return (
              <rect
                key={`expr-${i}`}
                x={x}
                y={120 - barH / 2}
                width={4}
                height={barH}
                rx={2}
                fill="var(--paprika-bright)"
                opacity={state === "idle" ? 0 : 1}
                style={{
                  transition: `opacity 0.4s ease ${0.3 + i * 0.05}s`,
                  animation: state === "processing" ? `waveform-rise 1.3s ease-in-out infinite` : undefined,
                  animationDelay: `${i * 0.06}s`,
                  transformOrigin: "center",
                }}
              />
            );
          })}
        </g>

        {/* Labels */}
        <text x="150" y="10" fill="var(--mint-bright)" fontSize="9" fontFamily="var(--font-mono)" letterSpacing="0.5">
          CLEAN
        </text>
        <text x="150" y="135" fill="var(--paprika-bright)" fontSize="9" fontFamily="var(--font-mono)" letterSpacing="0.5">
          EXPRESSIVE
        </text>
      </svg>
    </div>
  );
}
