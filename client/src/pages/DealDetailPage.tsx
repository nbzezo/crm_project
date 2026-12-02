/**
 * Trang chi tiết Cơ hội — nhà của module chấm điểm.
 *
 * Bố cục tab dùng lại đúng khuôn `role="tablist"` của trang Hồ sơ khách hàng.
 * Biểu mẫu sửa nhanh (DealForm dạng modal) giữ nguyên, không thay thế.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import { Breadcrumbs } from '../components/common/Breadcrumbs';
import { FolderKanban, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { DealForm } from '../components/crm/DealForm';
import { DealDeleteDialog } from '../components/crm/DealDeleteDialog';
import { DealStageStepper } from '../components/crm/DealStageStepper';
import { DetailHeader } from '../components/crm/DetailHeader';
import { DealSmartButtons } from '../components/crm/DealSmartButtons';
import { DealActivitySidebar } from '../components/crm/DealActivitySidebar';
import { HandoverPanel } from '../components/crm/HandoverPanel';
import { DealRevenuePlanPanel } from '../components/crm/DealRevenuePlanPanel';
import { ChangeLogPanel } from '../components/crm/ChangeLogPanel';
import { HealthBadge } from '../components/crm/ProjectHealthBadge';
import { Scorecard } from '../components/crm/Scorecard';
import { CommitteePanel } from '../components/crm/CommitteePanel';
import { DealAssessment } from '../components/crm/DealAssessment';
import { DealOverview } from '../components/crm/basic/DealOverview';
import { QuickAssessmentWizard } from '../components/crm/basic/QuickAssessmentWizard';
import { CommitteeSimple } from '../components/crm/basic/CommitteeSimple';
import { DocumentPanel } from '../components/crm/DocumentUpload';
import { MeetingNotesPanel } from '../components/crm/meetingNotes/MeetingNotesPanel';
import { AiBrief } from '../components/ai/AiBrief';
import { EntityLabels } from '../components/labels/EntityLabels';
import { Tabs } from '../components/common/Tabs';
import { Button, ErrorState, Panel, Skeleton, focusRing } from '../components/common/ui';
import { t } from '../i18n/vi';
import { VERDICT_INFO } from '../i18n/assessment';
import { QUICK_VERDICT_INFO } from '../i18n/quickAssessment';
import { formatDate, formatVND } from '../lib/format';
import { useUiStore } from '../stores/uiStore';
import type {
  ChangeLogEntry,
  CommitteeResponse,
  Deal,
  Factor,
  HandoverState,
  Interaction,
  Project,
  Scorecard as ScorecardData,
} from '../types';
import { pickLabel, stageCategory } from '../lib/crmConfig';
import { dealTabsFor, resolveDealTab, useDealViewMode, type DealTab } from '../lib/dealViewMode';
import type { DealAssessment as AssessmentData, QuickAssessment } from '../types';

type Tab = DealTab;

interface DealFull extends Deal {
  activities: Interaction[];
  documents: unknown[];
  /** Tổng quan dự án triển khai — chỉ có khi cơ hội đã gắn dự án (v23). */
  project: Project | null;
  changes: ChangeLogEntry[];
}

export default function DealDetailPage() {
  const { dealId } = useParams();
  const id = Number(dealId);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const openTaskComposer = useUiStore((s) => s.openTaskComposer);
  const { mode, setMode, saving } = useDealViewMode();

  const tab = resolveDealTab(mode, params.get('tab'));
  const focusFactor = (params.get('factor') as Factor) ?? null;
  const setTab = (next: Tab) => {
    const merged = new URLSearchParams(params);
    merged.set('tab', next);
    merged.delete('factor');
    setParams(merged, { replace: true });
  };

  const {
    data: deal,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['deal', id, 'full'],
    queryFn: () => api.get<DealFull>(`/api/deals/${id}`),
    enabled: Number.isFinite(id),
  });

  const { data: card } = useQuery({
    queryKey: ['deal', id, 'scorecard'],
    queryFn: () => api.get<ScorecardData>(`/api/deals/${id}/scorecard`),
    enabled: Number.isFinite(id),
  });

  /* Trùng đúng query key mà CommitteePanel/HandoverPanel đang dùng cho tab của
     chúng — TanStack Query dùng chung cache, chỉ để lấy số cho smart buttons
     chứ không fetch thêm lần nào. */
  const { data: committee } = useQuery({
    queryKey: ['deal', id, 'committee'],
    queryFn: () => api.get<CommitteeResponse>(`/api/deals/${id}/committee`),
    enabled: Number.isFinite(id),
  });

  const { data: handover } = useQuery({
    queryKey: ['deal', id, 'handover'],
    queryFn: () => api.get<HandoverState>(`/api/deals/${id}/handover`),
    enabled: Number.isFinite(id),
  });
  const { data: quick } = useQuery({
    queryKey: ['deal', id, 'quick-assessment'],
    queryFn: () => api.get<QuickAssessment>(`/api/deals/${id}/quick-assessment`),
    enabled: Number.isFinite(id),
  });
  const { data: assessment } = useQuery({
    queryKey: ['deal', id, 'assessment'],
    queryFn: () => api.get<AssessmentData>(`/api/deals/${id}/assessment`),
    enabled: Number.isFinite(id),
  });

  if (error)
    return (
      <div className="p-6">
        <h1 className="sr-only">Chi tiết cơ hội</h1>
        <ErrorState onRetry={() => refetch()} />
      </div>
    );
  if (isLoading || !deal)
    return (
      <div className="space-y-4 p-6">
        {/* Route khai visibleHeading: h1 phai co ca luc dang tai, khong chi sau khi co du lieu. */}
        <h1 className="sr-only">Chi tiết cơ hội</h1>
        <div role="status" aria-label={t.common.loading} className="space-y-4">
          <Skeleton className="h-24 rounded-panel" />
          <Skeleton className="h-64 rounded-panel" />
        </div>
      </div>
    );

  const pendingHandover = stageCategory(deal.stage) === 'won' && !deal.handover_ready;
  const verdictLabel =
    mode === 'basic'
      ? QUICK_VERDICT_INFO[quick?.verdict ?? 'not_started']
      : assessment && (assessment.bant_total === 0 || assessment.p4_total === 0)
        ? { label: 'Chưa đủ dữ liệu', tone: 'neutral' as const }
        : assessment
          ? VERDICT_INFO[assessment.verdict]
          : { label: 'Chưa đủ dữ liệu', tone: 'neutral' as const };
  const verdictTone =
    verdictLabel.tone === 'success'
      ? 'bg-tr-success text-tr-on-success'
      : verdictLabel.tone === 'warning'
        ? 'bg-tr-warning text-tr-surface'
        : verdictLabel.tone === 'danger'
          ? 'bg-tr-danger text-tr-on-danger'
          : 'bg-tr-muted text-tr-surface';

  return (
    <div className="p-4 md:p-6">
      <DetailHeader
        backTo="/pipeline"
        backLabel={`Quay lại ${t.nav.pipeline}`}
        breadcrumbs={
          <Breadcrumbs
            items={[
              { label: t.nav.customers, to: '/customers' },
              // Ten khach hang khong phai luc nao cung co trong payload; thieu thi bo
              // han bac do thay vi hien mot muc trong.
              ...(deal.customer_name
                ? [{ label: deal.customer_name, to: `/customers/${deal.customer_id}` }]
                : []),
              { label: deal.title },
            ]}
          />
        }
        title={deal.title}
        badges={
          <>
            {/* Khong dung ColorBadge (nowrap): nhan ket luan dai phai xuong dong tren dien thoai. */}
            <span
              className={`inline-flex max-w-full rounded-modal px-2 py-0.5 text-xs font-medium ${verdictTone}`}
            >
              Đánh giá: {verdictLabel.label}
            </span>
            {deal.is_renewal === 1 && (
              <span className="flex items-center gap-1 text-xs text-tr-muted">
                <RefreshCw size={14} /> Gia hạn
              </span>
            )}
          </>
        }
        meta={
          <>
            <Link
              to={`/customers/${deal.customer_id}`}
              className={`text-tr-primary hover:underline ${focusRing}`}
            >
              {deal.customer_name}
            </Link>
            <span>
              Giá trị: <strong className="text-tr-success">{formatVND(deal.value_vnd)}</strong>
            </span>
            <span>
              Xác suất: <strong>{deal.probability}%</strong>
            </span>
            {deal.expected_close_date && (
              <span>Dự kiến chốt: {formatDate(deal.expected_close_date)}</span>
            )}
          </>
        }
        labels={
          <div className="mt-1.5">
            <EntityLabels entityType="deal" entityId={id} />
          </div>
        }
        primaryAction={
          <Button className="w-full" onClick={() => openTaskComposer({ context: { deal_id: id } })}>
            <Plus size={16} /> Tạo công việc
          </Button>
        }
        supportingAction={<AiBrief contextType="deal" contextId={id} />}
        secondaryActions={[
          {
            label: t.common.edit,
            icon: <Pencil size={16} aria-hidden="true" />,
            onClick: () => setEditing(true),
          },
          {
            label: t.common.delete,
            icon: <Trash2 size={16} aria-hidden="true" />,
            danger: true,
            onClick: () => setConfirmDelete(true),
          },
        ]}
      />

      <div className="mb-4 flex justify-end">
        <div
          className="inline-flex rounded-control border border-tr-border bg-tr-panel p-1"
          role="group"
          aria-label="Chế độ xem"
        >
          {(['basic', 'advanced'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={saving}
              onClick={() => void setMode(value)}
              className={`min-h-11 rounded-control px-3 text-sm fine:min-h-9 ${focusRing} ${mode === value ? 'bg-tr-primary text-white' : 'text-tr-muted hover:bg-tr-hover'}`}
            >
              {value === 'basic' ? 'Cơ bản' : 'Nâng cao'}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-4">
        <DealStageStepper deal={deal} />
      </div>

      <div className="mb-4">
        <DealSmartButtons
          documentCount={deal.documents.length}
          scorecard={card}
          committee={committee}
          handover={handover}
          pendingHandover={pendingHandover}
          onNavigate={setTab}
          quick={mode === 'basic' ? quick : undefined}
        />
      </div>

      <div
        className={`grid grid-cols-1 gap-4 ${tab === 'notes' ? '' : 'lg:grid-cols-[minmax(0,1fr)_320px]'}`}
      >
        <div className="min-w-0">
          <Tabs
            value={tab}
            onChange={setTab}
            items={dealTabsFor(mode).map((item) => ({ value: item.key, label: item.label }))}
            ariaLabel="Nội dung cơ hội"
            idPrefix="dealtab"
            className="mb-4"
          >
            {mode === 'basic' && tab === 'overview' && (
              <DealOverview deal={deal} onStart={() => setTab('assessment')} />
            )}

            {mode === 'basic' && tab === 'assessment' && (
              <QuickAssessmentWizard deal={deal} onDone={() => setTab('overview')} />
            )}

            {mode === 'basic' && tab === 'committee' && <CommitteeSimple deal={deal} />}

            {mode === 'advanced' && tab === 'assessment' && (
              <DealAssessment
                deal={deal}
                onOpenFactor={(factor) => {
                  const merged = new URLSearchParams(params);
                  merged.set('tab', 'score');
                  if (factor) merged.set('factor', factor);
                  else merged.delete('factor');
                  setParams(merged, { replace: true });
                }}
                onGoToCommittee={() => setTab('committee')}
              />
            )}

            {mode === 'advanced' && tab === 'score' && (
              <Scorecard
                dealId={id}
                focusFactor={focusFactor}
                onGoToCommittee={() => setTab('committee')}
                onGoToAssessment={() => setTab('assessment')}
              />
            )}

            {mode === 'advanced' && tab === 'committee' && (
              <CommitteePanel deal={deal} scorecard={card} />
            )}

            {tab === 'info' && (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <Panel title="Thông tin cơ hội">
                  <dl className="space-y-2 text-sm">
                    <Row label="Sản phẩm / dịch vụ" value={deal.product} />
                    <Row label="Nguồn" value={deal.source} />
                    <Row label="Người liên hệ chính" value={deal.contact_name ?? null} />
                    <Row label="Nhu cầu khách hàng" value={deal.need} />
                    <Row label="Việc tiếp theo" value={deal.next_action} />
                    <Row
                      label="Ngày thực hiện"
                      value={deal.next_action_date ? formatDate(deal.next_action_date) : null}
                    />
                    {deal.lost_reason && (
                      <Row
                        label={t.deal.lostReason}
                        value={pickLabel('lost_reason', deal.lost_reason)}
                      />
                    )}
                  </dl>
                  <p className="mt-3 border-t border-tr-border pt-3 text-sm whitespace-pre-wrap text-tr-text">
                    {deal.notes || '—'}
                  </p>
                </Panel>
                <DocumentPanel links={{ deal_id: id }} title="Tài liệu của cơ hội" />
              </div>
            )}

            {tab === 'revenue' && <DealRevenuePlanPanel deal={deal} />}

            {tab === 'notes' && (
              <MeetingNotesPanel links={{ deal_id: id }} customerId={deal.customer_id} />
            )}

            {tab === 'handover' && (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <HandoverPanel dealId={id} />
                <div className="space-y-4">
                  <Panel title="Dự án triển khai">
                    {deal.project ? (
                      <div className="space-y-2 text-sm">
                        <Link
                          to={`/projects/${deal.project.id}`}
                          className={`inline-flex items-center gap-1.5 font-medium text-tr-primary hover:underline ${focusRing}`}
                        >
                          <FolderKanban size={16} aria-hidden="true" />
                          {deal.project.name}
                        </Link>
                        {/*
                        Chỉ thông tin TỔNG QUAN (đặc tả 7.4). Mọi con số ở đây đều
                        do máy chủ tính khi đọc từ chính dự án, không phải bản sao
                        lưu trên cơ hội — nên không có gì để lệch.
                      */}
                        <dl className="space-y-2">
                          <Row
                            label="Trạng thái"
                            value={t.projectStatus[deal.project.status] ?? null}
                          />
                          <Row
                            label="Tiến độ"
                            value={`${deal.project.progress_pct}% · ${deal.project.task_done}/${deal.project.task_total} việc`}
                          />
                          <Row
                            label="Hạn kế hoạch"
                            value={deal.project.plan_end ? formatDate(deal.project.plan_end) : null}
                          />
                          <Row label="Người phụ trách" value={deal.project.owner_name} />
                        </dl>
                        <HealthBadge health={deal.project.health} />
                      </div>
                    ) : (
                      <p className="text-sm text-tr-muted">
                        Cơ hội này chưa gắn dự án triển khai nào. Chọn dự án trong biểu mẫu sửa cơ
                        hội — mỗi cơ hội gắn được tối đa một dự án.
                      </p>
                    )}
                  </Panel>
                  <ChangeLogPanel entries={deal.changes ?? []} />
                </div>
              </div>
            )}
          </Tabs>
        </div>

        {tab !== 'notes' && (
          <DealActivitySidebar
            dealId={id}
            customerId={deal.customer_id}
            activities={deal.activities}
          />
        )}
      </div>

      <DealForm
        open={editing}
        deal={deal}
        defaultCustomerId={deal.customer_id}
        onClose={() => setEditing(false)}
      />

      <DealDeleteDialog
        dealId={id}
        dealTitle={deal.title}
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex gap-3">
      <dt className="w-40 shrink-0 text-tr-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-tr-text">{value || '—'}</dd>
    </div>
  );
}
