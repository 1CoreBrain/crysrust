import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  Heart,
  HelpCircle,
  Info,
  Pin,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import type { ThemeId } from "../types/theme";

interface LogoMenuProps {
  themeId: ThemeId;
  alwaysOnTop: boolean;
  onToggleAlwaysOnTop: () => void;
  onResetAll: () => void;
  onOpenHelp: () => void;
  onCheckUpdates: () => void;
  onReportIssue: () => void;
  onOpenSupport: () => void;
  onOpenAbout: () => void;
  onLogoMouseDown?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export const LogoMenu: React.FC<LogoMenuProps> = ({
  themeId,
  alwaysOnTop,
  onToggleAlwaysOnTop,
  onResetAll,
  onOpenHelp,
  onCheckUpdates,
  onReportIssue,
  onOpenSupport,
  onOpenAbout,
  onLogoMouseDown,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 58, left: 14 });
  const [rightShrunk, setRightShrunk] = useState(false);

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const shrinkTimerRef = useRef<number | null>(null);
  const rightPressAtRef = useRef<number>(0);

  const clearShrinkTimer = () => {
    if (shrinkTimerRef.current !== null) {
      window.clearTimeout(shrinkTimerRef.current);
      shrinkTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearShrinkTimer();
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        (buttonRef.current && target && buttonRef.current.contains(target)) ||
        (menuRef.current && target && menuRef.current.contains(target))
      ) {
        return;
      }
      setMenuOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };

    const handleClose = () => setMenuOpen(false);

    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleClose);
    window.addEventListener("blur", handleClose);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleClose);
      window.removeEventListener("blur", handleClose);
    };
  }, [menuOpen]);

  const handleLeftClick = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      setMenuPos({
        top: Math.round(rect.bottom + 8),
        left: Math.round(rect.left),
      });
    }
    setMenuOpen(true);
  };

  const triggerRightRelease = () => {
    const elapsed = performance.now() - rightPressAtRef.current;
    const remaining = Math.max(0, 150 - elapsed);
    clearShrinkTimer();
    if (remaining === 0) {
      setRightShrunk(false);
    } else {
      shrinkTimerRef.current = window.setTimeout(() => {
        setRightShrunk(false);
        shrinkTimerRef.current = null;
      }, remaining);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button === 2) {
      clearShrinkTimer();
      rightPressAtRef.current = performance.now();
      setRightShrunk(true);
    } else if (e.button === 0) {
      onLogoMouseDown?.(e);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.button === 2) {
      triggerRightRelease();
    }
  };

  const handleMouseLeave = () => {
    if (rightShrunk) {
      triggerRightRelease();
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    clearShrinkTimer();
    setRightShrunk(true);
    shrinkTimerRef.current = window.setTimeout(() => {
      setRightShrunk(false);
      shrinkTimerRef.current = null;
    }, 190);
  };

  const runAction = (fn: () => void) => {
    setMenuOpen(false);
    fn();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`brand-logo-btn${menuOpen ? " menu-open" : ""}${rightShrunk ? " right-shrunk" : ""}`}
        onClick={handleLeftClick}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onContextMenu={handleContextMenu}
        aria-label="CrysRust Settings Menu"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title="Settings & Menu (Left-click, or drag to move window)"
      >
        <img
          src={`/logos/${themeId}.png`}
          alt="CrysRust Settings"
          className="brand-logo"
          draggable={false}
        />
      </button>

      {menuOpen && (
        <div
          ref={menuRef}
          className="logo-dropdown"
          role="menu"
          aria-label="CrysRust Settings"
          style={{ top: menuPos.top, left: menuPos.left }}
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="logo-menu-item"
            role="menuitemcheckbox"
            aria-checked={alwaysOnTop}
            onClick={() => runAction(onToggleAlwaysOnTop)}
          >
            <Pin size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">Always on Top</span>
            {alwaysOnTop && (
              <span className="logo-menu-check" aria-hidden="true">
                <Check size={13} />
              </span>
            )}
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onResetAll)}
          >
            <RotateCcw size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">Reset All Views &amp; Params</span>
          </button>

          <div className="logo-menu-divider" role="separator" />

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onOpenHelp)}
          >
            <HelpCircle size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">Help &amp; Controls</span>
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onCheckUpdates)}
          >
            <RefreshCw size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">Check for Updates...</span>
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onReportIssue)}
          >
            <ExternalLink size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">Report an Issue</span>
          </button>

          <div className="logo-menu-divider" role="separator" />

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onOpenSupport)}
          >
            <Heart size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">Support CrysRust</span>
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onOpenAbout)}
          >
            <Info size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">About CrysRust</span>
          </button>
        </div>
      )}
    </>
  );
};
