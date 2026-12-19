import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n";
import type { MediaInputTarget, UseAsInputTargetOverride } from "../utils/mediaInputTargets";

interface Props {
  targets: MediaInputTarget[];
  onSelect: (target: UseAsInputTargetOverride) => void;
  onClose: () => void;
  align?: "left" | "right";
  direction?: "up" | "down";
  anchorRect?: DOMRect | null;
}

export default function InputTargetMenu({
  targets,
  onSelect,
  onClose,
  align = "right",
  direction = "up",
  anchorRect = null,
}: Props) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  const menuContent = (
    <>
      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-faint">
        {t.useAsInputChooseTarget}
      </div>
      <div className="mt-0.5 space-y-0.5">
        {targets.map((item) => (
          <button
            key={item.paramKey}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ paramKey: item.paramKey });
              onClose();
            }}
            className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-xs text-text transition-colors hover:bg-accent/15 hover:text-accent"
          >
            <span className="truncate font-medium">{item.label}</span>
            <span className="shrink-0 rounded bg-bg-elev px-1.5 py-0.5 font-mono text-[10px] text-muted">
              {item.currentCount}/{item.max}
            </span>
          </button>
        ))}
      </div>
    </>
  );

  if (anchorRect) {
    const menuWidth = 220;
    const estHeight = Math.min(260, 38 + targets.length * 32);
    const rawLeft = align === "right" ? anchorRect.right - menuWidth : anchorRect.left;
    const left = Math.max(8, Math.min(rawLeft, window.innerWidth - menuWidth - 8));
    const preferUp = direction === "up" && anchorRect.top > estHeight + 12;
    const top = preferUp
      ? Math.max(8, anchorRect.top - estHeight - 6)
      : Math.min(window.innerHeight - estHeight - 8, anchorRect.bottom + 6);

    return createPortal(
      <div
        ref={ref}
        onClick={(e) => e.stopPropagation()}
        style={{ position: "fixed", top, left, width: menuWidth }}
        className="pointer-events-auto z-[80] rounded-lg border border-border-strong bg-panel/95 p-1.5 shadow-2xl backdrop-blur-md"
      >
        {menuContent}
      </div>,
      document.body
    );
  }

  const posCls =
    direction === "up"
      ? `bottom-full mb-1.5 ${align === "right" ? "right-0" : "left-0"}`
      : `top-full mt-1.5 ${align === "right" ? "right-0" : "left-0"}`;

  return (
    <div
      ref={ref}
      onClick={(e) => e.stopPropagation()}
      className={`pointer-events-auto absolute z-40 min-w-[200px] rounded-lg border border-border-strong bg-panel/95 p-1.5 shadow-2xl backdrop-blur-md ${posCls}`}
    >
      {menuContent}
    </div>
  );
}
