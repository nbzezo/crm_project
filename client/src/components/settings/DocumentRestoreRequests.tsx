import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { api } from '../../api/client';
import { Badge } from '../common/Badge';
import { Button, Input, Panel } from '../common/ui';
import { formatBytes } from '../crm/DocumentUpload';
import { formatDate, formatDateTime } from '../../lib/format';
import { useUiStore } from '../../stores/uiStore';

/*
 * Hang cho duyet yeu cau khoi phuc tai lieu da xoa vinh vien (1.48.0). Duyet thi may chu
 * lay tep tu ban sao tren Google Drive ve va dung lai tai lieu cho nguoi yeu cau.
 */

interface RestoreRequest {
  id: number;
  document_name: string;
  file_name: string | null;
  size: number | null;
  customer_name: string | null;
  owner_name: string | null;
  deleted_at: string | null;
  restorable_until: string | null;
  requested_by_name: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by_name: string;
  decision_note: string;
  created_at: string;
  decided_at: string | null;
}

const QUERY_KEY = ['drive-backup', 'restore-requests'];

function PendingRow({ request }: { request: RestoreRequest }) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: ['drive-backup', 'config'] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };
  const approve = useMutation({
    mutationFn: () => api.post(`/api/drive-backup/restore-requests/${request.id}/approve`),
    onSuccess: () => {
      pushToast(`Đã khôi phục “${request.document_name}”`, 'success');
      refresh();
    },
  });
  const reject = useMutation({
    mutationFn: () =>
      api.post(`/api/drive-backup/restore-requests/${request.id}/reject`, { note: note.trim() }),
    onSuccess: () => {
      pushToast('Đã từ chối yêu cầu', 'success');
      refresh();
    },
  });
  const busy = approve.isPending || reject.isPending;

  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-tr-text">{request.document_name}</p>
          <p className="text-xs text-tr-subtle">
            {[
              request.customer_name,
              request.owner_name && `Người tải lên: ${request.owner_name}`,
              request.size != null && formatBytes(request.size),
              request.deleted_at && `Xóa lúc ${formatDateTime(request.deleted_at)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="text-xs text-tr-subtle">
            <span className="font-medium text-tr-text">{request.requested_by_name}</span> gửi lúc{' '}
            {formatDateTime(request.created_at)}
            {request.restorable_until && ` · hạn khôi phục ${formatDate(request.restorable_until)}`}
          </p>
          {request.reason && <p className="mt-1 text-sm text-tr-text">“{request.reason}”</p>}
        </div>
        {!rejecting && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" disabled={busy} onClick={() => approve.mutate()}>
              <Check size={14} aria-hidden="true" /> Duyệt khôi phục
            </Button>
            <Button size="sm" disabled={busy} onClick={() => setRejecting(true)}>
              <X size={14} aria-hidden="true" /> Từ chối
            </Button>
          </div>
        )}
      </div>
      {rejecting && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            reject.mutate();
          }}
        >
          <Input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={1000}
            placeholder="Lý do từ chối (người yêu cầu sẽ thấy)"
            aria-label={`Lý do từ chối khôi phục ${request.document_name}`}
            className="min-w-0 flex-1"
          />
          <Button size="sm" variant="danger" type="submit" disabled={busy}>
            Từ chối
          </Button>
          <Button size="sm" type="button" onClick={() => setRejecting(false)}>
            Hủy
          </Button>
        </form>
      )}
    </li>
  );
}

export function DocumentRestoreRequests() {
  const { data = [] } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api.get<RestoreRequest[]>('/api/drive-backup/restore-requests'),
  });
  const pending = data.filter((r) => r.status === 'pending');
  const decided = data.filter((r) => r.status !== 'pending');

  return (
    <Panel
      title="Yêu cầu khôi phục tài liệu"
      action={pending.length > 0 ? <Badge tone="warning">{pending.length} đang chờ</Badge> : null}
    >
      <div id="restore-requests" className="space-y-3">
        <p className="text-sm text-tr-subtle">
          Người dùng gửi yêu cầu khôi phục tài liệu đã xóa vĩnh viễn trong vòng 30 ngày. Duyệt thì
          CRM lấy tệp từ bản sao lưu trên Google Drive về máy chủ. Người dùng không thấy bản sao
          lưu, chỉ nhận thông báo kết quả.
        </p>
        {pending.length === 0 ? (
          <p className="text-sm text-tr-muted">Không có yêu cầu nào đang chờ.</p>
        ) : (
          <ul className="divide-y divide-tr-border">
            {pending.map((request) => (
              <PendingRow key={request.id} request={request} />
            ))}
          </ul>
        )}
        {decided.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium text-tr-subtle">
              Đã xử lý trong 30 ngày qua ({decided.length})
            </summary>
            <ul className="mt-2 divide-y divide-tr-border">
              {decided.map((request) => (
                <li key={request.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <Badge tone={request.status === 'approved' ? 'success' : 'danger'}>
                    {request.status === 'approved' ? 'Đã duyệt' : 'Từ chối'}
                  </Badge>
                  <span className="min-w-0 flex-1 text-tr-text">{request.document_name}</span>
                  <span className="text-xs text-tr-subtle">
                    {request.requested_by_name}
                    {request.decided_by_name && ` → ${request.decided_by_name}`}
                    {request.decided_at && ` · ${formatDateTime(request.decided_at)}`}
                    {request.decision_note && ` · ${request.decision_note}`}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Panel>
  );
}
