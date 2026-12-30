// 圖示的唯一入口。元件只從這裡取圖示，不直接匯入 @tabler/icons-react。
// 一個意思一個名字；換庫只改這個檔案。
import {
  IconActivity,
  IconAlertCircle,
  IconAlertTriangle,
  IconAlertTriangleFilled,
  IconArrowBackUp,
  IconArrowBarToLeft,
  IconArrowDown,
  IconArrowRight,
  IconArrowUp,
  IconBan,
  IconBell,
  IconBinoculars,
  IconBolt,
  IconBrandGithub,
  IconBug,
  IconCalendar,
  IconCaretDownFilled,
  IconCaretRightFilled,
  IconCheck,
  IconChecks,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconCircleDashed,
  IconCircleOff,
  IconCircleX,
  IconClock,
  IconCode,
  IconDeviceDesktop,
  IconDeviceMobileRotated,
  IconDots,
  IconEqual,
  IconExternalLink,
  IconEye,
  IconFileText,
  IconFlag,
  IconGitFork,
  IconHelpCircle,
  IconHourglass,
  IconInfinity,
  IconInfoCircle,
  IconLayoutBottombarCollapse,
  IconLayoutBottombarExpand,
  IconLayoutDashboard,
  IconLinkOff,
  IconList,
  IconLoader2,
  IconMessagePlus,
  IconMessageQuestion,
  IconMoon,
  IconNews,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerPlayFilled,
  IconPlayerRecord,
  IconPlayerStop,
  IconPlayerTrackNext,
  IconPlus,
  IconRefresh,
  IconRoute,
  IconSearch,
  IconSettings,
  IconSignRight,
  IconSitemap,
  IconSparkles,
  IconStack2,
  IconSun,
  IconTagOff,
  IconTool,
  IconTrash,
  IconTypography,
  IconUpload,
  IconUser,
  IconVideo,
  IconX,
  IconZoomIn,
  IconZoomOut,
  IconZoomQuestion,
  IconZoomReset,
} from "@tabler/icons-react";
import type { Box } from "../../shared/model.ts";
import type { Where } from "../../shared/notify.ts";
import type { OuterStation } from "../../shared/outer-loop.ts";

export type { Icon as IconComponent } from "@tabler/icons-react";

export const ThemeLight = IconSun;
export const ThemeDark = IconMoon;
export const ThemeAuto = IconDeviceDesktop;

export const StateRunning = IconPlayerPlayFilled;
export const StateWaiting = IconUser;
export const StateQueued = IconClock;
// 等待中：有還開著的擋住者（blocked-by）。不是 TaskState，是排隊的任務裡「動不了」的那一種。
export const StateHolding = IconHourglass;
// 排隊的任務，關係讀不到（關聯未知）。
export const StateUnlinked = IconLinkOff;

// 任務標籤：待開工（先放著，等廠主說開始）用暫停；待派工（已排進去，等派工起工人）用時鐘。
export const StateParked = IconPlayerPause;
export const StateDispatchWait = IconClock;

export const Done = IconCheck;
export const Failed = IconX;
export const Close = IconX;
export const Blocked = IconBan;
export const Warn = IconAlertCircle;

export const SeverityMajor = IconAlertTriangleFilled;
export const SeverityImportant = IconAlertTriangle;
export const SeverityUnrated = IconTagOff;
// 等級標籤（specs/triage-tags）：一般、留意、重要、重大。重要與重大沿用上面兩個。
export const SeverityNormal = IconCircle;
export const SeverityNotice = IconEye;

// 類型標籤：錯誤修正、新功能、文字、雜務。
export const KindBug = IconBug;
export const KindFeature = IconSparkles;
export const KindCopy = IconTypography;
export const KindChore = IconTool;

// 路線標籤：直接實作、先寫規格。退回沿用 GoBack。
export const RouteDirect = IconPlayerTrackNext;
export const RouteSpec = IconRoute;

export const Help = IconHelpCircle;
// 欄位旁的補充說明（specs/worker-total）。
export const Info = IconInfoCircle;

// 手機底部分頁列的五格。
export const TabLine = IconLayoutDashboard;
export const TabWaiting = IconUser;
export const TabDone = IconCheck;
export const TabSpecs = IconNews;
export const TabMore = IconDots;

export const BellIcon = IconBell;
export const MarkAllRead = IconChecks;
// 「做完了」：任務關掉，不在產線圖的任何一框。
export const ClosedIcon = IconCheck;

// 通知的「從哪裡、到哪裡」：框用產線圖那一框的圖示，關掉用做完了。
export function whereIcon(w: Where): typeof IconFlag {
  return w.type === "box" ? BoxIcon[w.box] : ClosedIcon;
}

export const Settings = IconSettings;

// 頂端的動作按鈕與選單三項。
export const Action = IconBolt;
export const ActionDispatch = IconPlayerPlay;
export const ActionNewTask = IconPlus;
// 啟動外迴圈。
export const ActionOuterStart = IconInfinity;

export const Refresh = IconRefresh;
// 工人失敗那一格的「重新派工」。
export const Rerun = IconRefresh;
export const Pause = IconPlayerPause;
export const Resume = IconPlayerPlay;
export const Running = IconPlayerPlay;

export const LoadWait = IconCircleDashed;
export const LoadRun = IconLoader2;

export const GoTo = IconArrowRight;
// 時段的起訖鈕（specs/lists-unified）。
export const Calendar = IconCalendar;
// 開到別的網站（新分頁）。
export const External = IconExternalLink;
// GitHub 的標誌。任務頁頂端「在 GitHub 開啟」的連結。
export const GitHub = IconBrandGithub;
export const GoBack = IconArrowBackUp;
// 產線圖卡片右上角：標出這一筆的家族。
export const Family = IconSitemap;
export const Parent = IconArrowUp;
export const Child = IconArrowDown;

// 前後比較的變化欄：變多或變長、變少或變短、差不多。只描述數字怎麼動，不判好壞。
export const ChangeUp = IconArrowUp;
export const ChangeDown = IconArrowDown;
export const ChangeSame = IconEqual;

// 任務頁中欄左上角的目錄按鈕。
export const TocIcon = IconList;

// 光箱的按鈕（specs/lightbox-rework）。關閉沿用 Close。
export const Previous = IconChevronLeft;
export const Next = IconChevronRight;
export const MediaPlay = IconPlayerPlay;
export const MediaPause = IconPlayerPause;
export const ZoomOut = IconZoomOut;
export const ZoomIn = IconZoomIn;
export const ZoomReset = IconZoomReset;
export const AddMark = IconMessagePlus;
export const StripCollapse = IconLayoutBottombarCollapse;
export const StripExpand = IconLayoutBottombarExpand;
// 手機橫向的標註列表：打開與收起同一顆。
export const MarkListToggle = IconList;
// 手機直拿的轉橫：轉成橫向與轉回直向同一顆。
export const TurnPhone = IconDeviceMobileRotated;
// 錄影的播放記號：縮圖右下角、文章裡封面的中央。
export const PlayMark = IconPlayerPlayFilled;
// 打開的那一則標註：完成、刪掉。輸入框：加上（跟完成同一個）、取消。
export const MarkFinish = IconCheck;
export const MarkCancel = IconX;
export const MarkDelete = IconTrash;
// 錄影的連續標註：繼續標註、停在這裡、取消連續。
export const MarkResume = IconPlayerRecord;
export const MarkStop = IconPlayerStop;
export const MarkUnspan = IconArrowBarToLeft;

export const Expanded =IconChevronDown;
export const Collapsed = IconChevronRight;
// 收合區塊（details）的實心三角形：外殼拿掉瀏覽器自己的那一個，這裡補回一樣的樣子。
export const DetailsOpen = IconCaretDownFilled;
export const DetailsClosed = IconCaretRightFilled;

// 十五個框各自的圖示。
export const BoxIcon: Record<Box, typeof IconFlag> = {
  異常: IconCircleX,
  分辨: IconGitFork,
  規格: IconFileText,
  實作: IconCode,
  審查: IconSearch,
  驗證: IconVideo,
  上線: IconUpload,
  監控: IconActivity,
  待補充: IconMessageQuestion,
  待裁決: IconSignRight,
  不處理: IconCircleOff,
  規格關卡: IconFlag,
  審查關卡: IconFlag,
  驗證關卡: IconFlag,
  外迴圈: IconInfinity,
};

// 外迴圈進行站的五步：還沒做的那一步。做完的沿用 Done。
export const StepTodo = IconCircle;

// 外迴圈六站各自的圖示。
export const OuterStationIcon: Record<OuterStation, typeof IconFlag> = {
  找問題: IconBinoculars,
  查原因: IconZoomQuestion,
  分層級: IconStack2,
  開任務: IconPlus,
  決定: IconSignRight,
  進行: IconTool,
};

// 待決定卡的框名前面用。同 BoxIcon，只有三個關卡改用規格、審查、驗證的圖示（旗子留給產線圖）。
export const CardBoxIcon: Record<Box, typeof IconFlag> = {
  ...BoxIcon,
  規格關卡: BoxIcon.規格,
  審查關卡: BoxIcon.審查,
  驗證關卡: BoxIcon.驗證,
};
