export type ThemeMode = 'light' | 'sepia' | 'mint' | 'lavender' | 'slate' | 'dark';

export type WrapMode = 'wrap' | 'overflow' | 'clip';
export type VerticalWrapMode = 'expand' | 'clip';
export type HorizontalAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';
export type NumberFormatKind = 'auto' | 'currency' | 'percent' | 'number' | 'text';
export type BorderLineStyle = 'solid' | 'medium' | 'thick' | 'dashed' | 'dotted';
export type BorderPreset =
  | 'all'
  | 'inner'
  | 'horizontal'
  | 'vertical'
  | 'outer'
  | 'left'
  | 'top'
  | 'right'
  | 'bottom'
  | 'clear';

export interface CellBorders {
  top?: boolean;
  right?: boolean;
  bottom?: boolean;
  left?: boolean;
  color?: string;
  colorOriginDark?: boolean;
  lineStyle?: BorderLineStyle;
}

export interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  colorOriginDark?: boolean;
  bg?: string;
  bgOriginDark?: boolean;
  align?: HorizontalAlign;
  valign?: VerticalAlign;
  wrap?: WrapMode;
  verticalWrap?: VerticalWrapMode;
  numberFormat?: NumberFormatKind;
  decimals?: number;
  borders?: CellBorders;
}

export interface DropdownOption {
  id: string;
  label: string;
  color: string;
}

export interface CellDropdownConfig {
  groupId?: string;
  options: DropdownOption[];
}

export interface CellData {
  title?: string;
  raw: string;
  noteFile?: string;
  style?: CellStyle;
  dropdown?: CellDropdownConfig;
  subSheetNodeId?: string;
  updatedAt: number;
}

export interface BacklinkMatch {
  nodeId: string;
  tabId: string;
  tabName: string;
  row: number;
  col: number;
  cellRef: string;
  title: string;
  snippet: string;
  path: string;
}

export interface MergeRange {
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export interface SheetTab {
  id: string;
  name: string;
  color?: string;
  starred?: boolean;
  rowCount: number;
  colCount: number;
  colWidths: Record<number, number>;
  rowHeights: Record<number, number>;
  frozenRows: number;
  frozenCols: number;
  merges: MergeRange[];
  cells: Record<string, CellData>;
}

export interface SheetNode {
  id: string;
  title: string;
  parentNodeId?: string;
  parentTabId?: string;
  parentCellKey?: string;
  activeTabId: string;
  tabs: SheetTab[];
  createdAt: number;
  updatedAt: number;
}

export interface VaultManifest {
  version: 1;
  title: string;
  rootNodeId: string;
  starred?: boolean;
  theme?: ThemeMode;
  showGridlines?: boolean;
  zoomPercent?: number;
  customColors?: string[];
  customFonts?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface CellCoord {
  row: number;
  col: number;
}

export interface SelectionRange {
  anchor: CellCoord;
  focus: CellCoord;
}

export interface BreadcrumbEntry {
  nodeId: string;
  tabId: string;
  sourceCellKey?: string;
  label: string;
}

export interface MorphRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MorphTransitionState {
  direction: 'in' | 'out';
  rect: MorphRect;
  key: number;
}

export type VaultMode = 'folder' | 'browser';

export interface VaultSnapshot {
  manifest: VaultManifest;
  nodes: Record<string, SheetNode>;
}
