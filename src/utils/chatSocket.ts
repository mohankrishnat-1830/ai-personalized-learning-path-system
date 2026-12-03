export interface ChatSocketEvent {
  type:
    | 'presence:snapshot'
    | 'presence:update'
    | 'typing'
    | 'chat:message'
    | 'chat:read'
    | 'chat:reaction'
    | 'chat:delete'
    | 'pong'
    | 'error';
  user_id?: string;
  online?: boolean;
  online_user_ids?: string[];
  scope?: 'dm' | 'group';
  target_id?: string;
  user_name?: string;
  is_typing?: boolean;
  sender_id?: string;
  recipient_id?: string;
  group_id?: string;
  reader_id?: string;
  peer_id?: string;
  read_at?: string;
  message_id?: string;
  reactions?: Record<string, string[]>;
  message?: Record<string, unknown>;
}

export function buildChatWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/v1/ws/chat`;
}
