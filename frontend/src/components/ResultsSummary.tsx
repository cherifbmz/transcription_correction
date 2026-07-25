"use client";

export type ProcessingSummaryData = {
  total_processed: number;
  discarded_duration: number;
  clean_count: number;
  expressive_count: number;
  audio_decode_failures: number;
  failed_chunk_ids: string[];
};

function StatCard({
  label,
  value,
  accent,
  detail,
}: {
  label: string;
  value: number;
  accent: string;
  detail?: string;
}) {
  return (
    <div className="rounded-md border border-[var(--hairline)] bg-[var(--espresso-light)] px-4 py-4 flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wider text-[var(--sand)] font-mono-data">{label}</span>
      <span className="font-display text-3xl sm:text-4xl font-bold" style={{ color: accent }}>
        {value.toLocaleString()}
      </span>
      {detail && <span className="text-xs text-[var(--sand)]">{detail}</span>}
    </div>
  );
}

export default function ResultsSummary({ summary }: { summary: ProcessingSummaryData }) {
  const keptTotal = summary.clean_count + summary.expressive_count;

  return (
    <div className="w-full">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Processed" value={summary.total_processed} accent="var(--foam)" />
        <StatCard
          label="Clean Files"
          value={summary.clean_count}
          accent="var(--mint-bright)"
          detail="neutral speech"
        />
        <StatCard
          label="Expressive Files"
          value={summary.expressive_count}
          accent="var(--paprika-bright)"
          detail="tagged emotion"
        />
        <StatCard
          label="Discarded"
          value={summary.discarded_duration}
          accent="var(--sand)"
          detail="outside 2–15s"
        />
      </div>

      {summary.audio_decode_failures > 0 && (
        <div className="mt-3 rounded-md border border-[var(--paprika)] bg-[var(--espresso-light)] px-4 py-3">
          <p className="text-sm text-[var(--paprika-bright)] font-mono-data">
            {summary.audio_decode_failures} row{summary.audio_decode_failures === 1 ? "" : "s"} couldn&apos;t be
            decoded and were skipped.
          </p>
          {summary.failed_chunk_ids.length > 0 && (
            <p className="text-xs text-[var(--sand)] mt-1 font-mono-data break-all">
              {summary.failed_chunk_ids.join(", ")}
              {summary.audio_decode_failures > summary.failed_chunk_ids.length ? "…" : ""}
            </p>
          )}
        </div>
      )}

      <p className="mt-4 text-sm text-[var(--sand)]">
        <span className="text-[var(--foam)] font-medium">{keptTotal.toLocaleString()}</span> wav files written
        across both folders, ready for training.
      </p>
    </div>
  );
}
