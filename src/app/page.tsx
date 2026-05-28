"use client";

import { useState, useCallback } from "react";
import { DropZone } from "@/components/drop-zone";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toJapaneseEra } from "@/lib/kintai";

// ─── 状態の型 ─────────────────────────────────────────────
type Status = "idle" | "converting" | "done" | "error";

interface DoneInfo {
  month: number;
  employeeCount: number;
  filename: string;
  blobUrl: string;
}

// ─── 現在の年・月を初期値に ──────────────────────────────
function currentMonth(): number {
  return new Date().getMonth() + 1;
}
function currentYear(): number {
  return new Date().getFullYear();
}

// ─── バッジ ───────────────────────────────────────────────
function StatusBadge({ status }: { status: Status }) {
  if (status === "idle") return null;
  const map: Record<
    Exclude<Status, "idle">,
    { label: string; variant: "default" | "secondary" | "destructive" | "outline" }
  > = {
    converting: { label: "変換中...", variant: "secondary" },
    done:       { label: "変換完了",  variant: "default" },
    error:      { label: "エラー",    variant: "destructive" },
  };
  const { label, variant } = map[status as Exclude<Status, "idle">];
  return <Badge variant={variant}>{label}</Badge>;
}

// ─── 共通のセレクタースタイル ─────────────────────────────
const selectClass = cn(
  "w-full rounded-md border border-input bg-background px-3 py-2",
  "text-sm shadow-sm transition-colors",
  "focus:outline-none focus:ring-1 focus:ring-ring",
  "disabled:cursor-not-allowed disabled:opacity-50"
);

// ─── 月セレクター ─────────────────────────────────────────
function MonthSelect({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      disabled={disabled}
      className={selectClass}
    >
      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
        <option key={m} value={m}>
          {m}月
        </option>
      ))}
    </select>
  );
}

// ─── 年セレクター（西暦） ────────────────────────────────
function YearSelect({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  const thisYear = currentYear();
  // 前後3年分を選択肢に
  const years = Array.from({ length: 7 }, (_, i) => thisYear - 3 + i);
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      disabled={disabled}
      className={selectClass}
    >
      {years.map((y) => {
        const era = toJapaneseEra(y);
        const label = era.era
          ? `${y}年（${era.era}${era.year === 1 ? "元" : era.year}年）`
          : `${y}年`;
        return (
          <option key={y} value={y}>
            {label}
          </option>
        );
      })}
    </select>
  );
}

// ─── ページ本体 ───────────────────────────────────────────
export default function HomePage() {
  // メイン入力
  const [csvFile, setCsvFile]   = useState<File | null>(null);
  const [month, setMonth]       = useState<number>(currentMonth);
  const [year, setYear]         = useState<number>(currentYear);

  // 設定（テンプレート上書き）
  const [settingsOpen, setSettingsOpen]       = useState(false);
  const [customTemplate, setCustomTemplate]   = useState<File | null>(null);

  // 変換状態
  const [status, setStatus]     = useState<Status>("idle");
  const [progress, setProgress] = useState(0);
  const [doneInfo, setDoneInfo] = useState<DoneInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const canConvert = csvFile !== null && status !== "converting";

  // ─── 変換実行 ─────────────────────────────────────────
  const handleConvert = useCallback(async () => {
    if (!csvFile) return;
    if (doneInfo?.blobUrl) URL.revokeObjectURL(doneInfo.blobUrl);

    setStatus("converting");
    setProgress(0);
    setDoneInfo(null);
    setErrorMsg("");

    const timer = setInterval(() => {
      setProgress((p) => (p < 85 ? p + 15 : p));
    }, 300);

    try {
      const form = new FormData();
      form.append("csv", csvFile);
      form.append("month", String(month));
      form.append("year", String(year));
      if (customTemplate) form.append("template", customTemplate);

      const res = await fetch("/api/convert", { method: "POST", body: form });
      clearInterval(timer);

      if (!res.ok) {
        const json = await res.json().catch(() => ({ error: "変換に失敗しました。" }));
        throw new Error(json.error ?? "変換に失敗しました。");
      }

      setProgress(100);

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);

      const resMonth       = Number(res.headers.get("X-Month") ?? month);
      const employeeCount  = Number(res.headers.get("X-Employee-Count") ?? 0);
      const encodedName    = res.headers.get("X-Output-Filename") ?? "output.xlsx";
      const filename       = decodeURIComponent(encodedName);

      setDoneInfo({ month: resMonth, employeeCount, filename, blobUrl });
      setStatus("done");
    } catch (err) {
      clearInterval(timer);
      setProgress(0);
      setErrorMsg(err instanceof Error ? err.message : "変換に失敗しました。");
      setStatus("error");
    }
  }, [csvFile, month, customTemplate, doneInfo]);

  // ─── ダウンロード ────────────────────────────────────
  const handleDownload = useCallback(() => {
    if (!doneInfo) return;
    const a = document.createElement("a");
    a.href = doneInfo.blobUrl;
    a.download = doneInfo.filename;
    a.click();
  }, [doneInfo]);

  // ─── やり直し ────────────────────────────────────────
  const handleReset = useCallback(() => {
    if (doneInfo?.blobUrl) URL.revokeObjectURL(doneInfo.blobUrl);
    setCsvFile(null);
    setStatus("idle");
    setProgress(0);
    setDoneInfo(null);
    setErrorMsg("");
    // month / customTemplate は保持（次の変換でも同じ設定を使う）
  }, [doneInfo]);

  const isConverting = status === "converting";

  return (
    <main className="min-h-screen bg-background flex items-start justify-center pt-16 pb-24 px-4">
      <div className="w-full max-w-lg space-y-8">

        {/* ─── ヘッダー ─── */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold tracking-tight">勤怠コンバーター</h1>
            <div className="flex items-center gap-2">
              <StatusBadge status={status} />
              <LogoutButton />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            勤怠CSVを給与計算連絡表Excelに変換します
          </p>
        </div>

        <hr className="border-border" />

        {/* ─── STEP 1：CSV + 月 ─── */}
        <section className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Step 1 — ファイルと処理月を選択
          </p>

          {/* CSVドロップゾーン */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">勤怠 CSV</label>
            <DropZone
              accept={{ "text/csv": [".csv"], "text/plain": [".csv"] }}
              label="勤怠CSVをここへ"
              hint=".csv（Shift-JIS）"
              file={csvFile}
              onFile={setCsvFile}
              color="green"
            />
          </div>

          {/* 処理年月 */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">処理年（西暦）</label>
                <YearSelect
                  value={year}
                  onChange={setYear}
                  disabled={isConverting}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">処理月</label>
                <MonthSelect
                  value={month}
                  onChange={setMonth}
                  disabled={isConverting}
                />
              </div>
            </div>
            {/* プレビュー */}
            {(() => {
              const era = toJapaneseEra(year);
              const eraLabel = era.era
                ? `${era.era}${era.year === 1 ? "元" : era.year}年${month}月分`
                : `${year}年${month}月分`;
              const fileName = `${era.abbr}年分_${month}月_出力.xlsx`;
              return (
                <p className="text-xs text-muted-foreground">
                  Excelヘッダー：<span className="font-mono">{eraLabel}</span>
                  　シート名：<span className="font-mono">{month}月</span>
                  　ファイル名：<span className="font-mono">{fileName}</span>
                </p>
              );
            })()}
          </div>
        </section>

        {/* ─── STEP 2：変換 ─── */}
        <section className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Step 2 — 変換
          </p>

          {status !== "done" && (
            <Button
              className="w-full"
              size="lg"
              disabled={!canConvert}
              onClick={handleConvert}
            >
              {isConverting ? "処理中..." : "変換する"}
            </Button>
          )}

          {isConverting && (
            <div className="space-y-1.5">
              <Progress value={progress} className="h-1.5" />
              <p className="text-xs text-muted-foreground text-right">{progress}%</p>
            </div>
          )}

          {status === "done" && doneInfo && (
            <div className="space-y-3">
              <Alert className="border-emerald-500/40 bg-emerald-500/5">
                <CheckIcon className="h-4 w-4 text-emerald-600" />
                <AlertTitle className="text-emerald-700 dark:text-emerald-400">
                  変換完了！
                </AlertTitle>
                <AlertDescription className="text-muted-foreground">
                  {doneInfo.employeeCount}名分のデータを「{doneInfo.month}月」シートに書き込みました
                </AlertDescription>
              </Alert>
              <Button className="w-full" size="lg" onClick={handleDownload}>
                <DownloadIcon className="mr-2 h-4 w-4" />
                {doneInfo.filename} をダウンロード
              </Button>
              <Button variant="outline" className="w-full" size="sm" onClick={handleReset}>
                別のファイルで変換する
              </Button>
            </div>
          )}

          {status === "error" && (
            <div className="space-y-3">
              <Alert variant="destructive">
                <AlertCircleIcon className="h-4 w-4" />
                <AlertTitle>変換に失敗しました</AlertTitle>
                <AlertDescription>{errorMsg}</AlertDescription>
              </Alert>
              <Button variant="outline" className="w-full" onClick={handleReset}>
                やり直す
              </Button>
            </div>
          )}
        </section>

        {/* ─── 設定（テンプレート変更） ─── */}
        <section>
          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            className="flex w-full items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors py-1"
          >
            <span>設定 — テンプレート変更</span>
            <ChevronIcon open={settingsOpen} />
          </button>

          {settingsOpen && (
            <div className="mt-3 space-y-3 rounded-lg border border-border bg-muted/30 p-4">
              <p className="text-sm text-muted-foreground">
                デフォルトは <span className="font-mono text-xs">R8年分.xlsx</span> を使用します。
                別のテンプレートを使いたい場合はこちらでアップロードしてください。
                ページを再読み込みするとデフォルトに戻ります。
              </p>
              <DropZone
                accept={{
                  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
                }}
                label="カスタムテンプレートをここへ"
                hint=".xlsx"
                file={customTemplate}
                onFile={setCustomTemplate}
                color="blue"
              />
              {customTemplate && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground w-full"
                  onClick={() => setCustomTemplate(null)}
                >
                  デフォルトに戻す
                </Button>
              )}
            </div>
          )}
        </section>

        {/* ─── フッター ─── */}
        <hr className="border-border" />
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            ファイルはサーバーに保存されません
            {customTemplate && (
              <span className="ml-2 text-amber-600 dark:text-amber-400">
                · カスタムテンプレート使用中
              </span>
            )}
          </p>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span className="text-xs text-muted-foreground">オンライン</span>
          </div>
        </div>

      </div>
    </main>
  );
}

// ─── インラインSVGアイコン ────────────────────────────────

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function AlertCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="14" height="14" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.2s" }}
    >
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function LogoutButton() {
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    await fetch("/api/auth", { method: "DELETE" });
    window.location.href = "/login";
  }

  return (
    <button
      onClick={handleLogout}
      disabled={loading}
      className="text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
      title="ログアウト"
    >
      {loading ? "..." : "ログアウト"}
    </button>
  );
}
