import { statusLabel, type Preparation } from "../lib/preparation/model";

/** チェックの回答一覧をCSVで書き出す（★1〜★4共通。★3は公式シートの書き出しもある） */
export function downloadAnswersCSV(data: Preparation) {
  const byId = new Map(data.answers.map((a) => [a.itemId, a]));
  const rows = [
    [
      "基準No.",
      "分野",
      "項目",
      "自己回答",
      "回答欄",
      "実施頻度",
      "直近の実施日",
      "対象外の理由",
    ],
    ...data.items.map((i) => {
      const a = byId.get(i.id);
      const d = a?.details || {};
      return [
        i.id,
        i.category,
        i.title,
        a ? statusLabel(a.status, i.level) : "未回答",
        (d.texts || []).filter(Boolean).join(" / "),
        d.frequency || "",
        d.lastDate || "",
        d.reason || "",
      ];
    }),
  ];
  const csv =
    "﻿" +
    rows
      .map((row) =>
        row
          .map(
            (value) =>
              '"' +
              value.replaceAll('"', '""').replace(/^[=+@-]/, " '$&") +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `milqa-チェックの回答${data.target ? `_★${data.target}` : ""}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
