import type { Metadata } from 'next';
import WorkspaceRoot from '@/components/WorkspaceRoot';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Square',
  description: 'AI 聚合群聊平台',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <WorkspaceRoot>{children}</WorkspaceRoot>
      </body>
    </html>
  );
}
