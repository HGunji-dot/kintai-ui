"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { cn } from "@/lib/utils";

interface DropZoneProps {
  accept: Record<string, string[]>;
  label: string;
  hint: string;
  file: File | null;
  onFile: (file: File) => void;
  color?: "green" | "blue";
}

export function DropZone({
  accept,
  label,
  hint,
  file,
  onFile,
  color = "blue",
}: DropZoneProps) {
  const onDrop = useCallback(
    (accepted: File[]) => {
      if (accepted[0]) onFile(accepted[0]);
    },
    [onFile]
  );

  const { getRootProps, getInputProps, isDragActive, isDragReject } =
    useDropzone({
      onDrop,
      accept,
      maxFiles: 1,
      multiple: false,
    });

  const hasFile = file !== null;
  const isGreen = color === "green";

  return (
    <div
      {...getRootProps()}
      className={cn(
        "relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer min-h-[140px] select-none",
        // 通常状態
        !hasFile && !isDragActive && !isDragReject && "border-border bg-muted/40 hover:border-muted-foreground/50 hover:bg-muted/60",
        // ドラッグ中
        isDragActive && !isDragReject && "border-primary bg-primary/5",
        // 拒否
        isDragReject && "border-destructive bg-destructive/5",
        // ファイル選択済み（green）
        hasFile && isGreen && "border-emerald-500/60 bg-emerald-500/5",
        // ファイル選択済み（blue）
        hasFile && !isGreen && "border-primary/60 bg-primary/5"
      )}
    >
      <input {...getInputProps()} />

      {hasFile ? (
        <>
          <div
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-full",
              isGreen ? "bg-emerald-500/15 text-emerald-600" : "bg-primary/15 text-primary"
            )}
          >
            <CheckIcon />
          </div>
          <div className="space-y-1">
            <p
              className={cn(
                "text-sm font-semibold truncate max-w-[180px]",
                isGreen ? "text-emerald-600" : "text-primary"
              )}
            >
              {file.name}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(file.size)} · クリックして変更
            </p>
          </div>
        </>
      ) : isDragReject ? (
        <>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/15 text-destructive">
            <XIcon />
          </div>
          <p className="text-sm font-medium text-destructive">
            このファイル形式は使用できません
          </p>
        </>
      ) : (
        <>
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <UploadIcon />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {isDragActive ? "ここにドロップ" : label}
            </p>
            <p className="text-xs text-muted-foreground">
              ドラッグ&ドロップ または クリックして選択
            </p>
            <p className="text-xs text-muted-foreground/70">{hint}</p>
          </div>
        </>
      )}
    </div>
  );
}

// ─── 小さなSVGアイコン ────────────────────────────────────

function UploadIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

// ─── ユーティリティ ───────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
