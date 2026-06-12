import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Square',
  description: 'AI 聚合群聊平台',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
