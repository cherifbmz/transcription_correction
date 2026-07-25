"use client";

import { useEffect, useRef, useState } from "react";
import UploadZone from "@/components/UploadZone";
import WaveformSplit from "@/components/WaveformSplit";
import ProgressIndicator from "@/components/ProgressIndicator";
import ResultsSummary, { ProcessingSummaryData } from "@/components/ResultsSummary";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000";

type AppState = "idle" | "processing" | "done" | "error";

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<AppState>("idle");
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState<ProcessingSummaryData | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const stepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (stepIntervalRef.current) clearInterval(stepIntervalRef.current);
    };
  }, []);

  const handleFileSelected = (selected: File) => {
    setFile(selected);
    setState("idle");
    setSummary(null);
    setErrorMessage(null);
  };

  const handleProcess = async () => {
    if (!file) return;
    setState("processing");
    setStep(0);
    setErrorMessage(null);

    // Advance the step indicator on a timer purely for perceived progress;
    // it's capped at step 3 until the real response lands, then jumps to done.
    stepIntervalRef.current = setInterval(() => {
      setStep((s) => (s < 3 ? s + 1 : s));
    }, 900);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${API_BASE}/api/process`, {
        method: "POST",
        body: formData,
      });

      if (stepIntervalRef.current) clearInterval(stepIntervalRef.current);

      if (!res.ok) {
        const body = await res.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(body.detail ?? `Request failed with status ${res.status}`);
      }

      const data = await res.json();
      setStep(4);
      setSummary(data.summary);
      setJobId(data.job_id);
      setState("done");
    } catch (err) {
      if (stepIntervalRef.current) clearInterval(stepIntervalRef.current);
      setErrorMessage(err instanceof Error ? err.message : "Something went wrong while processing.");
      setState("error");
    }
  };

  const handleDownload = () => {
    if (!jobId) return;
    window.location.href = `${API_BASE}/api/download/${jobId}`;
  };

  const handleReset = () => {
    setFile(null);
    setState("idle");
    setSummary(null);
    setJobId(null);
    setErrorMessage(null);
    setStep(0);
  };

  const waveformState = state === "processing" ? "processing" : state === "done" ? "done" : "idle";

  return (
    <main className="flex-1 flex flex-col items-center px-4 sm:px-6 py-10 sm:py-16">
      <div className="w-full max-w-2xl flex flex-col gap-10">
        {/* Hero */}
        <header className="flex flex-col gap-3 text-center">
          <span className="font-mono-data text-xs uppercase tracking-[0.2em] text-[var(--amber)]">
            qahwa split
          </span>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold leading-tight text-[var(--foam)]">
            Pour the recording.
            <br />
            <span className="text-[var(--amber-bright)]">Strain out the noise.</span>
          </h1>
          <p className="text-sm sm:text-base text-[var(--sand)] max-w-md mx-auto">
            Upload a parquet chunk from the Algerian Darija kahwa-podcast dataset. We&apos;ll filter by length,
            separate plain speech from laughs, sighs, and pauses, and hand back two clean LJSpeech sets.
          </p>
        </header>

        {/* Signature visual */}
        <WaveformSplit state={waveformState} />

        {/* Upload + action */}
        <section className="flex flex-col gap-4">
          <UploadZone
            onFileSelected={handleFileSelected}
            disabled={state === "processing"}
            selectedFileName={file?.name ?? null}
          />

          {state === "idle" && file && (
            <button
              onClick={handleProcess}
              className="w-full rounded-md bg-[var(--amber)] hover:bg-[var(--amber-bright)] text-[var(--espresso)] font-display font-bold text-sm uppercase tracking-wide py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--amber-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--espresso)]"
            >
              Process dataset
            </button>
          )}

          {state === "processing" && (
            <div className="rounded-md border border-[var(--hairline)] bg-[var(--espresso-light)] px-6 py-6">
              <ProgressIndicator activeStep={step} />
            </div>
          )}

          {state === "error" && (
            <div className="rounded-md border border-[var(--paprika)] bg-[var(--espresso-light)] px-4 py-4 flex flex-col gap-3">
              <p className="text-sm text-[var(--paprika-bright)]">
                Processing failed: {errorMessage}
              </p>
              <button
                onClick={handleReset}
                className="self-start text-xs font-mono-data underline text-[var(--sand)] hover:text-[var(--foam)]"
              >
                Start over
              </button>
            </div>
          )}

          {state === "done" && summary && (
            <div className="flex flex-col gap-5">
              <ResultsSummary summary={summary} />
              <div className="flex gap-3">
                <button
                  onClick={handleDownload}
                  className="flex-1 rounded-md bg-[var(--mint)] hover:bg-[var(--mint-bright)] text-[var(--espresso)] font-display font-bold text-sm uppercase tracking-wide py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mint-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--espresso)]"
                >
                  Download dataset.zip
                </button>
                <button
                  onClick={handleReset}
                  className="rounded-md border border-[var(--sand-dim)] hover:border-[var(--amber)] text-[var(--sand)] hover:text-[var(--foam)] font-mono-data text-sm px-4 py-3 transition-colors"
                >
                  New file
                </button>
              </div>
            </div>
          )}
        </section>

        <footer className="text-center text-xs text-[var(--sand-dim)] font-mono-data">
          2.0s–15.0s duration window · 22050Hz mono 16-bit PCM · LJSpeech format
        </footer>
      </div>
    </main>
  );
}
