'use client';

import { useRouter } from 'next/navigation';
import { RoomApi } from '@/lib/api';
import { confirm, message } from '@/lib/feedback';
import { useWorkspace } from '@/components/WorkspaceProvider';

export function useDeleteRoom() {
  const router = useRouter();
  const { refreshRooms } = useWorkspace();

  async function deleteRoom(
    roomId: string,
    roomName: string,
    options?: { activeRoomId?: string },
  ): Promise<boolean> {
    const ok = await confirm({
      title: '删除群聊',
      content: `确认删除群聊「${roomName}」？聊天记录将不可恢复。`,
      okText: '删除',
      danger: true,
    });
    if (!ok) {
      return false;
    }
    try {
      await RoomApi.remove(roomId);
      await refreshRooms();
      if (options?.activeRoomId === roomId) {
        router.replace('/chat');
      }
      return true;
    } catch (err) {
      message.error((err as Error).message);
      return false;
    }
  }

  return { deleteRoom };
}
