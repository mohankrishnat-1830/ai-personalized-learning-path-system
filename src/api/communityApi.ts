import { apiClient } from './client';
import type { ApiResponse } from '../types/auth';
import type {
  CertificateItem,
  ChatAttachment,
  ChatMessage,
  CommunityPost,
  ConversationThread,
  GroupChannel,
  GroupResource,
  GroupSession,
  PeerStudent,
  PlatformEvent,
  StudyGroup,
  StudyGroupMember,
} from '../types/platform';

type RawDoc = Record<string, unknown>;

function normalizeId<T extends RawDoc>(doc: T): T & { id: string } {
  const resolved = String(doc.id || doc._id || '');
  return { ...doc, id: resolved };
}

export async function fetchCommunityPosts(tag?: string): Promise<CommunityPost[]> {
  const res = await apiClient.get<ApiResponse<{ posts: RawDoc[] }>>('/community/posts', {
    params: tag && tag !== 'all' ? { tag } : undefined,
  });
  return res.data.data.posts.map((p) => normalizeId(p) as unknown as CommunityPost);
}

export async function createCommunityPost(payload: { content: string; tag: string }): Promise<CommunityPost> {
  const res = await apiClient.post<ApiResponse<{ post: RawDoc }>>('/community/posts', payload);
  return normalizeId(res.data.data.post) as unknown as CommunityPost;
}

export async function toggleLikePost(postId: string): Promise<{ liked: boolean; like_count: number }> {
  const res = await apiClient.post<ApiResponse<{ liked: boolean; like_count: number }>>(
    `/community/posts/${postId}/like`,
  );
  return res.data.data;
}

export async function addPostComment(postId: string, text: string): Promise<void> {
  await apiClient.post(`/community/posts/${postId}/comment`, { text });
}

export async function deleteAdminCommunityPost(postId: string): Promise<void> {
  await apiClient.delete(`/admin/community/posts/${postId}`);
}

export async function fetchPeers(): Promise<PeerStudent[]> {
  const res = await apiClient.get<ApiResponse<{ peers: PeerStudent[] }>>('/community/peers');
  return res.data.data.peers;
}

export async function fetchConversations(): Promise<{
  dms: ConversationThread[];
  groups: ConversationThread[];
  online_user_ids: string[];
}> {
  const res = await apiClient.get<
    ApiResponse<{ dms: ConversationThread[]; groups: ConversationThread[]; online_user_ids: string[] }>
  >('/community/conversations');
  return res.data.data;
}

export async function toggleFollowPeer(peerId: string): Promise<{ following: boolean }> {
  const res = await apiClient.post<ApiResponse<{ following: boolean }>>(`/community/peers/${peerId}/follow`);
  return res.data.data;
}

export async function fetchDirectMessages(peerId: string): Promise<ChatMessage[]> {
  const res = await apiClient.get<ApiResponse<{ messages: RawDoc[] }>>(`/community/chat/${peerId}`);
  return res.data.data.messages.map((m) => normalizeId(m) as unknown as ChatMessage);
}

export async function markPeerChatRead(peerId: string): Promise<{ marked_count: number; read_at: string }> {
  const res = await apiClient.post<ApiResponse<{ marked_count: number; read_at: string }>>(
    `/community/chat/${peerId}/read`,
  );
  return res.data.data;
}

export async function uploadChatAttachment(file: File): Promise<ChatAttachment> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiClient.post<ApiResponse<{ attachment: ChatAttachment }>>(
    '/community/upload',
    formData,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
  return res.data.data.attachment;
}

export async function sendDirectMessage(
  peerId: string,
  text: string,
  options?: {
    reply_to_id?: string;
    message_type?: 'text' | 'code' | 'note' | 'file' | 'image';
    attachment?: ChatAttachment | null;
  },
): Promise<ChatMessage> {
  const res = await apiClient.post<ApiResponse<{ message: RawDoc }>>(`/community/chat/${peerId}`, {
    text,
    ...(options || {}),
  });
  return normalizeId(res.data.data.message) as unknown as ChatMessage;
}

export async function toggleChatMessageReaction(
  scope: 'dm' | 'group',
  messageId: string,
  emoji: string,
): Promise<{ message_id: string; reactions: Record<string, string[]> }> {
  const res = await apiClient.post<ApiResponse<{ message_id: string; reactions: Record<string, string[]> }>>(
    `/community/messages/${scope}/${messageId}/react`,
    { emoji },
  );
  return res.data.data;
}

export async function deleteChatMessage(scope: 'dm' | 'group', messageId: string): Promise<void> {
  await apiClient.delete(`/community/messages/${scope}/${messageId}`);
}

export async function fetchStudyGroups(): Promise<StudyGroup[]> {
  const res = await apiClient.get<ApiResponse<{ groups: RawDoc[] }>>('/community/groups');
  return res.data.data.groups.map((g) => normalizeId(g) as unknown as StudyGroup);
}

export async function createStudyGroup(payload: {
  name: string;
  topic: string;
  description: string;
  course_id?: string;
  course_title?: string;
  difficulty?: string;
  schedule_summary?: string;
  goals?: string[];
}): Promise<StudyGroup> {
  const res = await apiClient.post<ApiResponse<{ group: RawDoc }>>('/community/groups', payload);
  return normalizeId(res.data.data.group) as unknown as StudyGroup;
}

export async function toggleJoinStudyGroup(groupId: string): Promise<{ joined: boolean; member_count: number }> {
  const res = await apiClient.post<ApiResponse<{ joined: boolean; member_count: number }>>(
    `/community/groups/${groupId}/join`,
  );
  return res.data.data;
}

export async function fetchGroupMessages(groupId: string, channel?: GroupChannel): Promise<ChatMessage[]> {
  const res = await apiClient.get<ApiResponse<{ messages: RawDoc[] }>>(`/community/groups/${groupId}/messages`, {
    params: channel ? { channel } : undefined,
  });
  return res.data.data.messages.map((m) => normalizeId(m) as unknown as ChatMessage);
}

export async function sendGroupMessage(
  groupId: string,
  text: string,
  options?: {
    channel?: GroupChannel;
    reply_to_id?: string;
    message_type?: 'text' | 'code' | 'note' | 'file' | 'image';
    attachment?: ChatAttachment | null;
  },
): Promise<ChatMessage> {
  const res = await apiClient.post<ApiResponse<{ message: RawDoc }>>(`/community/groups/${groupId}/messages`, {
    text,
    ...(options || {}),
  });
  return normalizeId(res.data.data.message) as unknown as ChatMessage;
}

export async function fetchGroupMembers(groupId: string): Promise<StudyGroupMember[]> {
  const res = await apiClient.get<ApiResponse<{ members: StudyGroupMember[] }>>(
    `/community/groups/${groupId}/members`,
  );
  return res.data.data.members;
}

export async function fetchGroupResources(groupId: string): Promise<GroupResource[]> {
  const res = await apiClient.get<ApiResponse<{ resources: RawDoc[] }>>(
    `/community/groups/${groupId}/resources`,
  );
  return res.data.data.resources.map((r) => normalizeId(r) as unknown as GroupResource);
}

export async function createGroupResource(
  groupId: string,
  payload: { title: string; kind: 'note' | 'code' | 'link'; content?: string; url?: string },
): Promise<GroupResource> {
  const res = await apiClient.post<ApiResponse<{ resource: RawDoc }>>(
    `/community/groups/${groupId}/resources`,
    payload,
  );
  return normalizeId(res.data.data.resource) as unknown as GroupResource;
}

export async function deleteGroupResource(groupId: string, resourceId: string): Promise<void> {
  await apiClient.delete(`/community/groups/${groupId}/resources/${resourceId}`);
}

export async function fetchGroupSessions(groupId: string): Promise<GroupSession[]> {
  const res = await apiClient.get<ApiResponse<{ sessions: RawDoc[] }>>(
    `/community/groups/${groupId}/sessions`,
  );
  return res.data.data.sessions.map((s) => normalizeId(s) as unknown as GroupSession);
}

export async function createGroupSession(
  groupId: string,
  payload: { title: string; agenda?: string; scheduled_date: string; time_label?: string },
): Promise<GroupSession> {
  const res = await apiClient.post<ApiResponse<{ session: RawDoc }>>(
    `/community/groups/${groupId}/sessions`,
    payload,
  );
  return normalizeId(res.data.data.session) as unknown as GroupSession;
}

export async function fetchEvents(): Promise<PlatformEvent[]> {
  const res = await apiClient.get<ApiResponse<{ events: RawDoc[] }>>('/events');
  return res.data.data.events.map((e) => normalizeId(e) as unknown as PlatformEvent);
}

export async function registerForEvent(eventId: string): Promise<void> {
  await apiClient.post(`/events/${eventId}/register`);
}

export async function fetchMyCertificates(): Promise<CertificateItem[]> {
  const res = await apiClient.get<ApiResponse<{ certificates: RawDoc[] }>>('/events/certificates');
  return res.data.data.certificates.map((c) => normalizeId(c) as unknown as CertificateItem);
}

export async function createAdminEvent(payload: {
  title: string;
  type: string;
  mode: string;
  start_date: string;
  description: string;
}): Promise<PlatformEvent> {
  const res = await apiClient.post<ApiResponse<{ event: RawDoc }>>('/admin/events', payload);
  return normalizeId(res.data.data.event) as unknown as PlatformEvent;
}

export async function deleteAdminEvent(eventId: string): Promise<void> {
  await apiClient.delete(`/admin/events/${eventId}`);
}

export async function issueAdminEventCertificates(eventId: string): Promise<{ issued_count: number }> {
  const res = await apiClient.post<ApiResponse<{ issued_count: number }>>(
    `/admin/events/${eventId}/issue-certificates`,
  );
  return res.data.data;
}
