'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { getAxes } from '@/lib/i18n';
import { useLang } from '@/components/LangProvider';
import { HexRadar } from '@/components/HexRadar';
import type { WhiskyFlavorScores } from '@/types/whisky';

interface FlavorEditorProps {
  scores: WhiskyFlavorScores;
  onChangeScores: (next: WhiskyFlavorScores) => void;
  tags: string[];
  onChangeTags: (next: string[]) => void;
}

const PRESET_TAGS_ZH = ['煙燻泥煤', '雪莉果乾', '海鹽焦糖', '黑巧克力', '蜂蜜香草', '柑橘皮', '肉桂辛香', '水楢木質'];
const PRESET_TAGS_EN = ['Peat Smoke', 'Sherry Fig', 'Sea Salt', 'Dark Chocolate', 'Honey Vanilla', 'Orange Peel', 'Baking Spice', 'Mizunara Oak'];

export function FlavorEditor({
  scores,
  onChangeScores,
  tags,
  onChangeTags,
}: FlavorEditorProps) {
  const { lang } = useLang();
  const axes = getAxes(lang);
  const [draftTag, setDraftTag] = useState('');

  const updateAxis = (key: keyof WhiskyFlavorScores, val: number) => {
    onChangeScores({
      ...scores,
      [key]: Math.round(Math.min(5, Math.max(1, val)) * 10) / 10,
    });
  };

  const addTag = (raw: string) => {
    const clean = raw.replace(/^#/, '').trim();
    if (!clean || tags.includes(clean)) return;
    onChangeTags([...tags, clean].slice(0, 8));
    setDraftTag('');
  };

  const removeTag = (tag: string) => {
    onChangeTags(tags.filter((t) => t !== tag));
  };

  const presets = lang === 'en' ? PRESET_TAGS_EN : PRESET_TAGS_ZH;

  return (
    <div className="rounded-2xl bg-canvas border border-line p-4 space-y-4">
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="shrink-0">
          <HexRadar scores={scores} size={164} />
        </div>
        <div className="flex-1 w-full space-y-2.5">
          {axes.map((axis) => {
            const val = Number(scores[axis.key] ?? 3);
            return (
              <div key={axis.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-ink">{axis.label}</span>
                  <span className="tabular font-semibold text-amberBrand">{val.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={0.5}
                  value={val}
                  onChange={(e) => updateAxis(axis.key, Number(e.target.value))}
                  className="w-full accent-[#8B4513] h-1.5 bg-[#E6DFD3] rounded-lg cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Flavor tags */}
      <div className="pt-3 border-t border-line space-y-2.5">
        <div className="text-xs font-medium text-ash">
          {lang === 'zh' ? '風味關鍵字（最多 8 個）' : 'Tasting Descriptors (up to 8)'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-surface border border-line text-amberBrand font-medium"
            >
              #{tag}
              <button
                type="button"
                onClick={() => removeTag(tag)}
                className="text-ash hover:text-copper"
                aria-label={`Remove ${tag}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={draftTag}
            onChange={(e) => setDraftTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTag(draftTag);
              }
            }}
            placeholder={lang === 'zh' ? '輸入自訂風味詞，如：烏梅、烤吐司…' : 'Add note e.g. fig, toasted oak…'}
            className="flex-1 text-xs px-3 py-2 rounded-xl bg-surface border border-line text-ink focus:outline-none focus:border-amberBrand"
          />
          <button
            type="button"
            onClick={() => addTag(draftTag)}
            className="px-3 py-2 rounded-xl bg-caskDeep text-[#F8EFE4] text-xs font-medium inline-flex items-center gap-1 hover:opacity-95"
          >
            <Plus className="w-3.5 h-3.5" />
            {lang === 'zh' ? '新增' : 'Add'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          {presets
            .filter((p) => !tags.includes(p))
            .slice(0, 6)
            .map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => addTag(preset)}
                className="text-[11px] px-2 py-0.5 rounded-full bg-tagBg text-ash hover:text-ink transition"
              >
                + {preset}
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
