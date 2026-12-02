/**
 * Cấu hình module chấm điểm.
 *
 * Hai ngưỡng "nguội" cố tình nằm cạnh nhau để người dùng thấy chúng là hai thứ khác nhau:
 * *nguội tương tác 14 ngày* là của Tổng quan (không đổi ở đây), còn *điểm quá hạn* là của
 * module này.
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { Field, FormError, Input, Select, Skeleton } from '../common/ui';
import { useUiStore } from '../../stores/uiStore';
import { SaveBar } from '../settings/SettingsKit';
import { useSettingsDirty } from '../settings/settingsDirty';
import { formatVNDInput, parseVNDInput } from '../../lib/format';
import { Link } from 'react-router';
import type { ScoringSettings as Settings } from '../../types';

export function ScoringSettings() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const [draft, setDraft] = useState<Settings | null>(null);

  const { data } = useQuery({
    queryKey: ['scoring-settings'],
    queryFn: () => api.get<Settings>('/api/settings/scoring'),
  });

  useEffect(() => {
    if (data && !draft) setDraft(data);
  }, [data, draft]);

  const save = useMutation({
    mutationFn: (next: Settings) =>
      api.put('/api/settings/scoring', {
        stale_days: next.staleDays,
        v3_mode: next.v3Mode,
        challenge_threshold_vnd: next.challengeThresholdVnd,
        winloss_min_deals: next.winlossMinDeals,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['scoring-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['deals'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['pipeline-health'] });
      pushToast('Đã lưu cấu hình chấm điểm', 'success');
    },
  });

  const dirty = Boolean(
    data &&
    draft &&
    (draft.staleDays !== data.staleDays ||
      draft.v3Mode !== data.v3Mode ||
      draft.challengeThresholdVnd !== data.challengeThresholdVnd ||
      draft.winlossMinDeals !== data.winlossMinDeals)
  );
  useSettingsDirty('scoring', dirty, 'cấu hình chấm điểm', () =>
    draft ? save.mutateAsync(draft) : Promise.resolve()
  );

  if (!draft) return <Skeleton className="h-48 rounded-panel" />;

  return (
    <div className="space-y-4">
      <p className="text-xs text-tr-muted">
        Cổng giai đoạn (điểm BANT tối thiểu để vào từng giai đoạn) nay đặt cùng chỗ với các giai
        đoạn, ở{' '}
        <Link to="/settings?tab=pipeline" className="text-tr-primary underline">
          Cài đặt → Giai đoạn bán hàng
        </Link>
        .
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label="Điểm quá hạn sau (ngày)"
          hint="Khác với “nguội tương tác 14 ngày” của Tổng quan — đây là tuổi của lần chấm điểm"
        >
          <Input
            type="number"
            min={1}
            max={365}
            value={draft.staleDays}
            onChange={(e) => setDraft({ ...draft, staleDays: Number(e.target.value) })}
          />
        </Field>

        <Field
          label="Đối thủ đã soạn tiêu chí thầu"
          hint="Trục Lợi thế đã đo vị thế cạnh tranh — chặn thêm dự báo doanh thu là phạt hai lần cho cùng một dữ kiện"
        >
          <Select
            value={draft.v3Mode}
            onChange={(e) => setDraft({ ...draft, v3Mode: e.target.value as 'warn' | 'veto' })}
          >
            <option value="warn">Chỉ cảnh báo, vẫn tính vào dự báo doanh thu</option>
            <option value="veto">Chặn khỏi dự báo doanh thu (siết chặt)</option>
          </Select>
        </Field>

        <Field
          label="Ngưỡng cơ hội lớn bắt buộc phản biện 4P"
          hint="Trên ngưỡng này, chấm 4P từ 2 điểm phải trả lời câu phản biện"
        >
          <Input
            value={formatVNDInput(draft.challengeThresholdVnd)}
            onChange={(e) =>
              setDraft({ ...draft, challengeThresholdVnd: parseVNDInput(e.target.value) })
            }
          />
        </Field>

        <Field
          label="Số cơ hội tối thiểu cho báo cáo thành công/thất bại"
          hint="Dưới ngưỡng này, báo cáo chỉ hiện số đếm, không gợi ý hiệu chỉnh ngưỡng"
        >
          <Input
            type="number"
            min={1}
            value={draft.winlossMinDeals}
            onChange={(e) => setDraft({ ...draft, winlossMinDeals: Number(e.target.value) })}
          />
        </Field>
      </div>

      <FormError error={save.error} />

      <p className="border-t border-tr-border pt-3 text-xs text-tr-muted">
        Điểm chất lượng <strong>không bao giờ</strong> ghi đè xác suất theo giai đoạn của cơ hội.
        Hai chỉ số được phép khác nhau — chênh lệch giữa chúng chính là thứ trang{' '}
        <em>Sức khỏe pipeline</em> đo.
      </p>

      <SaveBar
        dirty={dirty}
        saving={save.isPending}
        onSave={() => save.mutate(draft)}
        onReset={() => data && setDraft(data)}
      />
    </div>
  );
}
