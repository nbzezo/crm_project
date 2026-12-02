import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { api } from '../../api/client';
import { Button, FormError, focusRing } from '../common/ui';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { useUiStore } from '../../stores/uiStore';

export interface PersonalDriveStatus {
  available: boolean;
  connected: boolean;
  google_account: string;
  folder_url: string | null;
  documents: number;
}

export const PERSONAL_DRIVE_KEY = ['personal-drive', 'status'];

export function usePersonalDriveStatus() {
  return useQuery({
    queryKey: PERSONAL_DRIVE_KEY,
    queryFn: () => api.get<PersonalDriveStatus>('/api/personal-drive/status'),
    staleTime: 60_000,
  });
}

/**
 * Google Drive của chính người dùng (1.49.0). Kết nối xong thì trong Thư viện tài liệu,
 * người tải tệp lên có thể chuyển tệp của mình lên Drive và bản trên máy chủ được xóa.
 *
 * Đăng nhập Google là điều hướng cả trang; Google trả về `/?account=drive&drive=...`
 * và menu tài khoản tự mở lại hộp thoại này.
 */
export function PersonalDriveSettings() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const status = usePersonalDriveStatus();
  const [confirm, setConfirm] = useState(false);

  const disconnect = useMutation({
    mutationFn: () =>
      api.post<PersonalDriveStatus & { returned: number }>('/api/personal-drive/disconnect'),
    onSuccess: (data) => {
      queryClient.setQueryData(PERSONAL_DRIVE_KEY, data);
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
      setConfirm(false);
      pushToast(
        data.returned > 0
          ? `Đã ngắt kết nối. ${data.returned} tài liệu đã chia sẻ được đưa về máy chủ.`
          : 'Đã ngắt kết nối Google Drive.',
        'success'
      );
    },
  });

  const data = status.data;
  if (!data) return null;

  return (
    <section className="border-t border-tr-border p-4" aria-labelledby="personal-drive-title">
      <h3 id="personal-drive-title" className="mb-1 text-sm font-semibold text-tr-text">
        Google Drive của tôi
      </h3>
      {!data.available ? (
        <p className="text-sm text-tr-subtle">
          Quản trị viên chưa bật lưu trữ Google Drive cho CRM.
        </p>
      ) : data.connected ? (
        <div className="space-y-2 text-sm">
          <p className="text-tr-subtle">
            Đã kết nối <span className="font-medium text-tr-text">{data.google_account}</span>.{' '}
            {data.documents > 0
              ? `${data.documents} tài liệu của bạn đang nằm trên Drive.`
              : 'Chưa có tài liệu nào trên Drive.'}
          </p>
          {data.folder_url ? (
            <p>
              <a
                href={data.folder_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-tr-primary hover:underline"
              >
                Mở thư mục WorkFlow CRM
                <ExternalLink size={14} aria-hidden />
              </a>
            </p>
          ) : null}
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            Ngắt kết nối
          </Button>
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <p className="text-tr-subtle">
            Kết nối tài khoản Google để chuyển tài liệu bạn tải lên sang Drive của bạn, sắp theo
            từng khách hàng. Bạn mở được tệp trực tiếp trên Drive; đồng nghiệp có quyền vẫn tải về
            qua CRM như cũ.
          </p>
          <a
            href="/api/personal-drive/oauth/start"
            className={`inline-flex min-h-[44px] items-center rounded-control bg-tr-primary px-3 py-1.5 text-sm font-medium text-tr-on-primary shadow-sm hover:bg-tr-primary-hover fine:min-h-[32px] ${focusRing}`}
          >
            Kết nối Google Drive
          </a>
        </div>
      )}
      <FormError error={disconnect.error} />
      <ConfirmDialog
        open={confirm}
        title="Ngắt kết nối Google Drive?"
        message="CRM sẽ không còn đọc được tệp trên Drive của bạn."
        details={[
          'Tài liệu đã chia sẻ với người khác được đưa về máy chủ ngay.',
          'Tài liệu riêng tư vẫn nằm trên Drive của bạn; người có quyền xem vẫn tải về được.',
          'Tệp trên Drive của bạn không bị xóa.',
        ]}
        confirmLabel="Ngắt kết nối"
        pending={disconnect.isPending}
        onConfirm={() => disconnect.mutate()}
        onCancel={() => setConfirm(false)}
      />
    </section>
  );
}
