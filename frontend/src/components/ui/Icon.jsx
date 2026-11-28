import {
  Server01, Rocket01, GitBranch01, Terminal, Activity, StopCircle, PlayCircle, CpuChip01, Package, FileCode01, LayersThree01, SwitchHorizontal01, LinkExternal01, AlertTriangle, ArrowDown, Clock, Folder, FolderPlus, FilePlus02, HardDrive, Link01, List, Move, Paperclip, ReverseLeft, Star01, Upload01, UserPlus01, Globe01, ArrowUp, Announcement01, Briefcase01, Building02, Calendar, CheckSquare, Cloud01, Code01, CornerDownLeft, Cube01, Database01, Grid01, Key01, LifeBuoy01, Minus, Palette, Settings01, Stars01, Target01, TrendUp01, Zap, Check, CheckCircle, ChevronDown, ChevronLeft, ChevronRight, ChevronSelectorVertical, Copy01, DotsHorizontal, Download01, Edit01, Eye, EyeOff, FileSearch02, FilterLines,
  Home02, InfoCircle, LayoutLeft, Lock01, LogOut01, Mail01, Monitor01, Moon01, Plus, RefreshCw01, SearchLg, Sliders01, Sun, SwitchVertical01, Trash01, User01, Users01, XClose, ShieldTick,
  FaceSmile, CornerUpLeft, CornerUpRight, Pin01, Send01, MessageChatCircle, Bell01, BellOff01, Archive, Phone01, VideoRecorder, UserPlus02, Microphone01, MicrophoneOff01, PhoneX, Airplay, VideoRecorderOff, BarChartSquare02, Hand, Image01, Play, PauseCircle, CalendarPlus01, ClockStopwatch, Eye as EyeIcon,
} from '@untitledui/icons';
import { Tablet01, Globe01 as GlobeIcon, Square, Circle, Cursor01, FlipBackward, FlipForward, ZoomIn, ZoomOut, Expand01 } from '@untitledui/icons';
import { Type01, AlignLeft, Hash02, Percent02, CurrencyDollar, Flag01, Tag01, GitMerge, Shuffle01, Variable, Calculator, Table, MarkerPin01, PenTool01, QrCode01, Bold01, Italic01, Underline01, ChevronUp, HelpCircle, Camera01, StopCircle as StopSquare, DotsGrid } from '@untitledui/icons';

/**
 * The app's one icon set: Untitled UI Icons (@untitledui/icons, line style, 24px grid). Components refer to icons by name;
 * add an icon by importing it above and giving it a name here. Only the icons listed are bundled (the package is tree-shakeable).
 */
const ICONS = {
  tablet: Tablet01, 'site-globe': GlobeIcon, square: Square, circle: Circle, cursor: Cursor01, undo: FlipBackward, redo: FlipForward, 'zoom-in': ZoomIn, 'zoom-out': ZoomOut, maximize: Expand01, unlock: Lock01,
  server: Server01, rocket: Rocket01, branch: GitBranch01, terminal: Terminal, activity: Activity, 'stop-circle': StopCircle, 'play-circle': PlayCircle, cpu: CpuChip01, package: Package, 'file-code': FileCode01,
  layers: LayersThree01, swap: SwitchHorizontal01, external: LinkExternal01,
  home: Home02, briefcase: Briefcase01, target: Target01, building: Building02, 'trend-up': TrendUp01, 'life-buoy': LifeBuoy01, megaphone: Announcement01, 'check-square': CheckSquare,
  minus: Minus, settings: Settings01, database: Database01, grid: Grid01, stars: Stars01, cube: Cube01, zap: Zap, palette: Palette, code: Code01, cloud: Cloud01, key: Key01, 'arrow-up': ArrowUp, 'arrow-down': ArrowDown, 'corner-down-left': CornerDownLeft, users: Users01, user: User01, shield: ShieldTick, sliders: Sliders01,
  check: Check, sort: SwitchVertical01, folder: Folder, 'folder-plus': FolderPlus, 'file-plus': FilePlus02, upload: Upload01, star: Star01, clock: Clock, list: List, share: UserPlus01, link: Link01, paperclip: Paperclip, restore: ReverseLeft, move: Move, 'hard-drive': HardDrive, globe: Globe01, filter: FilterLines, 'file-search': FileSearch02, 'check-circle': CheckCircle, x: XClose, plus: Plus, search: SearchLg, copy: Copy01, trash: Trash01, edit: Edit01, download: Download01, refresh: RefreshCw01,
  eye: Eye, 'eye-off': EyeOff, sun: Sun, moon: Moon01, monitor: Monitor01, mail: Mail01, lock: Lock01, calendar: Calendar, alert: AlertTriangle, info: InfoCircle,
  'log-out': LogOut01, 'panel-left': LayoutLeft, 'chevrons-up-down': ChevronSelectorVertical, 'chevron-right': ChevronRight, 'chevron-down': ChevronDown, 'chevron-left': ChevronLeft,
  'more-horizontal': DotsHorizontal,
  smile: FaceSmile, reply: CornerUpLeft, forward: CornerUpRight, pin: Pin01, send: Send01, chat: MessageChatCircle, bell: Bell01, 'bell-off': BellOff01, archive: Archive,
  type: Type01, 'align-left': AlignLeft, hash: Hash02, percent: Percent02, currency: CurrencyDollar, flag: Flag01, tag: Tag01, 'git-merge': GitMerge, shuffle: Shuffle01, function: Variable, sigma: Calculator, table: Table, 'map-pin': MarkerPin01, pen: PenTool01, 'qr-code': QrCode01, bold: Bold01, italic: Italic01, underline: Underline01, 'chevron-up': ChevronUp, help: HelpCircle, camera: Camera01, stop: StopSquare, drag: DotsGrid,
  phone: Phone01, video: VideoRecorder, 'user-plus': UserPlus02, mic: Microphone01, 'mic-off': MicrophoneOff01, 'phone-off': PhoneX, 'screen-share': Airplay, 'video-off': VideoRecorderOff, poll: BarChartSquare02, image: Image01, play: Play, pause: PauseCircle, hand: Hand, 'calendar-plus': CalendarPlus01, timer: ClockStopwatch,
};

/** Glyphs Untitled UI draws itself in components but does not ship in the icon pack (the double tick of its message status). */
const CUSTOM = {
  'check-double': (props) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M2 12.5 6.5 17 15 8" /><path d="m11 16.5.5.5L20 8" /></svg>
  ),
};

export function Icon({ name, className = 'size-4', ...rest }) {
  const Glyph = ICONS[name] ?? CUSTOM[name];
  return Glyph ? <Glyph aria-hidden="true" className={className} {...rest} /> : null;
}

export function GoogleIcon({ className = 'size-4' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h6c-.3 1.4-1 2.5-2.2 3.3v2.7h3.6c2.1-1.9 3.2-4.8 3.2-8.1z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0012 23z" />
      <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 010-4.4V7H2.1a11 11 0 000 10l3.7-2.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.3 1.7l3.2-3.2A11 11 0 002.1 7l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}
