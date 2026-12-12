"use client";
import {
  japanDay,
  shiftMonth,
  calendarCells,
} from "../lib/preparation/calendar";
import { useState, type ReactNode } from "react";
import {
  Star,
  Folder,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
export const categoryPalette = [
  "#fff3c4",
  "#fbe3da",
  "#e0e9fc",
  "#dcefe4",
  "#ece4fa",
  "#f9e2ed",
];
export const categoryInk = [
  "#f1b600",
  "#e67860",
  "#5e89ed",
  "#3aa37d",
  "#9b78d8",
  "#df88b0",
];
export function WorkspaceBanner({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <section className="workspace-banner">
      <span className="workspace-banner-icon">
        <Icon size={25} />
      </span>
      <div className="workspace-banner-copy">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="workspace-banner-actions">{children}</div>}
      <span className="banner-spark" aria-hidden="true">
        ✦
      </span>
      <span className="banner-star" aria-hidden="true">
        ★
      </span>
    </section>
  );
}
export function WorkspaceStat({
  label,
  value,
  note,
  symbol = "★",
  tone = "yellow",
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  symbol?: string;
  tone?: string;
}) {
  return (
    <section className="card workspace-stat">
      <span className={`stat-symbol ${tone}`} aria-hidden="true">
        {symbol}
      </span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
        {note && <small>{note}</small>}
      </div>
    </section>
  );
}
export function WorkspaceEmpty({
  kind = "star",
  title,
  children,
}: {
  kind?: "star" | "folder" | "calendar";
  title: string;
  children: ReactNode;
}) {
  const Icon =
    kind === "folder" ? Folder : kind === "calendar" ? CalendarDays : Star;
  return (
    <div className={`workspace-empty ${kind}`}>
      <div className="empty-illustration" aria-hidden="true">
        <Icon size={88} strokeWidth={1.2} />
        {kind !== "star" && <Star className="empty-small-star" size={26} />}
        <span>✦</span>
        <i>✦</i>
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function WorkspaceSkeleton() {
  return (
    <div
      className="workspace-loading"
      role="status"
      aria-label="準備状況を読み込んでいます"
      aria-busy="true"
    >
      <section className="loading-banner">
        <Star size={38} fill="#f8c400" />
        <div>
          <h1>準備状況を読み込んでいます</h1>
          <p>回答と★の基準を照らし合わせています。しばらくお待ちください。</p>
        </div>
        <span aria-hidden="true">✦</span>
      </section>
      <div className="loading-metrics">
        {[0, 1, 2, 3].map((i) => (
          <div className="card skeleton-card" key={i}>
            <i />
            <b />
            <i />
          </div>
        ))}
      </div>
      <div className="loading-columns">
        {[0, 1].map((i) => (
          <div className="card skeleton-card" key={i}>
            <i />
            {[0, 1, 2, 3, 4].map((j) => (
              <i key={j} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
export function WorkspaceCalendar({
  now,
  entries,
  selected,
  onSelect,
}: {
  now: number;
  entries: { title: string; date: string; done: boolean }[];
  selected: string;
  onSelect: (day: string) => void;
}) {
  const today = japanDay(now);
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [year, m] = month.split("-").map(Number);
  function move(offset: number) {
    setMonth((value) => shiftMonth(value, offset));
    onSelect("");
  }
  return (
    <section className="workspace-calendar" aria-label="予定のカレンダー">
      <header>
        <h2>
          {year}年{m}月
        </h2>
        <div>
          <button aria-label="前の月" onClick={() => move(-1)}>
            <ChevronLeft size={17} />
          </button>
          <button aria-label="次の月" onClick={() => move(1)}>
            <ChevronRight size={17} />
          </button>
        </div>
      </header>
      <div className="calendar-week" aria-hidden="true">
        {["日", "月", "火", "水", "木", "金", "土"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="calendar-days">
        {calendarCells(month).map((day, i) => {
          if (!day) return <span key={`blank-${i}`} />;
          const events = entries.filter((e) => e.date === day),
            number = Number(day.slice(-2));
          return (
            <button
              key={day}
              aria-label={`${year}年${m}月${number}日${events.length ? `・予定${events.length}件` : ""}`}
              aria-pressed={selected === day}
              className={`${day === today ? "today" : ""} ${selected === day ? "selected" : ""}`}
              onClick={() => onSelect(selected === day ? "" : day)}
            >
              {number}
              {events.length > 0 && (
                <small aria-hidden="true">{events.length}</small>
              )}
            </button>
          );
        })}
      </div>
      {selected && (
        <button
          className="text-button calendar-clear"
          onClick={() => onSelect("")}
        >
          日付の絞り込みを解除
        </button>
      )}
    </section>
  );
}
