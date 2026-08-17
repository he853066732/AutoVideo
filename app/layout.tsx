import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "拾光台｜PTT 全站热点搬运工作台",
  description: "动态发现 PTT 全部热门看板，自动截图、生成横竖成片并投递邮箱。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
