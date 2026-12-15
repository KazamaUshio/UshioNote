// 内联 SVG 图标集（personal-kb-v2 todo 8）
//
// 契约：
//   - 全部取自 design-preview/index.html 的描边图标（viewBox 0 0 16 16、
//     stroke currentColor、stroke-width 1.5、圆角端点），零 emoji、零外部图标库
//   - 尺寸由 CSS 控制（默认 16px，容器覆写），颜色跟随 currentColor（主题变量）
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function icon(props: IconProps, children: React.ReactNode): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

/** 文件树显示/隐藏（顶栏 toggle，panel-left 形态） */
export function PanelLeftIcon(props: IconProps) {
  return icon(props, (
    <>
      <rect x={1.5} y={2.5} width={13} height={11} rx={2} />
      <path d="M6 2.5v11" />
    </>
  ));
}

/** 知识库 logo（双页书本，顶栏/窄栏头部共用） */
export function LogoIcon(props: IconProps) {
  return icon(props, (
    <>
      <path d="M2 2.5A1.5 1.5 0 0 1 3.5 1H7v13H3.5A1.5 1.5 0 0 1 2 12.5v-10z" />
      <path d="M9 1h3.5A1.5 1.5 0 0 1 14 2.5v10a1.5 1.5 0 0 1-1.5 1.5H9V1z" />
    </>
  ));
}

/** 搜索（⌘K 搜索框 / 空状态） */
export function SearchIcon(props: IconProps) {
  return icon(props, (
    <>
      <circle cx={6.5} cy={6.5} r={4.5} />
      <path d="M10 10l4 4" />
    </>
  ));
}

/** 主题切换（月亮） */
export function MoonIcon(props: IconProps) {
  return icon(props, <path d="M13.2 9.6A5.4 5.4 0 1 1 6.4 2.8a4.3 4.3 0 0 0 6.8 6.8z" />);
}

/** AI 总结（sparkles） */
export function SparklesIcon(props: IconProps) {
  return icon(props, (
    <>
      <path d="M8 1.5l1.5 3.9 3.9 1.5-3.9 1.5L8 12.3 6.5 8.4 2.6 6.9l3.9-1.5L8 1.5z" />
      <path d="M12.8 11.2l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7.7-1.7z" />
    </>
  ));
}

/** 设置（sliders） */
export function SettingsIcon(props: IconProps) {
  return icon(props, (
    <>
      <path d="M2 4.5h7.5M13.5 4.5H14" />
      <path d="M2 8h3M8.5 8H14" />
      <path d="M2 11.5h9.5M15 11.5h.1" />
      <circle cx={12} cy={4.5} r={1.4} />
      <circle cx={6} cy={8} r={1.4} />
      <circle cx={14} cy={11.5} r={1.4} />
    </>
  ));
}

/** 大纲 h2 条目箭头（预览页 TOC，锚点 design-preview/index.html:288） */
export function ChevronIcon(props: IconProps) {
  return icon(props, <path d="M6 3.5l4.5 4.5L6 12.5" />);
}

/** 树文件夹展开态箭头（向下，design-preview 树 chevron 开态） */
export function ChevronDownIcon(props: IconProps) {
  return icon(props, <path d="M3.5 6l4.5 4.5L12.5 6" />);
}

/** 新建笔记（plus） */
export function PlusIcon(props: IconProps) {
  return icon(props, <path d="M8 3v10M3 8h10" />);
}

/** 空状态插图（doc 形态） */
export function FileTextIcon(props: IconProps) {
  return icon(props, (
    <>
      <path d="M4.5 1.5h5L12 4v9.5a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-11a1 1 0 0 1 .5-.9z" />
      <path d="M9.5 1.5V4H12" />
      <path d="M6 8h4M6 10.5h4" />
    </>
  ));
}

/** 文件夹（⌘K 命令面板「文件夹」分组，锚点 design-preview/index.html:339） */
export function FolderIcon(props: IconProps) {
  return icon(props, (
    <path d="M1.5 3.5A1.5 1.5 0 0 1 3 2h2.3l1.5 2H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5v-9z" />
  ));
}

/** 全部笔记（侧栏「书库」导航，2×2 网格） */
export function GridIcon(props: IconProps) {
  return icon(props, (
    <>
      <rect x={2.5} y={2.5} width={4.5} height={4.5} rx={1} />
      <rect x={9} y={2.5} width={4.5} height={4.5} rx={1} />
      <rect x={2.5} y={9} width={4.5} height={4.5} rx={1} />
      <rect x={9} y={9} width={4.5} height={4.5} rx={1} />
    </>
  ));
}

/** 最近编辑（侧栏「书库」导航，时钟） */
export function ClockIcon(props: IconProps) {
  return icon(props, (
    <>
      <circle cx={8} cy={8} r={5.5} />
      <path d="M8 5v3.2l2 1.2" />
    </>
  ));
}
