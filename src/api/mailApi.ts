import { apiClient } from './client';
import type { ApiResponse } from '../types/auth';
import type {
  MailAttachment,
  MailBroadcastOption,
  MailCounts,
  MailFolder,
  MailMessage,
  MailRecipientOption,
  MailThreadSummary,
} from '../types/platform';

export async function fetchMailRecipients(q?: string): Promise<{
  recipients: MailRecipientOption[];
  broadcast_options: MailBroadcastOption[];
}> {
  const res = await apiClient.get<
    ApiResponse<{ recipients: MailRecipientOption[]; broadcast_options: MailBroadcastOption[] }>
  >('/mail/recipients', { params: q ? { q } : undefined });
  return res.data.data;
}

export async function uploadMailAttachment(file: File): Promise<MailAttachment> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiClient.post<ApiResponse<{ attachment: MailAttachment }>>('/mail/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.data.attachment;
}

export async function fetchMailMessages(params?: {
  folder?: MailFolder;
  q?: string;
  label?: string;
}): Promise<{
  messages: MailMessage[];
  threads: MailThreadSummary[];
  counts: MailCounts;
  folder: string;
}> {
  const res = await apiClient.get<
    ApiResponse<{
      messages: MailMessage[];
      threads: MailThreadSummary[];
      counts: MailCounts;
      folder: string;
    }>
  >('/mail/messages', { params });
  return res.data.data;
}

export async function fetchMailThread(
  threadId: string,
  markRead = true,
): Promise<{
  thread_id: string;
  messages: MailMessage[];
  counts: MailCounts;
}> {
  const res = await apiClient.get<
    ApiResponse<{ thread_id: string; messages: MailMessage[]; counts: MailCounts }>
  >(`/mail/threads/${threadId}`, { params: { mark_read: markRead ? 'true' : 'false' } });
  return res.data.data;
}

export async function sendMailMessage(payload: {
  to?: string[];
  cc?: string[];
  bcc?: string[];
  broadcast_group?: string;
  subject: string;
  body: string;
  thread_id?: string;
  in_reply_to?: string;
  draft_id?: string;
  labels?: string[];
  attachments?: MailAttachment[];
}): Promise<{ message: MailMessage; counts: MailCounts }> {
  const res = await apiClient.post<ApiResponse<{ message: MailMessage; counts: MailCounts }>>(
    '/mail/send',
    payload,
  );
  return res.data.data;
}

export async function saveMailDraft(payload: {
  draft_id?: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject?: string;
  body?: string;
  thread_id?: string;
  attachments?: MailAttachment[];
}): Promise<{ draft: MailMessage; counts: MailCounts }> {
  const res = await apiClient.post<ApiResponse<{ draft: MailMessage; counts: MailCounts }>>(
    '/mail/drafts',
    payload,
  );
  return res.data.data;
}

export async function updateMailMessageState(
  messageId: string,
  payload: {
    is_read?: boolean;
    is_starred?: boolean;
    is_important?: boolean;
    folder?: string;
    labels?: string[];
  },
): Promise<{ message: MailMessage; counts: MailCounts }> {
  const res = await apiClient.patch<ApiResponse<{ message: MailMessage; counts: MailCounts }>>(
    `/mail/messages/${messageId}`,
    payload,
  );
  return res.data.data;
}

export async function deleteMailMessage(
  messageId: string,
): Promise<{ deleted: boolean; counts: MailCounts }> {
  const res = await apiClient.delete<ApiResponse<{ deleted: boolean; counts: MailCounts }>>(
    `/mail/messages/${messageId}`,
  );
  return res.data.data;
}
