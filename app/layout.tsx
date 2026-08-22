import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "拾光台｜视频制作与交付工作台",
  description: "管理热点与可爱动物素材，生成横竖双版成片并通过邮箱交付。",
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
