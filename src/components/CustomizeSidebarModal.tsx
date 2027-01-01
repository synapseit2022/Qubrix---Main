import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Pin,
  RotateCcw,
  Save,
  SlidersHorizontal,
  X,
} from 'lucide-react';

export interface NavPreferenceState {
  hiddenKeysJson: string[];
  pinnedKeysJson: string[];
  orderKeysJson: string[];
  compactMode: boolean;
}

export interface SidebarCustomizerItem {
  navKey: string;
  label: string;
  group: string;
}

export interface CustomizeSidebarModalProps {
  open: boolean;
  onClose: () => void;
  items: SidebarCustomizerItem[];
  prefs: NavPreferenceState;
  onSave: (next: NavPreferenceState) => Promise<void>;
  onReset: () => Promise<void>;
}

export const CustomizeSidebarModal: React.FC<CustomizeSidebarModalProps> = ({
  open,
  onClose,
  items,
  prefs,
  onSave,
  onReset,
}) => {
  const [hidden, setHidden] = useState<string[]>([]);
  const [pinned, setPinned] = useState<string[]>([]);
  const [order, setOrder] = useState<string[]>([]);
  const [compactMode, setCompactMode] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setHidden(prefs.hiddenKeysJson || []);
    setPinned(prefs.pinnedKeysJson || []);
    setCompactMode(Boolean(prefs.compactMode));
    const availableKeys = items.map((i) => i.navKey);
    const orderedExisting = (prefs.orderKeysJson || []).filter((k) => availableKeys.includes(k));
    const missing = availableKeys.filter((k) => !orderedExisting.includes(k));
    setOrder([...orderedExisting, ...missing]);
  }, [open, prefs, items]);

  if (!open) return null;

  const itemMap = new Map(items.map((i) => [i.navKey, i]));
  const orderedItems = order.map((k) => itemMap.get(k)).filter(Boolean) as SidebarCustomizerItem[];

  const toggleHidden = (key: string) => {
    setHidden((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const togglePinned = (key: string) => {
    setPinned((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= order.length) return;
    setOrder((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        hiddenKeysJson: hidden,
        pinnedKeysJson: pinned,
        orderKeysJson: order,
        compactMode,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await onReset();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0D131F] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-cyan-500" /> Customize Sidebar Menu
            </h3>
            <p className="text-[11px] text-slate-500">
              Pin favorites, reorder items, hide clutter, or switch to compact spacing. Permissions remain enforced by the server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200">Compact menu spacing</span>
          <button
            type="button"
            onClick={() => setCompactMode((v) => !v)}
            className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition ${
              compactMode
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
            }`}
          >
            {compactMode ? 'Compact On' : 'Standard'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5">
          {orderedItems.map((it, idx) => {
            const isHidden = hidden.includes(it.navKey);
            const isPinned = pinned.includes(it.navKey);
            return (
              <div
                key={it.navKey}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                  isHidden
                    ? 'border-slate-200 dark:border-white/[0.06] opacity-55 bg-slate-50 dark:bg-white/[0.01]'
                    : 'border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-white/[0.03]'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{it.label}</div>
                  <div className="text-[10px] text-slate-500 truncate">{it.group}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveItem(idx, -1)}
                    disabled={idx === 0}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.08] disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(idx, 1)}
                    disabled={idx === orderedItems.length - 1}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.08] disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePinned(it.navKey)}
                    className={`p-1 rounded transition ${
                      isPinned
                        ? 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-400'
                        : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-white/[0.08]'
                    }`}
                    title={isPinned ? 'Unpin' : 'Pin to top'}
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleHidden(it.navKey)}
                    className={`p-1 rounded transition ${
                      isHidden
                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                        : 'text-slate-400 hover:bg-slate-200 dark:hover:bg-white/[0.08]'
                    }`}
                    title={isHidden ? 'Show in menu' : 'Hide from menu'}
                  >
                    {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-white/[0.14] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Layout'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
