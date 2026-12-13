import { languages, useLanguage } from "../i18n";
import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronRight,
  ExternalLink,
  Heart,
  HelpCircle,
  Info,
  Languages,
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
  const { language, setLanguage, t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [languageOpen, setLanguageOpen] = useState(false);
  const languageButton = useRef<HTMLButtonElement>(null);
  const selectedLanguage = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (languageOpen) selectedLanguage.current?.focus();
  }, [languageOpen]);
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
      if (languageOpen && (e.key === "Escape" || e.key === "ArrowLeft")) {
        setLanguageOpen(false);
        languageButton.current?.focus();
      } else if (e.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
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
  }, [menuOpen, languageOpen]);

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
    setLanguageOpen(false);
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
        aria-label={t.menu}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title={t.menuHint}
      >
        <img
          src={`/logos/${themeId}.png`}
          alt={t.settings}
          className="brand-logo"
          draggable={false}
        />
      </button>

      {menuOpen && (
        <div
          ref={menuRef}
          className="logo-dropdown"
          role="menu"
          aria-label={t.settings}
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
            <span className="logo-menu-label">{t.alwaysOnTop}</span>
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
            <span className="logo-menu-label">{t.resetAll}</span>
          </button>

          <div className="logo-menu-divider" role="separator" />

          <div className="language-picker" role="none">
            <button
              ref={languageButton}
              type="button"
              className="logo-menu-item"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={languageOpen}
              onClick={() => setLanguageOpen(!languageOpen)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") setLanguageOpen(true);
              }}
            >
              <Languages size={14} className="logo-menu-icon" />
              <span className="logo-menu-label">{t.language}</span>
              <ChevronRight size={14} />
            </button>
            {languageOpen && (
              <div
                role="menu"
                aria-label={t.language}
                className="logo-dropdown language-options"
                onKeyDown={(e) => {
                  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                  e.preventDefault();
                  const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
                  const index = buttons.indexOf(e.target as HTMLButtonElement);
                  const delta = e.key === "ArrowDown" ? 1 : -1;
                  buttons[(index + delta + buttons.length) % buttons.length].focus();
                }}
              >
                {languages.map(({ id, name }) => (
                  <button
                    key={id}
                    ref={language === id ? selectedLanguage : undefined}
                    type="button"
                    role="menuitemradio"
                    aria-checked={language === id}
                    lang={id}
                    className="logo-menu-item"
                    onClick={() => {
                      runAction(() => setLanguage(id));
                      buttonRef.current?.focus();
                    }}
                  >
                    <span className="logo-menu-label">{name}</span>
                    {language === id && <Check size={14} className="logo-menu-check" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="logo-menu-divider" role="separator" />

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onOpenHelp)}
          >
            <HelpCircle size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">{t.help}</span>
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onCheckUpdates)}
          >
            <RefreshCw size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">{t.checkUpdates}</span>
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onReportIssue)}
          >
            <ExternalLink size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">{t.issues}</span>
          </button>

          <div className="logo-menu-divider" role="separator" />

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onOpenSupport)}
          >
            <Heart size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">{t.support}</span>
          </button>

          <button
            type="button"
            className="logo-menu-item"
            role="menuitem"
            onClick={() => runAction(onOpenAbout)}
          >
            <Info size={14} className="logo-menu-icon" />
            <span className="logo-menu-label">{t.about}</span>
          </button>
        </div>
      )}
    </>
  );
};
