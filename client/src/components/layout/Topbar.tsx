import { useState } from 'react';
import { Menu, NotebookPen, Search } from 'lucide-react';
import { Link } from 'react-router';
import { Logo } from '../common/Logo';
import { SearchBox } from '../common/SearchBox';
import { ReminderBell } from './ReminderBell';
import { AccountMenu } from './AccountMenu';
import { AssistantButton } from './AssistantLauncher';
import { MusicButton } from '../music/MusicButton';
import { t } from '../../i18n/vi';
import { useUiStore } from '../../stores/uiStore';
import { focusRing } from '../common/ui';
import { usePermissionCheck } from '../../lib/permissions';
import { topbarIconButton } from './topbarStyles';
import { QuickCreateButton } from './QuickCreateButton';
import { TopbarMoreMenu } from './TopbarMoreMenu';
import { usePageToolbarStore } from './pageToolbar';

/** Vach ngan nhom nut tren thanh tren (chi hien tu md). */
function TopbarDivider() {
  return (
    <span aria-hidden="true" className="mx-1 hidden h-5 w-px shrink-0 bg-tr-border md:block" />
  );
}

export function Topbar({ title }: { title: string }) {
  const setNavOpen = useUiStore((s) => s.setNavOpen);
  const setSearchOpen = useUiStore((s) => s.setSearchOpen);
  const openQuickNotesBoard = useUiStore((s) => s.openQuickNotesBoard);
  const canReadNotes = usePermissionCheck()('notes:read');
  const [moreAnchor, setMoreAnchor] = useState<HTMLButtonElement | null>(null);
  const setToolbarSlot = usePageToolbarStore((s) => s.setSlot);
  /* Trang dang dua tieu de + thao tac len thanh tren (xl+, xem pageToolbar.ts). */
  const toolbarFilled = usePageToolbarStore((s) => s.users > 0);

  return (
    <header className="tr-topbar flex h-14 shrink-0 items-center gap-1 border-b border-tr-border/70 bg-transparent px-2.5 sm:gap-2 sm:px-5">
      <button
        type="button"
        onClick={() => setNavOpen(true)}
        aria-label={t.common.openMenu}
        className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-control text-tr-muted transition hover:bg-tr-hover hover:text-tr-text ${focusRing}`}
      >
        <Menu size={20} aria-hidden="true" />
      </button>

      <Link
        to="/"
        aria-label={t.app.name}
        className={`flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-control transition hover:bg-tr-hover fine:h-9 sm:w-auto sm:px-1.5 sm:py-1 ${focusRing}`}
      >
        <Logo className="h-8 w-8 shadow-sm sm:h-7 sm:w-7" />
        <span className="hidden text-base font-bold tracking-[-0.02em] text-tr-text sm:inline">
          {t.app.name}
        </span>
      </Link>

      {/* O thanh cong cu hop nhat (1.52.0): PageHeader `toolbar` portal tieu de, mo ta
          va thao tac chinh vao day tu xl. Rong thi an han (khong de lai khoang gap). */}
      <div
        ref={setToolbarSlot}
        className="tr-toolbar-slot hidden min-w-0 flex-1 items-center gap-3 border-l border-tr-border/70 pl-3 xl:ml-2 xl:flex xl:empty:hidden"
      />

      <span className="min-w-0 flex-1 truncate text-lg font-bold tracking-[-0.02em] text-tr-text md:hidden">
        {title}
      </span>

      {/* O tim kiem an tren dien thoai: khong chia flex-1 voi tieu de, keo tieu de bi cat ("Tổng q…"). */}
      {/* Nut "Tạo" nam sat ben phai o tim kiem (tu md) — thay nut noi o goc phai duoi. */}
      {/* Khi o thanh cong cu dang dung: o tim kiem ve be rong co dinh, nhuong cho cho
          tieu de; bam van mo bang lenh Ctrl/⌘+K nhu cu. */}
      <div
        className={`min-w-0 md:ml-1 md:flex md:flex-1 md:items-center md:gap-2 ${toolbarFilled ? 'xl:flex-none' : ''}`}
      >
        <div className={`min-w-0 md:w-full md:max-w-lg ${toolbarFilled ? 'xl:w-56 2xl:w-72' : ''}`}>
          <SearchBox />
        </div>
        <QuickCreateButton />
      </div>
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        aria-label={t.search.placeholder}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-tr-text md:hidden ${focusRing}`}
      >
        <Search size={20} aria-hidden="true" />
      </button>

      {/* Thanh tren kieu macOS-hybrid (tu md): Tim kiem [Tạo] | Tro ly AI · "…" |
          chuong · tai khoan. Nhac, Ghi nhanh, Huong dan, Cai dat va Khoa man hinh
          gom vao menu "…" Thêm công cụ — truoc day la 8 nut chi-icon. Nhac van hien
          ngoai thanh khi DANG PHAT (song nhac + nut dung nhanh). Dien thoai giu
          nguyen: nut Ghi nhanh o day, Khoa/Nhac trong menu tai khoan, Huong dan va
          Cai dat trong sheet "Thêm". */}
      <TopbarDivider />
      <AssistantButton />
      <MusicButton fallbackAnchor={moreAnchor} />
      {canReadNotes && (
        <button
          type="button"
          onClick={() => openQuickNotesBoard()}
          aria-label={t.nav.quickNotes}
          title={t.nav.quickNotes}
          className={`md:hidden ${topbarIconButton}`}
        >
          <NotebookPen size={20} aria-hidden="true" />
        </button>
      )}
      <TopbarMoreMenu anchorRef={setMoreAnchor} />
      <TopbarDivider />
      <ReminderBell />
      <AccountMenu />
    </header>
  );
}
