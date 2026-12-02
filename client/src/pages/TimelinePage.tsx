import { TimelineBoard } from '../components/views/TimelineBoard';
import { PageHeader, PageShell } from '../components/common/PageShell';

/** Dòng thời gian toàn cục cho mọi bảng. */
export default function TimelinePage() {
  return (
    <PageShell>
      <PageHeader description="Mốc thời gian của mọi luồng việc trên một trục chung." />
      <TimelineBoard />
    </PageShell>
  );
}
