/**
 * ★3・★4で「年1回以上」実施・点検が求められる評価基準。予定・お知らせの候補に出す。
 * 公式（SCS-400）の評価基準の文に「年1回以上」があるものだけを並べている。
 * ★4で増える基準は、目標★4のときだけ候補に出る（予定の画面で、目標の基準にあるものだけに絞る）。
 * 月1回以上の基準（3-2-1-5・4-4-3-3）は、年1回の候補には入れない。
 */
export const periodicChecks = [
  { id: "1-2-1-3", title: "体制と連絡先の点検" },
  { id: "2-1-1-2", title: "外部システム一覧の点検" },
  { id: "3-1-1-4", title: "機器・ソフトの管理ルールが守られているかの点検" },
  { id: "3-1-4-2", title: "情報の管理ルールの点検" },
  { id: "4-2-2-1", title: "事故対応の研修（全員）" },
  { id: "4-2-2-3", title: "事故対応の研修内容の点検" },
  { id: "6-1-1-4", title: "事故時の体制（連絡先・役割）の点検" },
  { id: "6-1-1-6", title: "事故の事例と対策を社内に共有" },
  // ★4で増える基準
  { id: "1-1-1-2", title: "関係する法令・基準の改定の確認" },
  { id: "1-3-1-4", title: "セキュリティ対応方針の点検" },
  { id: "1-4-1-1", title: "対策推進計画の役員への報告・承認" },
  { id: "2-1-3-1", title: "取引先のセキュリティ対策状況の確認" },
  { id: "3-1-1-7", title: "機器・ソフト・スマホ・設定情報の台帳の点検" },
  { id: "3-1-2-4", title: "ネットワーク図の点検" },
  { id: "3-1-4-4", title: "機密区分ごとの情報管理の点検" },
  { id: "3-1-4-6", title: "退職時などの回収状況の点検" },
  { id: "3-1-5-3", title: "リモートワークのルールの点検" },
  { id: "4-1-7-2", title: "アクセス権の棚卸" },
  { id: "4-1-9-3", title: "持込み・持出しのルールの点検" },
  { id: "4-2-1-2", title: "職場ごとの重要ルール・リスクの周知" },
  { id: "4-2-1-3", title: "意識向上の教育（全員）" },
  { id: "4-2-1-5", title: "教育・研修の内容の点検" },
  { id: "5-1-2-2", title: "パソコンのソフトのインストール状況の点検" },
] as const;

export const periodicPlanTitle = (id: string, title: string) =>
  `【${id}】${title}`;

/** 予定のタイトルから基準番号を取り出す（候補から入れた予定だけ） */
export function periodicIdOf(planTitle: string) {
  return /^【(\d-\d-\d+-\d+)】/.exec(planTitle)?.[1] || null;
}

const addDays = (day: string, days: number) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const addYear = (day: string) => {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
};

/**
 * 次にやる日の目安。前回の実施日があればその1年後、
 * 1年後がもう過ぎていれば2週間後、前回がわからなければ1か月後。
 */
export function suggestedDate(lastDate: string | undefined, today: string) {
  if (!lastDate) return addDays(today, 30);
  const next = addYear(lastDate);
  return next < today ? addDays(today, 14) : next;
}
