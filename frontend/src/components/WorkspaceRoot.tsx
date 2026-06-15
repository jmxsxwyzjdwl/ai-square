'use client';

import FeedbackProvider from '@/components/feedback/FeedbackProvider';
import { WorkspaceProvider } from './WorkspaceProvider';

export default function WorkspaceRoot({ children }: { children: React.ReactNode }) {
  return (
    <FeedbackProvider>
      <WorkspaceProvider>{children}</WorkspaceProvider>
    </FeedbackProvider>
  );
}
