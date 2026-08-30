import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TikTok 视觉选片流水线",
  description: "自动浏览 TikTok、过滤真实猫视频并逐条加入发布队列。",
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
