import { redirect } from 'next/navigation';

/** 首页与侧边栏群聊列表重复，统一进入聊天工作区 */
export default function HomePage() {
  redirect('/chat');
}
