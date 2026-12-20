import { useEffect, useMemo, useRef, useState } from "react";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { useBeans, useSelectBean, type BeanWithBatches } from "../api/useBeans";
import { InUseBadge } from "./ui/InUseBadge";
import "./BeanPickerPopover.css";

function daysAgo(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (!Number.isFinite(days) || days < 0) return null;
  return days === 0 ? "Roasted today" : `${days}d off roast`;
}

function isLoaded(item: BeanWithBatches, activeBatchId?: string, activeName?: string) {
  if (activeBatchId && item.batches.some((b) => b.id === activeBatchId)) return true;
  return !!activeName && item.bean.name === activeName;
}

export function BeanPickerPopover({
  coffeeName,
  beanMeta,
  activeBatchId,
  onPickBeans,
}: {
  coffeeName?: string;
  beanMeta: string;
  activeBatchId?: string;
  onPickBeans: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { data: items } = useBeans();
  const selectBean = useSelectBean();

  const activeBeans = useMemo(() => {
    const unfrozen = (items ?? []).filter((item) => !item.batches[0]?.frozen);
    return unfrozen.sort((a, b) => {
      const aLoaded = isLoaded(a, activeBatchId, coffeeName) ? 1 : 0;
      const bLoaded = isLoaded(b, activeBatchId, coffeeName) ? 1 : 0;
      return bLoaded - aLoaded;
    });
  }, [items, activeBatchId, coffeeName]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="bean-picker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="bean-picker__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        title={[coffeeName, beanMeta].filter(Boolean).join(" · ") || undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <span className="bean-picker__text">
          <span className={`bean-picker__name truncate ${coffeeName ? "" : "bean-picker__name--empty"}`}>
            {coffeeName ?? "Select coffee"}
          </span>
          {beanMeta && <span className="bean-picker__meta truncate">{beanMeta}</span>}
        </span>
        <span className="bean-picker__well" aria-hidden="true">
          <IconChevronDown size={18} stroke={1.75} className="bean-picker__chev" />
        </span>
      </button>

      <div
        className={`bean-picker__pop ${open ? "bean-picker__pop--open" : ""}`}
        role="menu"
        aria-label="Active coffees"
        aria-hidden={!open}
      >
        <div className="bean-picker__list">
          {activeBeans.length === 0 ? (
            <p className="bean-picker__empty">No unfrozen coffees yet.</p>
          ) : (
            activeBeans.map((item) => {
              const latest = item.batches[0];
              const loaded = isLoaded(item, activeBatchId, coffeeName);
              const roast = latest?.roastDate ? daysAgo(latest.roastDate) : null;
              const sub = [item.bean.roaster, roast].filter(Boolean).join(" · ");
              return (
                <button
                  key={item.bean.id}
                  type="button"
                  role="menuitem"
                  className="bean-picker__item"
                  tabIndex={open ? 0 : -1}
                  disabled={selectBean.isPending}
                  onClick={() => {
                    if (!loaded) selectBean.mutate({ bean: item.bean, batch: latest });
                    setOpen(false);
                  }}
                >
                  <span className="bean-picker__item-text">
                    <span className="bean-picker__item-name truncate">{item.bean.name}</span>
                    {sub && <span className="bean-picker__item-sub truncate">{sub}</span>}
                  </span>
                  {loaded && <InUseBadge />}
                </button>
              );
            })
          )}
        </div>
        <div className="bean-picker__foot">
          <button
            type="button"
            role="menuitem"
            className="bean-picker__all"
            tabIndex={open ? 0 : -1}
            onClick={() => {
              setOpen(false);
              onPickBeans();
            }}
          >
            <span>All beans</span>
            <IconChevronRight size={16} stroke={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
