import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { convertKintai } from "@/lib/kintai";

/** デフォルトテンプレートをファイルシステムから読む */
function loadDefaultTemplate(): Buffer {
  const templatePath = join(process.cwd(), "public", "template.xlsx");
  return readFileSync(templatePath);
}

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "リクエストの解析に失敗しました。" },
      { status: 400 }
    );
  }

  const csvFile      = formData.get("csv");
  const monthStr     = formData.get("month");
  const yearStr      = formData.get("year");
  const templateFile = formData.get("template"); // 設定で上書きした場合のみ存在

  if (!(csvFile instanceof File) || csvFile.size === 0) {
    return NextResponse.json(
      { error: "勤怠CSVファイルを選択してください。" },
      { status: 400 }
    );
  }

  const month = Number(monthStr);
  if (!monthStr || isNaN(month) || month < 1 || month > 12) {
    return NextResponse.json(
      { error: "月を1〜12の範囲で入力してください。" },
      { status: 400 }
    );
  }

  const year = Number(yearStr);
  if (!yearStr || isNaN(year) || year < 1900 || year > 2100) {
    return NextResponse.json(
      { error: "年を正しく入力してください。" },
      { status: 400 }
    );
  }

  let result;
  try {
    const csvBuffer = Buffer.from(await csvFile.arrayBuffer());

    // テンプレートはカスタムアップロード優先、なければデフォルトを使用
    const templateBuffer =
      templateFile instanceof File && templateFile.size > 0
        ? Buffer.from(await templateFile.arrayBuffer())
        : loadDefaultTemplate();

    result = convertKintai(csvBuffer, templateBuffer, month, year);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "変換中にエラーが発生しました。";
    return NextResponse.json({ error: message }, { status: 422 });
  }

  return new Response(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(result.outputFileName)}`,
      "X-Employee-Count": String(result.employeeCount),
      "X-Month": String(result.month),
      "X-Year": String(result.year),
      "X-Output-Filename": encodeURIComponent(result.outputFileName),
    },
  });
}
