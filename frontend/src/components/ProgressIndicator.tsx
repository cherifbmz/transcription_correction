"use client";

const STEPS = [
  "Reading parquet",
  "Filtering by duration",
  "Splitting clean / expressive",
  "Decoding audio to WAV",
  "Packaging zip",
];

export default function ProgressIndicator({ activeStep }: { activeStep: number }) {
  return (
    <ol className="flex flex-col gap-2 w-full max-w-sm mx-auto">
      {STEPS.map((step, i) => {
        const isDone = i < activeStep;
        const isActive = i === activeStep;
        return (
          <li key={step} className="flex items-center gap-3 text-sm">
            <span
              className={[
                "w-5 h-5 rounded-full flex items-center justify-center shrink-0 font-mono-data text-[10px] transition-colors duration-300",
                isDone
                  ? "bg-[var(--mint)] text-[var(--espresso)]"
                  : isActive
                  ? "bg-[var(--amber-bright)] text-[var(--espresso)]"
                  : "bg-transparent border border-[var(--sand-dim)] text-[var(--sand)]",
              ].join(" ")}
            >
              {isDone ? "✓" : i + 1}
            </span>
            <span
              className={
                isDone
                  ? "text-[var(--sand)] line-through"
                  : isActive
                  ? "text-[var(--foam)] font-medium"
                  : "text-[var(--sand-dim)]"
              }
            >
              {step}
              {isActive && <span className="inline-block ml-1 animate-pulse">…</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
