import { guidanceFor } from "./guidance";
import type { Answer, DocumentKind } from "./model";

/**
 * 公式の質問事項が「…の文書名を回答してください」になっている基準を、
 * 実際に作る書類のまとまりに分けたもの。1つの書類で複数の基準に答えてよい。
 * ★3は37件（criteria）。★4ではそこに28件（criteria4）が加わり、★4だけで要る書類もある。
 */
export type Paper = {
  key: string;
  name: string;
  note: string;
  criteria: string[];
  /** ★4で増える基準（目標★4のときだけ加わる） */
  criteria4?: string[];
  /** 「書類をつくる」で下書きするときの種類 */
  kind: DocumentKind;
  /** 下書きの見出しの順番（ひな形） */
  headings: string[];
};

export const papers: Paper[] = [
  {
    key: "policy",
    name: "セキュリティ対応方針",
    note: "会社としての基本方針",
    criteria: ["1-3-1-1"],
    kind: "policy",
    headings: [
      "目的",
      "適用範囲",
      "基本方針（守るものと取り組み）",
      "推進体制",
      "法令・契約の遵守",
      "社員への教育",
      "事故が起きたときの対応",
      "見直し",
    ],
  },
  {
    key: "roles",
    name: "体制と役割・責任",
    note: "誰が責任者・担当で、平時と事故のときに何をするか",
    criteria: ["1-2-1-1", "6-1-1-3"],
    kind: "roles",
    headings: [
      "目的と適用範囲",
      "セキュリティ統括役員",
      "セキュリティ担当部署（担当者）",
      "平時の役割と責任",
      "インシデント発生時の役割と責任",
      "任命・変更の手続",
      "見直し",
    ],
  },
  {
    key: "contacts",
    name: "連絡先リスト",
    note: "責任者・担当部署、社外の報告先と連絡ルート",
    criteria: ["1-2-1-2", "6-1-1-2"],
    kind: "contacts",
    headings: [
      "目的",
      "社内の連絡先（統括役員・担当部署）",
      "社外の連絡先（取引先・委託先・関係当局・所管省庁・相談窓口）",
      "インシデント時の報告・情報共有ルート",
      "更新のルール",
    ],
  },
  {
    key: "confidentiality",
    name: "守秘義務のルール",
    note: "就業規則・誓約書など（派遣社員・受入出向者も対象）",
    criteria: ["1-2-3-1"],
    criteria4: ["1-2-3-3", "1-2-3-4"],
    kind: "confidentiality",
    headings: [
      "目的",
      "対象者（役員・従業員・派遣社員・受入出向者）",
      "守秘義務の内容",
      "在職中と退職後の扱い",
      "誓約書の取得",
      "違反したときの対応",
    ],
  },
  {
    key: "partners",
    name: "取引先・委託先との取り決め",
    note: "秘密保持契約、事故のときの役割分担",
    criteria: ["2-1-2-1", "2-1-4-1", "3-1-3-2"],
    criteria4: ["2-1-3-1", "2-1-5-1", "4-3-3-1"],
    kind: "partners",
    headings: [
      "目的と対象",
      "秘密保持契約の締結",
      "機密情報の取扱い",
      "インシデント発生時の役割と責任",
      "外部情報サービス事業者との取り決め",
      "契約の管理と見直し",
    ],
  },
  {
    key: "devices",
    name: "機器・ソフトの管理ルール",
    note: "パソコン・OS・ソフトの導入から廃棄まで",
    criteria: ["3-1-1-3"],
    criteria4: ["3-1-4-8", "4-4-1-6", "5-1-2-1"],
    kind: "devices",
    headings: [
      "目的と対象",
      "機器・OS・ソフトウェアの導入と承認",
      "台帳での管理",
      "更新プログラム（パッチ）の適用",
      "サポートが切れたときの対応",
      "持ち出しと廃棄",
      "見直し",
    ],
  },
  {
    key: "cloud",
    name: "外部サービスの利用ルール",
    note: "クラウドなどを使うときのセキュリティ要件",
    criteria: ["3-1-3-1"],
    kind: "cloud",
    headings: [
      "目的と対象",
      "利用の申請と承認",
      "セキュリティ要件",
      "利用中の管理",
      "利用を終えるとき",
      "見直し",
    ],
  },
  {
    key: "information",
    name: "情報の管理ルール",
    note: "情報の区分と取り扱い方",
    criteria: ["3-1-4-1"],
    criteria4: ["4-3-2-1"],
    kind: "information",
    headings: [
      "目的",
      "情報の区分",
      "区分ごとの取扱い（保管・持ち出し・送付・廃棄）",
      "管理の責任者",
      "見直し",
    ],
  },
  {
    key: "access",
    name: "ID・アクセス権の管理ルール",
    note: "IDの申請・承認・削除、管理者ID、入室の管理",
    criteria: [
      "4-1-1-1",
      "4-1-1-2",
      "4-1-1-3",
      "4-1-1-4",
      "4-1-2-1",
      "4-1-2-2",
      "4-1-2-7",
      "4-1-7-1",
    ],
    criteria4: ["4-1-7-3", "4-1-7-4"],
    kind: "access",
    headings: [
      "目的と対象",
      "ユーザIDの付与・変更・削除（申請と承認）",
      "IDの共有の禁止と例外の手続",
      "退職・異動のときの削除・無効化",
      "アクセス権の付与・削除",
      "管理者IDの管理",
      "サーバ・ネットワーク機器の管理者",
      "ログオンと入室の管理",
    ],
  },
  {
    key: "password",
    name: "パスワードのルール",
    note: "初期パスワードの変更、使い回し禁止、保管、漏れたとき",
    criteria: [
      "4-1-5-1",
      "4-1-5-2",
      "4-1-5-3",
      "4-1-5-4",
      "4-1-6-1",
      "4-1-6-2",
    ],
    kind: "password",
    headings: [
      "目的と対象",
      "初期パスワードの変更",
      "推測されやすいパスワードの禁止",
      "パスワードの保護",
      "使い回しの禁止",
      "保管の方法",
      "漏えいしたとき・疑いがあるときの変更手順",
    ],
  },
  {
    key: "training",
    name: "教育・訓練の記録",
    note: "内容・方法・時期と受講状況",
    criteria: ["4-2-2-2"],
    criteria4: ["4-2-1-4"],
    kind: "training",
    headings: [
      "目的",
      "教育・訓練の計画",
      "実施内容と方法",
      "実施時期",
      "受講状況の記録",
      "記録の保管",
    ],
  },
  {
    key: "backup",
    name: "バックアップと復旧の手順",
    note: "取得対象・頻度・保管期間、戻し方、目標復旧レベル",
    criteria: ["4-3-4-1", "4-3-4-3", "7-1-1-1"],
    criteria4: ["7-1-1-2"],
    kind: "backup",
    headings: [
      "目的と対象",
      "取得対象・頻度・保管期間",
      "保管の方法",
      "リストア（戻す）手順",
      "目標復旧レベル",
      "点検",
    ],
  },
  {
    key: "network",
    name: "サーバ・ネットワーク機器のルール",
    note: "設定変更の承認、ウイルス対策の範囲、ファイアウォール",
    criteria: ["4-4-1-3", "4-4-5-2", "4-5-1-2", "4-5-1-5", "5-1-1-2"],
    kind: "network",
    headings: [
      "目的と対象",
      "設定変更の申請と承認",
      "マルウェア対策のスキャン範囲と頻度",
      "ファイアウォール・ルータのパスワード変更手順",
      "インバウンド通信のルールの記録",
      "ログ・アラートの分析と判断の手順",
    ],
  },
  {
    key: "incident",
    name: "事故（インシデント）対応手順",
    note: "対応の流れと報告フォーマット",
    criteria: ["6-1-1-1", "6-1-1-5"],
    criteria4: ["5-2-1-2"],
    kind: "incident",
    headings: [
      "目的と対象",
      "インシデントの定義",
      "見つけたときの報告",
      "対応の流れ（初動・封じ込め・復旧）",
      "社内外への報告と情報共有",
      "報告フォーマット",
      "記録と再発防止",
    ],
  },
  // ここから★4だけで要る書類
  {
    key: "plan",
    name: "対策推進計画と役員の指示の記録",
    note: "対策の実態と今後の計画、役員への報告・承認、指示の記録",
    criteria: [],
    criteria4: ["1-4-1-1", "1-4-1-2"],
    kind: "plan",
    headings: [
      "目的",
      "対策の実態（点検の結果）",
      "今後の対策推進計画（内容・期限・担当）",
      "役員への報告と承認",
      "役員からの指示と対応",
      "社内への共有",
    ],
  },
  {
    key: "netmap",
    name: "ネットワーク図",
    note: "社内ネットワーク、インターネットとの接続点、主要な機器",
    criteria: [],
    criteria4: ["3-1-2-3"],
    kind: "netmap",
    headings: [
      "目的と対象範囲",
      "インターネットとの接続点",
      "社内ネットワークの区画",
      "主要な機器と設置場所",
      "社外公開サーバ・クラウドとの接続",
      "点検と更新",
    ],
  },
  {
    key: "remote",
    name: "リモートワークのルール",
    note: "使ってよい機器の申請・承認、個人の機器で扱える情報",
    criteria: [],
    criteria4: ["3-1-5-1"],
    kind: "remote",
    headings: [
      "目的と対象",
      "使用を許可する情報機器と申請・承認",
      "個人所有機器にダウンロードできる情報の区分と種類",
      "作業場所と通信の安全",
      "周知と点検",
    ],
  },
  {
    key: "vuln",
    name: "脆弱性管理の手順",
    note: "情報の収集源・頻度、対応の判断基準、役割と責任",
    criteria: [],
    criteria4: ["3-2-1-1", "3-2-1-2", "3-2-1-3"],
    kind: "vuln",
    headings: [
      "目的と対象",
      "役割と責任",
      "情報の収集源・ツール・頻度",
      "対応要否の判断基準",
      "対応の手順と期限",
      "残存状況の把握と対応履歴の点検",
    ],
  },
  {
    key: "serverroom",
    name: "サーバ室の管理ルール",
    note: "入れる人、鍵の管理者と管理方法、入退室の記録",
    criteria: [],
    criteria4: ["4-1-8-1", "4-1-8-3", "4-1-8-4"],
    kind: "serverroom",
    headings: [
      "目的と対象",
      "入場できる者",
      "施錠と専用ラック",
      "鍵の管理者と管理方法",
      "入退室の記録と保管期間",
    ],
  },
  {
    key: "media",
    name: "持込み・持出しのルール",
    note: "パソコン・スマホ・カメラ・USBメモリ（個人の物も）と機密書類",
    criteria: [],
    criteria4: ["4-1-9-1", "4-1-9-2"],
    kind: "media",
    headings: [
      "目的と対象",
      "社内への持込み",
      "社外への持出し",
      "個人所有機器（BYOD）の扱い",
      "機密書類の持出し",
      "点検",
    ],
  },
  {
    key: "crypto",
    name: "暗号化のルール",
    note: "持ち出す機器・記憶媒体と、重要な機密情報の暗号化",
    criteria: [],
    criteria4: ["4-3-1-1", "4-3-1-2"],
    kind: "crypto",
    headings: [
      "目的と対象",
      "社外に持ち出す機器・記憶媒体の暗号化",
      "重要な機密情報の暗号化",
      "暗号化の方法と鍵・パスワードの管理",
      "周知",
    ],
  },
  {
    key: "logs",
    name: "ログ管理のルール",
    note: "取得するログ（ファイアウォール・プロキシ・認証）と保存",
    criteria: [],
    criteria4: ["4-4-3-1"],
    kind: "logs",
    headings: [
      "目的と対象",
      "取得するログと項目",
      "保存期間と保存場所",
      "保存先へのアクセスと認証",
      "ログの確認",
    ],
  },
];

/** その基準で「文書名」を聞いている回答欄の番号（公式の質問事項の順） */
export function nameFieldIndex(id: string) {
  return (guidanceFor(id).official?.questions || []).findIndex((q) =>
    q.includes("文書名"),
  );
}

export type PaperCriterion = {
  id: string;
  /** 回答欄に書いた文書名（空なら未記入） */
  documentName: string;
  status: Answer["status"] | "unanswered";
};

export type PaperStatus = "ready" | "partial" | "missing" | "unknown";

/** 目標の★で、その書類が答える基準 */
export function paperCriteria(paper: Paper, target: number | null) {
  return target === 4
    ? [...paper.criteria, ...(paper.criteria4 || [])]
    : target === 3
      ? paper.criteria
      : [];
}

/** 目標の★で要る書類（★3は15種類から★3の分、★4はすべて） */
export function papersFor(target: number | null) {
  return papers.filter((p) => paperCriteria(p, target).length > 0);
}

export function paperState(
  paper: Paper,
  answers: Answer[],
  target: number | null = 3,
) {
  const byId = new Map(answers.map((a) => [a.itemId, a]));
  const rows: PaperCriterion[] = paperCriteria(paper, target).map((id) => {
    const a = byId.get(id);
    const k = nameFieldIndex(id);
    return {
      id,
      documentName: (k >= 0 ? a?.details?.texts?.[k] : "")?.trim() || "",
      status: a?.status || "unanswered",
    };
  });
  // 対象外にした基準は、書類がなくてよいので数えない
  const needed = rows.filter((r) => r.status !== "na");
  const named = needed.filter((r) => r.documentName);
  const status: PaperStatus = !needed.length
    ? "ready"
    : named.length === needed.length
      ? "ready"
      : named.length
        ? "partial"
        : needed.some((r) => r.status === "todo")
          ? "missing"
          : "unknown";
  return {
    rows,
    status,
    names: [...new Set(named.map((r) => r.documentName))],
    /** 文書名がまだ書かれていない最初の基準 */
    next: needed.find((r) => !r.documentName)?.id,
    allNa: !needed.length,
  };
}

export const paperStatusLabels: Record<PaperStatus, string> = {
  ready: "文書名あり",
  partial: "一部だけ",
  missing: "まだない",
  unknown: "未確認",
};
