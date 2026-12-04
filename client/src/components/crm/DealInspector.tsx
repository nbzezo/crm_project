import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  ArrowUpRight,
  Building2,
  CalendarClock,
  CircleDollarSign,
  Flag,
  ListTodo,
  Percent,
  Plus,
  User,
  UserCheck,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { api } from '../../api/client';
import { InspectorPane } from '../common/InspectorPane';
import { Button, ColorBadge, focusRing, Skeleton } from '../common/ui';
import { LabelChips } from '../labels/LabelChips';
import { useAssignees } from '../tasks/AssigneePicker';
import { t } from '../../i18n/vi';
import { formatDate, formatVND, isOverdue } from '../../lib/format';
import { isClosedStage, stageColor, stageLabel } from '../../lib/crmConfig';
import { useUiStore } from '../../stores/uiStore';
import type { Deal, Label } from '../../types';
import { pickDealSignal } from './DealCard';

const TASK_LIMIT = 5;

/** Phan GET /api/deals/:id ma khung can: viec gan co hoi (listTasksByLink). */
interface DealTasksPayload {
  tasks?: {
    id: number;
    title: string;
    due_date: string | null;
    is_done: number;
    assignee_name: string | null;
  }[];
}

/**
 * Khung chi tiet co hoi neo canh bang Kanban (che do inspector, >= 1280px).
 *
 * Phan dau doc thang tu the tren bang (khong cho mang); danh sach viec dung
 * chung query key `['deal', id, 'full']` voi trang chi tiet, nen bam "Mở trang
 * đầy đủ" sau do hien ngay tu cache.
 */
export function DealInspector({
  deal,
  labels,
  onClose,
  onOpenPage,
  onCreateTask,
}: {
  deal: Deal | null;
  labels?: Label[];
  onClose: () => void;
  onOpenPage: (deal: Deal) => void;
  onCreateTask: (deal: Deal) => void;
}) {
  return (
    <InspectorPane
      open={deal !== null}
      onClose={onClose}
      /* Cao bang hang chua bang thay vi bang khung nhin: trang Kanban khoa h-full,
         de mac dinh (100dvh) thi khung tran xuong duoi va ca trang cuon doc. */
      className="h-auto! max-h-full w-[22rem] self-stretch!"
      title={
        deal ? (
          <div className="flex min-w-0 flex-col gap-1">
            <span className="line-clamp-2">{deal.title}</span>
            <span>
              <ColorBadge color={stageColor(deal.stage)} small>
                {stageLabel(deal.stage)}
              </ColorBadge>
            </span>
          </div>
        ) : null
      }
      footer={
        deal ? (
          <>
            <Button variant="primary" onClick={() => onCreateTask(deal)}>
              <Plus size={16} aria-hidden="true" /> {t.pipelineInspector.createNextTask}
            </Button>
            <Button onClick={() => onOpenPage(deal)}>
              <ArrowUpRight size={16} aria-hidden="true" /> {t.pipelineInspector.openFullPage}
            </Button>
          </>
        ) : null
      }
    >
      {deal && <DealInspectorBody key={deal.id} deal={deal} labels={labels} />}
    </InspectorPane>
  );
}

function DealInspectorBody({ deal, labels = [] }: { deal: Deal; labels?: Label[] }) {
  const { data: assignees } = useAssignees();
  const owner = assignees?.find((person) => person.id === deal.owner_contact_id);
  const closed = isClosedStage(deal.stage);
  const closeOverdue = isOverdue(deal.expected_close_date, closed);
  const signal = pickDealSignal(deal);
  const signals = signal ? [signal.text, ...signal.others] : [];

  return (
    <div className="space-y-5 text-sm">
      {labels.length > 0 && <LabelChips labels={labels} small />}

      <div className="grid gap-1.5 rounded-panel border border-tr-border bg-tr-surface/60 p-3">
        <InfoLine icon={Building2} label={t.pipelineInspector.customer}>
          {deal.customer_name ? (
            <Link
              to={`/customers/${deal.customer_id}`}
              className={`text-tr-primary hover:underline ${focusRing}`}
            >
              {deal.customer_name}
            </Link>
          ) : (
            '—'
          )}
        </InfoLine>
        {deal.contact_name && (
          <InfoLine icon={User} label={t.pipelineInspector.contact}>
            {deal.contact_name}
          </InfoLine>
        )}
        <InfoLine icon={CircleDollarSign} label={t.pipelineInspector.value}>
          <span className="font-semibold">{formatVND(deal.value_vnd)}</span>
        </InfoLine>
        <InfoLine icon={Percent} label={t.pipelineInspector.probability}>
          {deal.probability}%
        </InfoLine>
        <InfoLine icon={Flag} label={t.pipelineInspector.stage}>
          {stageLabel(deal.stage)}
          {!closed && deal.days_in_stage ? (
            <span className="block text-xs text-tr-muted">
              {t.pipelineInspector.daysInStage(deal.days_in_stage)}
            </span>
          ) : null}
        </InfoLine>
        <InfoLine icon={UserCheck} label={t.pipelineInspector.owner}>
          {owner?.full_name ?? (deal.owner_contact_id ? '…' : t.pipelineInspector.noOwner)}
        </InfoLine>
        <InfoLine icon={CalendarClock} label={t.pipelineInspector.expectedClose}>
          {deal.expected_close_date ? (
            <span
              className={`rounded-compact ${closeOverdue ? 'tr-badge-overdue px-1 py-0.5' : ''}`}
            >
              {formatDate(deal.expected_close_date)}
            </span>
          ) : (
            '—'
          )}
        </InfoLine>
      </div>

      {signals.length > 0 && (
        <section aria-labelledby={`deal-inspector-signals-${deal.id}`}>
          <h3
            id={`deal-inspector-signals-${deal.id}`}
            className="text-xs font-semibold text-tr-subtle"
          >
            {t.pipelineInspector.signals}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {signals.map((text, index) => (
              <li
                key={text}
                className={`rounded-compact px-2 py-1 text-xs ${
                  index === 0 && signal?.kind === 'veto'
                    ? 'tr-badge-overdue'
                    : 'bg-tr-hover text-tr-subtle'
                }`}
              >
                {text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <DealTasks deal={deal} />
    </div>
  );
}

function DealTasks({ deal }: { deal: Deal }) {
  const openCard = useUiStore((s) => s.openCard);
  const { data, isLoading, error } = useQuery({
    queryKey: ['deal', deal.id, 'full'],
    queryFn: () => api.get<Deal & DealTasksPayload>(`/api/deals/${deal.id}`),
  });
  const open = (data?.tasks ?? []).filter((task) => !task.is_done);
  const headingId = `deal-inspector-tasks-${deal.id}`;

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="text-xs font-semibold text-tr-subtle">
        {t.pipelineInspector.openTasks}
      </h3>
      {deal.next_action && (
        <p className="mt-2 text-xs text-tr-subtle">
          {t.pipelineInspector.nextAction}: {deal.next_action}
          {deal.next_action_date ? ` · ${formatDate(deal.next_action_date)}` : ''}
        </p>
      )}
      {isLoading ? (
        <div className="mt-2 space-y-1.5" role="status" aria-label={t.common.loading}>
          <Skeleton className="h-9 w-full rounded-control" />
          <Skeleton className="h-9 w-full rounded-control" />
        </div>
      ) : error ? (
        <p className="mt-2 text-xs text-tr-muted">{t.pipelineInspector.tasksError}</p>
      ) : open.length === 0 ? (
        <p className="mt-2 text-xs text-tr-muted">{t.pipelineInspector.noOpenTasks}</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {open.slice(0, TASK_LIMIT).map((task) => (
            <li key={task.id}>
              <button
                type="button"
                onClick={() => openCard(task.id)}
                className={`flex min-h-11 w-full items-center gap-2 rounded-control px-2 py-1.5 text-left transition hover:bg-tr-hover fine:min-h-8 ${focusRing}`}
              >
                <ListTodo size={14} className="shrink-0 text-tr-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-tr-text">{task.title}</span>
                {task.due_date && (
                  <span
                    className={`shrink-0 rounded-compact px-1 text-xs ${
                      isOverdue(task.due_date, task.is_done) ? 'tr-badge-overdue' : 'text-tr-muted'
                    }`}
                  >
                    {formatDate(task.due_date)}
                  </span>
                )}
              </button>
            </li>
          ))}
          {open.length > TASK_LIMIT && (
            <li className="px-2 text-xs text-tr-muted">
              {t.pipelineInspector.moreTasks(open.length - TASK_LIMIT)}
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function InfoLine({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Building2;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[1rem_7rem_minmax(0,1fr)] items-start gap-2">
      <Icon size={16} className="mt-0.5 text-tr-muted" aria-hidden="true" />
      <span className="text-tr-muted">{label}</span>
      <span className="min-w-0 text-tr-text">{children}</span>
    </div>
  );
}
