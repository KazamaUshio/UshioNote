// 项目图标组件 —— 统一消费 Calm Technical 图标资产层（vendor/design-system/js/icons.mjs）
//
// 规则：DS-ICON-001..005 禁止项目内裸 <svg> / 自定义图标 / 非 12/16/20/24 尺寸。
// 本文件只做 React 包装：通过 iconSvg(name, { size, label, className }) 生成规范
// <svg class="ds-icon ds-icon--sm" viewBox="0 0 24 24" ... aria-hidden="true"> 片段。
import { useMemo } from "react";
import { iconSvg, type IconName } from "../../vendor/design-system/js/icons.mjs";

export interface IconProps {
  /** 图标尺寸（12/16/20/24 对应 xs/sm/md/lg；默认 sm=16px） */
  size?: "xs" | "sm" | "md" | "lg";
  /** 语义图标可访问名称（省略时为装饰性图标 aria-hidden） */
  label?: string;
  className?: string;
}

function DsIcon({ name, size = "sm", label, className }: IconProps & { name: IconName }) {
  const html = useMemo(
    () =>
      iconSvg(name, {
        size,
        ...(label ? { label } : {}),
        ...(className ? { className } : {}),
      }),
    [name, size, label, className],
  );
  return (
    <span
      className={className ? `app-icon ${className}` : "app-icon"}
      aria-hidden={label ? undefined : "true"}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** 侧栏开关（菜单图标；DS 图标集无 panel-left） */
export function PanelLeftIcon(props: IconProps) {
  return <DsIcon name="menu" {...props} />;
}

/** 知识库标识（文档图标；应用图标源文件另存于 docs/archive/design-demos/app-icon.svg） */
export function LogoIcon(props: IconProps) {
  return <DsIcon name="file" size="lg" {...props} />;
}

export function SearchIcon(props: IconProps) {
  return <DsIcon name="search" {...props} />;
}

export function MoonIcon(props: IconProps) {
  return <DsIcon name="moon" {...props} />;
}

export function SettingsIcon(props: IconProps) {
  return <DsIcon name="settings" {...props} />;
}

/** 树文件夹折叠态箭头（向右） */
export function ChevronIcon(props: IconProps) {
  return <DsIcon name="chevron-right" {...props} />;
}

export function ChevronDownIcon(props: IconProps) {
  return <DsIcon name="chevron-down" {...props} />;
}

export function PlusIcon(props: IconProps) {
  return <DsIcon name="plus" {...props} />;
}

export function FileTextIcon(props: IconProps) {
  return <DsIcon name="file" {...props} />;
}

export function FolderIcon(props: IconProps) {
  return <DsIcon name="folder" {...props} />;
}

/** 全部笔记（DS 图标集无 grid，使用 list） */
export function GridIcon(props: IconProps) {
  return <DsIcon name="list" {...props} />;
}

export function ClockIcon(props: IconProps) {
  return <DsIcon name="clock" {...props} />;
}
