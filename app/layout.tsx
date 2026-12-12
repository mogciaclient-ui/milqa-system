import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";
export const metadata: Metadata = {
  title: "milqa. | セキュリティを、ひとつずつ。",
  description: "会社のセキュリティ対策を、わかりやすく。",
  icons: { icon: "/milqa-favicon.svg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
