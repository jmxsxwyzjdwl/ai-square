export type MessageType = 'success' | 'error' | 'warning' | 'info';

export interface ConfirmOptions {
  title?: string;
  content: string;
  okText?: string;
  cancelText?: string;
  /** 危险操作（删除等），确定按钮为红色 */
  danger?: boolean;
}

type ConfirmHandler = (options: ConfirmOptions) => Promise<boolean>;
type MessageHandler = (type: MessageType, content: string) => void;

let confirmHandler: ConfirmHandler | null = null;
let messageHandler: MessageHandler | null = null;

export function registerFeedback(handlers: {
  confirm: ConfirmHandler;
  message: MessageHandler;
}) {
  confirmHandler = handlers.confirm;
  messageHandler = handlers.message;
}

export function unregisterFeedback() {
  confirmHandler = null;
  messageHandler = null;
}

export function confirm(options: ConfirmOptions): Promise<boolean> {
  if (!confirmHandler) {
    console.warn('[feedback] confirm called before FeedbackProvider mounted');
    return Promise.resolve(false);
  }
  return confirmHandler(options);
}

export const message = {
  success: (content: string) => messageHandler?.('success', content),
  error: (content: string) => messageHandler?.('error', content),
  warning: (content: string) => messageHandler?.('warning', content),
  info: (content: string) => messageHandler?.('info', content),
};
