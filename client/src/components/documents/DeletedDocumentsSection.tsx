import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, Send } from 'lucide-react';
import { api } from '../../api/client';
import { Badge } from '../common/Badge';
import { Button, Textarea } from '../common/ui';
import { formatBytes } from '../crm/DocumentUpload';
import { formatDate, formatDateTime } from '../../lib/format';
import { useUiStore } from '../../stores/uiStore';

/*
 * Tai lieu da xoa vinh vien con trong han khoi phuc (1.48.0).
 *
 * Nguoi dung khong tu khoi phuc duoc — chi gui YEU CAU, quan tri duyet. Chu tren man nay
 * co y khong nhac toi noi luu ban sao: nguoi dung chi can biet "con khoi phuc duoc toi
 * ngay ..." va "dang cho quan tri duyet".
 */

export interface DeletedDocument {
  id: number;
  name: string;
  file_name: string;
  size: number;
  customer_name: string | null;
  owner_name: string | null;
  deleted_at: string;
  restorable_until: string;
  request: {
    id: number;
    status: 'pending' | 'approved' | 'rejected';
    decision_note: string;
    created_at: string;
  } | null;
}

export const DELETED_DOCUMENTS_KEY = ['documents', 'deleted'];

function RequestForm({ item, onDone }: { item: DeletedDocument; onDone: () => void }) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const [reason, setReason] = useState('');
  const send = useMutation({
    mutationFn: () =>
      api.post(`/api/documents/deleted/${item.id}/restore-request`, { reason: reason.trim() }),
    onSuccess: () => {
      pushToast('Đã gửi yêu cầu khôi phục — chờ quản trị viên duyệt', 'success');
      void queryClient.invalidateQueries({ queryKey: DELETED_DOCUMENTS_KEY });
      onDone();
    },
  });
  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <Textarea
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="Lý do cần khôi phục (không bắt buộc)"
        aria-label={`Lý do khôi phục ${item.name}`}
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" type="submit" disabled={send.isPending}>
          <Send size={14} aria-hidden="true" /> Gửi yêu cầu
        </Button>
        <Button size="sm" type="button" onClick={onDone}>
          Hủy
        </Button>
      </div>
    </form>
  );
}

function RequestStatus({ request }: { request: NonNullable<DeletedDocument['request']> }) {
  if (request.status === 'pending') return <Badge tone="warning">Đang chờ duyệt</Badge>;
  if (request.status === 'approved') return <Badge tone="success">Đã khôi phục</Badge>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone="danger">Bị từ chối</Badge>
      {request.decision_note && (
        <span className="text-xs text-tr-subtle">{request.decision_note}</span>
      )}
    </span>
  );
}

/** Hien duoi Thung rac. Khong co muc nao thi khong ve gi. */
export function DeletedDocumentsSection() {
  const [openId, setOpenId] = useState<number | null>(null);
  const { data = [] } = useQuery({
    queryKey: DELETED_DOCUMENTS_KEY,
    queryFn: () => api.get<DeletedDocument[]>('/api/documents/deleted'),
  });
  if (data.length === 0) return null;

  return (
    <section
      id="deleted-documents"
      aria-labelledby="deleted-documents-title"
      className="rounded-panel border border-tr-border bg-tr-panel p-3.5 sm:p-4"
    >
      <header className="mb-2 flex items-center gap-2">
        <History size={16} className="text-tr-muted" aria-hidden="true" />
        <h2 id="deleted-documents-title" className="text-base font-semibold text-tr-text">
          Đã xóa vĩnh viễn
        </h2>
      </header>
      <p className="mb-3 text-sm text-tr-subtle">
        Trong 30 ngày sau khi xóa vĩnh viễn, bạn có thể gửi yêu cầu khôi phục. Quản trị viên duyệt
        xong, tài liệu sẽ trở lại thư viện.
      </p>
      <ul className="divide-y divide-tr-border">
        {data.map((item) => {
          const canRequest = !item.request || item.request.status === 'rejected';
          return (
            <li key={item.id} className="py-2.5">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-tr-text">{item.name}</p>
                  <p className="text-xs text-tr-subtle">
                    {[
                      item.customer_name,
                      item.owner_name,
                      formatBytes(item.size),
                      `Xóa lúc ${formatDateTime(item.deleted_at)}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-xs text-tr-muted">
                    Còn khôi phục được đến {formatDate(item.restorable_until)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {item.request && <RequestStatus request={item.request} />}
                  {canRequest && openId !== item.id && (
                    <Button size="sm" onClick={() => setOpenId(item.id)}>
                      <Send size={14} aria-hidden="true" />
                      {item.request ? 'Gửi lại yêu cầu' : 'Yêu cầu khôi phục'}
                    </Button>
                  )}
                </div>
              </div>
              {openId === item.id && <RequestForm item={item} onDone={() => setOpenId(null)} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
