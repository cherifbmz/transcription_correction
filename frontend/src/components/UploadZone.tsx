"use client";

import { useCallback, useRef, useState } from "react";

type UploadZoneProps = {
  onFileSelected: (file: File) => void;
  disabled?: boolean;
  selectedFileName?: string | null;
};

export default function UploadZone({ onFileSelected, disabled, selectedFileName }: UploadZoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const file = files[0];
      if (!file.name.toLowerCase().endsWith(".parquet")) {
        return;
      }
      onFileSelected(file);
    },
    [onFileSelected]
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (!disabled) handleFiles(e.dataTransfer.files);
      }}
      onClick={() => !disabled && inputRef.current?.click()}
      role="button"
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      aria-disabled={disabled}
      className={[
        "relative w-full rounded-md border-2 border-dashed transition-all duration-200 cursor-pointer",
        "px-8 py-12 sm:py-16 flex flex-col items-center justify-center text-center gap-3",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--amber-bright)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--espresso)]",
        disabled
          ? "border-[var(--hairline)] opacity-50 cursor-not-allowed"
          : isDragOver
          ? "border-[var(--amber-bright)] bg-[var(--espresso-light)]"
          : "border-[var(--sand-dim)] hover:border-[var(--amber)] hover:bg-[var(--espresso-light)]",
      ].join(" ")}
    >
      {/* Reel/slot notches — decorative, evokes a tape deck loading slot */}
      <div className="absolute top-3 left-3 right-3 flex justify-between pointer-events-none">
        <div className="w-2 h-2 rounded-full bg-[var(--sand-dim)]" />
        <div className="w-2 h-2 rounded-full bg-[var(--sand-dim)]" />
      </div>

      <input
        ref={inputRef}
        type="file"
        accept=".parquet"
        className="hidden"
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
      />

      {selectedFileName ? (
        <>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" className="text-[var(--mint-bright)]">
            <path
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <p className="font-mono-data text-sm text-[var(--foam)]">{selectedFileName}</p>
          <p className="text-xs text-[var(--sand)]">
            {disabled ? "Loaded into the deck" : "Click or drop to replace"}
          </p>
        </>
      ) : (
        <>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" className="text-[var(--amber)]">
            <path
              d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <p className="font-display text-base sm:text-lg text-[var(--foam)]">
            Drop your <span className="text-[var(--amber-bright)]">.parquet</span> file here
          </p>
          <p className="text-xs text-[var(--sand)] font-mono-data">
            oddadmix/arabic-audio-collection-algerian-kahwa-podcast
          </p>
        </>
      )}
    </div>
  );
}
