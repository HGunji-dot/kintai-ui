/**
 * kintai.ts
 * 勤怠 CSV → 給与計算連絡表 Excel 変換ロジック
 * convert_kintai.js を TypeScript に移植したもの。
 * Node.js サーバー側（API Route）でのみ動作する。
 */

import * as XLSX from "xlsx";
import iconv from "iconv-lite";

// ─── CSVカラムインデックス ───────────────────────────────────
const COL = {
  NAME: 2,
  MONTH: 3,
  SHOTEI_DAYS: 4,
  SHUKKIN: 5,
  KYU1_SHUKKIN: 6,
  KEKKIN: 8,
  NENKYUU: 9,
  CHIKOKU: 23,
  HAYADE: 62,
  ZANGYOU: 63,
  TOTAL_HOURS: 142,
} as const;

// ─── Excelシートの列インデックス（0 始まり）───────────────
const EXCEL_COL = {
  NAME: 0,
  ROUDOU_DAYS: 1,
  SHUKKIN: 2,
  ROUDOU_JIKAN: 3,
  YUKYU: 4,
  KEKKIN: 5,
  CHIKOKU: 6,
  HEIJITSU_OT: 7,
  KYUJITSU_OT: 8,
} as const;

// 10進時間列（26時間30分→26.50 のように小数表示する）
const DECIMAL_HOUR_COLS = new Set<number>([
  EXCEL_COL.ROUDOU_JIKAN,
  EXCEL_COL.CHIKOKU,
  EXCEL_COL.HEIJITSU_OT,
  EXCEL_COL.KYUJITSU_OT,
]);

// 10進時間セルの表示書式（常に小数第2位まで）
const DECIMAL_HOUR_FORMAT = "0.00";

const DATA_START_ROW = 5; // 0-based（Excel 行番号は +1）

// ─── ユーティリティ ───────────────────────────────────────
function toNum(v: string): number {
  return parseFloat(v) || 0;
}

// 時間数を小数第2位で丸める（保存値そのものを丸めるので SUM も一致する）
function roundHours(hours: string | number): number {
  const n = parseFloat(String(hours)) || 0;
  return Math.round(n * 100) / 100;
}

function cellAddr(row: number, col: number): string {
  return `${XLSX.utils.encode_col(col)}${row + 1}`;
}

// ─── CSV パーサー ─────────────────────────────────────────
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuote = false;
  for (const ch of line) {
    if (ch === '"') {
      inQuote = !inQuote;
    } else if (ch === "," && !inQuote) {
      result.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

// ─── セルに値をセット（書式を保持しつつ値だけ更新）─────────
function setCell(
  ws: XLSX.WorkSheet,
  row: number,
  col: number,
  value: string | number,
  type: "s" | "n"
): void {
  const addr = cellAddr(row, col);
  const existing = (ws[addr] as XLSX.CellObject) || {};
  ws[addr] = { ...existing, v: value, t: type };
  if (DECIMAL_HOUR_COLS.has(col)) {
    (ws[addr] as XLSX.CellObject).z = DECIMAL_HOUR_FORMAT;
  }
}

// ─── 和暦変換 ────────────────────────────────────────────
export interface JapaneseEra {
  era: string;   // "令和" など
  year: number;  // 元号の年数（1〜）
  abbr: string;  // ファイル名用略称 "R9" など
}

export function toJapaneseEra(westernYear: number): JapaneseEra {
  if (westernYear >= 2019) {
    const y = westernYear - 2018;
    return { era: "令和", year: y, abbr: `R${y}` };
  }
  if (westernYear >= 1989) {
    const y = westernYear - 1988;
    return { era: "平成", year: y, abbr: `H${y}` };
  }
  // それ以前は西暦そのまま
  return { era: "", year: westernYear, abbr: String(westernYear) };
}

// ─── 変換結果の型 ─────────────────────────────────────────
export interface ConvertResult {
  buffer: Buffer;
  year: number;
  month: number;
  employeeCount: number;
  outputFileName: string;
}

// ─── メイン変換関数 ───────────────────────────────────────
export function convertKintai(
  csvBuffer: Buffer,
  templateBuffer: Buffer,
  month: number,          // UIで入力した月（1〜12）
  year: number            // UIで入力した西暦年（例: 2026）
): ConvertResult {
  if (month < 1 || month > 12) {
    throw new Error("月は1〜12の範囲で入力してください。");
  }
  if (year < 1900 || year > 2100) {
    throw new Error("年の入力が正しくありません。");
  }

  // CSV 読み込み（Shift-JIS デコード）
  const text = iconv.decode(csvBuffer, "shift-jis");
  const rawLines = text.split(/\r?\n/).filter((l) => l.trim() !== "");

  const dataRows = rawLines
    .map(parseCsvLine)
    .filter((cols) => /^\d{8}$/.test(cols[0]));

  if (dataRows.length === 0) {
    throw new Error(
      "CSVにデータ行が見つかりませんでした。個人番号が8桁の数字になっているか確認してください。"
    );
  }

  const sheetName = `${month}月`;

  // Excelテンプレート読み込み
  const wb = XLSX.read(templateBuffer, {
    type: "buffer",
    cellStyles: true,
    bookVBA: true,
  });

  const templateSheetName = wb.SheetNames[0];

  // 同名シートが既存の場合は削除して再作成
  if (wb.SheetNames.includes(sheetName)) {
    const idx = wb.SheetNames.indexOf(sheetName);
    wb.SheetNames.splice(idx, 1);
    delete wb.Sheets[sheetName];
  }

  // テンプレートシートをディープコピー
  const templateSheet = wb.Sheets[templateSheetName];
  const newSheet: XLSX.WorkSheet = JSON.parse(JSON.stringify(templateSheet));

  const templateRef = newSheet["!ref"] as string;
  const templateRange = XLSX.utils.decode_range(templateRef);

  // データ行をクリア
  for (let r = DATA_START_ROW; r <= templateRange.e.r; r++) {
    for (let c = 0; c <= EXCEL_COL.KYUJITSU_OT + 3; c++) {
      const addr = cellAddr(r, c);
      if (newSheet[addr]) delete newSheet[addr];
    }
  }

  // 従業員データ書き込み
  let currentRow = DATA_START_ROW;

  for (const cols of dataRows) {
    const name = cols[COL.NAME];
    const roudouDays = toNum(cols[COL.SHOTEI_DAYS]);
    const shukkinDays = toNum(cols[COL.SHUKKIN]);
    const roudouJikan = toNum(cols[COL.TOTAL_HOURS]);
    const yukyu = toNum(cols[COL.NENKYUU]);
    const kekkin = toNum(cols[COL.KEKKIN]);
    const chikoku = toNum(cols[COL.CHIKOKU]);
    const heijitsuOT = toNum(cols[COL.HAYADE]) + toNum(cols[COL.ZANGYOU]);
    const kyujitsuOT = toNum(cols[COL.KYU1_SHUKKIN]);

    setCell(newSheet, currentRow, EXCEL_COL.NAME, name, "s");
    setCell(newSheet, currentRow, EXCEL_COL.ROUDOU_DAYS, roudouDays, "n");
    setCell(newSheet, currentRow, EXCEL_COL.SHUKKIN, shukkinDays, "n");
    setCell(newSheet, currentRow, EXCEL_COL.ROUDOU_JIKAN, roundHours(roudouJikan), "n");
    setCell(newSheet, currentRow, EXCEL_COL.YUKYU, yukyu, "n");
    setCell(newSheet, currentRow, EXCEL_COL.KEKKIN, kekkin, "n");
    setCell(newSheet, currentRow, EXCEL_COL.CHIKOKU, roundHours(chikoku), "n");
    setCell(newSheet, currentRow, EXCEL_COL.HEIJITSU_OT, roundHours(heijitsuOT), "n");
    setCell(newSheet, currentRow, EXCEL_COL.KYUJITSU_OT, roundHours(kyujitsuOT), "n");

    currentRow++;
  }

  // 行高さを統一（30pt）
  if (!newSheet["!rows"]) newSheet["!rows"] = [];
  for (let r = DATA_START_ROW; r <= currentRow; r++) {
    (newSheet["!rows"] as XLSX.RowInfo[])[r] = { hpt: 30, hpx: 30 };
  }

  // 合計行
  const totalRow = currentRow;
  setCell(newSheet, totalRow, EXCEL_COL.NAME, "合計", "s");

  const dataStartExcel = DATA_START_ROW + 1;
  const dataEndExcel = totalRow;

  function sumFormula(col: number): string {
    const colLetter = XLSX.utils.encode_col(col);
    return `SUM(${colLetter}${dataStartExcel}:${colLetter}${dataEndExcel})`;
  }

  const sumCols = [
    EXCEL_COL.ROUDOU_DAYS,
    EXCEL_COL.SHUKKIN,
    EXCEL_COL.ROUDOU_JIKAN,
    EXCEL_COL.YUKYU,
    EXCEL_COL.KEKKIN,
    EXCEL_COL.CHIKOKU,
    EXCEL_COL.HEIJITSU_OT,
    EXCEL_COL.KYUJITSU_OT,
  ];

  for (const col of sumCols) {
    const addr = cellAddr(totalRow, col);
    let sumVal = 0;
    for (let r = DATA_START_ROW; r < totalRow; r++) {
      const cell = newSheet[cellAddr(r, col)] as XLSX.CellObject | undefined;
      if (cell?.v !== undefined) {
        sumVal += parseFloat(String(cell.v)) || 0;
      }
    }
    if (DECIMAL_HOUR_COLS.has(col)) {
      sumVal = Math.round(sumVal * 100) / 100;
    }
    newSheet[addr] = { t: "n", f: sumFormula(col), v: sumVal };
    if (DECIMAL_HOUR_COLS.has(col)) {
      (newSheet[addr] as XLSX.CellObject).z = DECIMAL_HOUR_FORMAT;
    }
  }

  // シート範囲を更新
  newSheet["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: totalRow, c: Math.max(templateRange.e.c, EXCEL_COL.KYUJITSU_OT + 3) },
  });

  // ヘッダー行の月名を更新（A4: 例「令和9年6月分」）
  const era = toJapaneseEra(year);
  const eraLabel = era.era
    ? `${era.era}${era.year === 1 ? "元" : era.year}年${month}月分`
    : `${year}年${month}月分`;

  const headerCell = newSheet["A4"] as XLSX.CellObject | undefined;
  if (headerCell) {
    headerCell.v = eraLabel;
  }

  // 新シートをワークブックに追加
  wb.SheetNames.push(sheetName);
  wb.Sheets[sheetName] = newSheet;

  // バッファとして書き出し
  const outputBuffer = XLSX.write(wb, {
    type: "buffer",
    bookType: "xlsx",
    bookSST: false,
  }) as Buffer;

  const outputFileName = `${era.abbr}年分_${month}月_出力.xlsx`;

  return {
    buffer: outputBuffer,
    year,
    month,
    employeeCount: dataRows.length,
    outputFileName,
  };
}
