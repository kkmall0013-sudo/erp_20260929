import React from 'react';
import { Tag } from 'lucide-react';

export interface TagQuickFilterItem {
  key: string;
  label: string;
  count?: number;
  title?: string;
}

export interface TagQuickFilterBarProps {
  title?: string;
  allLabel: string;
  allCount?: number;
  items: TagQuickFilterItem[];
  selectedKey: string;
  onSelect: (key: string) => void;
  itemPrefix?: string;
  maxQuickTags?: number;
  getBadgeClass?: (key: string, isSelected: boolean) => string;
}

export const TagQuickFilterBar: React.FC<TagQuickFilterBarProps> = ({
  title = '工種分類：',
  allLabel,
  allCount,
  items,
  selectedKey,
  onSelect,
  maxQuickTags = 4,
  getBadgeClass
}) => {
  const populatedItems = items.filter(it => (it.count ?? 0) > 0);
  const topQuickItems = [...populatedItems]
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .slice(0, maxQuickTags);

  const selectedNotInQuick =
    selectedKey !== 'ALL' && !topQuickItems.some(it => it.key === selectedKey)
      ? items.find(it => it.key === selectedKey)
      : undefined;

  const displayedQuickItems = selectedNotInQuick
    ? [...topQuickItems, selectedNotInQuick]
    : topQuickItems;

  return (
    <div className="flex flex-wrap items-center gap-2 pt-0.5">
      {/* 精簡分類下拉選單（零橫向捲軸） */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[11px] text-slate-700 font-bold flex items-center gap-1 whitespace-nowrap">
          <Tag className="w-3.5 h-3.5 text-amber-600" />
          <span>{title}</span>
        </span>
        <select
          value={selectedKey}
          onChange={e => onSelect(e.target.value)}
          className="text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 cursor-pointer max-w-[230px]"
        >
          <option value="ALL">
            {allLabel}
            {allCount !== undefined ? ` (${allCount})` : ''}
          </option>
          {populatedItems.length > 0 && (
            <optgroup label="已有廠商之工種分類">
              {populatedItems.map(item => (
                <option key={item.key} value={item.key}>
                  {item.label} ({item.count})
                </option>
              ))}
            </optgroup>
          )}
          {items.some(it => (it.count ?? 0) === 0) && (
            <optgroup label="目前無廠商之分類">
              {items
                .filter(it => (it.count ?? 0) === 0)
                .map(item => (
                  <option key={item.key} value={item.key}>
                    {item.label} (0)
                  </option>
                ))}
            </optgroup>
          )}
        </select>
      </div>

      {/* 常用前 4 類快速切換（自動換行，無捲軸） */}
      {displayedQuickItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 hidden sm:inline">常用：</span>
          <button
            type="button"
            onClick={() => onSelect('ALL')}
            className={`text-xs px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
              selectedKey === 'ALL'
                ? 'bg-slate-800 text-white shadow-2xs'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
            }`}
          >
            全部{allCount !== undefined ? ` (${allCount})` : ''}
          </button>

          {displayedQuickItems.map(item => {
            const isSelected = selectedKey === item.key;
            const customCls = getBadgeClass?.(item.key, isSelected);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelect(isSelected ? 'ALL' : item.key)}
                className={
                  customCls ||
                  `text-xs px-2.5 py-1 rounded-lg font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap border ${
                    isSelected
                      ? 'bg-slate-800 text-white border-slate-800 shadow-2xs'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`
                }
                title={item.title || `點選快速檢視「${item.label}」`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`text-[10px] px-1 py-0.2 rounded font-mono ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
