import { version } from "../package.json";
import { useLanguage } from "./i18n";
import { sampleText, localizeError } from "./i18n/data";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Box, Download, Minus, Sparkles, Square, Upload, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  buildScene3D,
  exportStructure,
  getAppVersion,
  isTauriRuntime,
  listSamples,
  loadSample,
  loadStructureFromPath,
  openExternalUrl,
  parseStructure,
  setWindowIcon,
  simulateLaue,
  simulatePowderXRD,
} from "./api/client";
import {
  AboutModal,
  FactoryDefaultsModal,
  HelpModal,
  NoticeModal,
  SupportModal,
  UpdateModal,
} from "./components/AppModals";
import { LaueView } from "./components/LaueView";
import { LogoMenu } from "./components/LogoMenu";
import { PowderXRDView } from "./components/PowderXRDView";
import { Structure3DView } from "./components/Structure3DView";
import type {
  CrystalStructure,
  LaueParams,
  PowderXRDParams,
  SampleInfo,
  Scene3DOptions,
} from "./types/crystal";
import {
  buildDefaultLaueDetectorSettings,
  buildDefaultLaueParams,
  buildDefaultSceneOptions,
  buildDefaultXrdParams,
  cloneFactoryPreferences,
  loadPreferences,
  savePreferences,
  type AppPreferences,
  type AppTab,
  type AxisMode,
  type LaueDetectorDisplaySettings,
} from "./types/preferences";
import { THEME_LIST, THEMES, type ThemeId } from "./types/theme";

type ActiveModal = "help" | "update" | "support" | "about" | "factory-defaults" | null;

interface NoticeState {
  title: string;
  message: string;
}

const ISSUES_URL = "https://github.com/1CoreBrain/crysrust/issues";
const DRAG_THRESHOLD_PX = 5;

// Never show the previous crystal's result while importing or after a failed calculation.
function useCalculation<P, T>(
  structure: CrystalStructure | null,
  params: P,
  calculate: (crystal: CrystalStructure, options: P) => Promise<T>
) {
  const [state, setState] = useState<{
    crystal: CrystalStructure;
    result: T | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!structure) return;
    let current = true;
    calculate(structure, params).then(
      (result) => {
        if (current) setState({ crystal: structure, result, error: null });
      },
      (err) => {
        if (current) setState({ crystal: structure, result: null, error: String(err) });
      }
    );
    return () => { current = false; };
  }, [structure, params, calculate]);
  return state?.crystal === structure ? state : null;
}

export default function App() {
  const { language, t } = useLanguage();
  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());

  const [themeId, setThemeId] = useState<ThemeId>(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("crysrust-theme") : null;
    if (saved === "nordic-light" || saved === "obsidian-rust" || saved === "alabaster-paper") {
      return saved;
    }
    return "nordic-light";
  });
  const activeTheme = THEMES[themeId];

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeId);
    localStorage.setItem("crysrust-theme", themeId);
    // Sync HTML favicon + native OS window/taskbar icon to match active theme
    const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (link) {
      link.href = `/logos/${themeId}.png`;
    }
    setWindowIcon(themeId).catch(() => {});
  }, [themeId]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    getCurrentWindow().setAlwaysOnTop(preferences.alwaysOnTop).catch(() => {});
  }, [preferences.alwaysOnTop]);

  const [appVersion, setAppVersion] = useState<string>(version);
  useEffect(() => {
    getAppVersion()
      .then((v) => {
        if (v) setAppVersion(v);
      })
      .catch(() => {});
  }, []);

  const [samples, setSamples] = useState<SampleInfo[]>([]);
  const [importedStructures, setImportedStructures] = useState<
    Record<string, CrystalStructure>
  >({});
  const [activeSampleId, setActiveSampleId] = useState<string>("silicon");
  const [structure, setStructure] = useState<CrystalStructure | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("3d");
  const sectionLabel = { "3d": t.structure, xrd: t.powder, laue: t.laue }[activeTab];
  const [error, setError] = useState<string | null>(null);

  // 3D Structure state (initialized from saved defaults)
  const [sceneOptions, setSceneOptions] = useState<Scene3DOptions>(() =>
    buildDefaultSceneOptions(preferences)
  );
  const [showCell, setShowCell] = useState<boolean>(() => preferences.structure3d.showCell);
  const [showBonds, setShowBonds] = useState<boolean>(() => preferences.structure3d.showBonds);

  // Powder XRD state (initialized from saved defaults)
  const [xrdParams, setXrdParams] = useState<PowderXRDParams>(() =>
    buildDefaultXrdParams(preferences)
  );
  const [xrdAxis, setXrdAxis] = useState<AxisMode>(() => preferences.powderXrd.axis);

  // Single-Crystal Laue state (initialized from saved defaults)
  const [laueParams, setLaueParams] = useState<LaueParams>(() =>
    buildDefaultLaueParams(preferences)
  );
  const [laueDetectorDisplay, setLaueDetectorDisplay] = useState<LaueDetectorDisplaySettings>(() =>
    buildDefaultLaueDetectorSettings(preferences)
  );
  const [laueShowLabels, setLaueShowLabels] = useState<boolean>(() => preferences.laue.showLabels);
  const [laueShowStereogram, setLaueShowStereogram] = useState<boolean>(
    () => preferences.laue.showStereogram
  );

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);
  const [isFileDragOver, setIsFileDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlDragCounterRef = useRef<number>(0);

  const selection = useRef(0);
  const registerImportedStructures = useCallback((structures: CrystalStructure[], filename: string) => {
    if (!structures.length) return;
    const batch = ++selection.current;
    const entries: SampleInfo[] = structures.map((st, index) => {
      const block = structures.length > 1 ? ` [${index + 1}/${structures.length}]` : "";
      return {
        id: `imported-${batch}-${index}`,
        name: st.title || filename,
        format: st.source_format || "cif",
        description: `${filename}${block} (${st.space_group || st.space_group_number || "P 1"})`,
      };
    });
    const imported = Object.fromEntries(entries.map(({ id }, i) => [id, structures[i]]));
    setImportedStructures((prev) => ({ ...prev, ...imported }));
    setSamples((prev) => [...entries, ...prev]);
    setActiveSampleId(entries[0].id);
    setStructure(structures[0]);
    setError(null);
  }, []);

  // Native Tauri drag-and-drop for .cif / .mcif / .cmtx files
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    getCurrentWindow()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setIsFileDragOver(true);
        } else if (payload.type === "leave") {
          setIsFileDragOver(false);
        } else if (payload.type === "drop") {
          setIsFileDragOver(false);
          const firstPath = payload.paths?.[0];
          if (firstPath) {
            loadStructureFromPath(firstPath)
              .then(({ structures: st, filename }) => {
                registerImportedStructures(st, filename);
              })
              .catch((err) => setError(String(err)));
          }
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [registerImportedStructures]);

  // Load sample catalog and default Silicon structure on boot
  useEffect(() => {
    listSamples()
      .then((list) => setSamples((prev) => [...prev.filter((s) => s.id.startsWith("imported-")), ...list]))
      .catch((err) => setError(String(err)));
    loadSample("silicon")
      .then((st) => {
        if (selection.current !== 0) return;
        setStructure(st);
        setError(null);
      })
      .catch((err) => setError(String(err)));
  }, []);

  const scene = useCalculation(structure, sceneOptions, buildScene3D);
  const xrd = useCalculation(activeTab === "xrd" ? structure : null, xrdParams, simulatePowderXRD);
  const laue = useCalculation(activeTab === "laue" ? structure : null, laueParams, simulateLaue);
  const scene3d = scene?.result ?? null;
  const xrdResult = xrd?.result ?? null;
  const laueResult = laue?.result ?? null;
  const visibleError = error ?? xrd?.error ?? laue?.error ?? scene?.error;

  const handleSelectSample = async (id: string) => {
    const request = ++selection.current;
    try {
      const st = importedStructures[id] ?? await loadSample(id);
      if (request !== selection.current) return;
      setActiveSampleId(id);
      setStructure(st);
      setError(null);
    } catch (err) {
      if (request === selection.current) setError(String(err));
    }
  };

  const importStructureFile = async (file: File) => {
    try {
      const text = await file.text();
      const st = await parseStructure(text, file.name);
      registerImportedStructures(st, file.name);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await importStructureFile(file);
    e.target.value = "";
  };

  // HTML5 drag-and-drop fallback for browser dev mode (non-Tauri)
  const handleHtmlDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (isTauriRuntime()) return;
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      htmlDragCounterRef.current += 1;
      setIsFileDragOver(true);
    }
  };

  const handleHtmlDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (isTauriRuntime()) return;
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };

  const handleHtmlDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (isTauriRuntime()) return;
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      htmlDragCounterRef.current = Math.max(0, htmlDragCounterRef.current - 1);
      if (htmlDragCounterRef.current === 0) {
        setIsFileDragOver(false);
      }
    }
  };

  const handleHtmlDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (isTauriRuntime()) return;
    e.preventDefault();
    htmlDragCounterRef.current = 0;
    setIsFileDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!["cif", "mcif", "cmtx", "txt"].includes(ext)) {
      setError(`Unsupported file type '.${ext}'. Please drop a .cif, .mcif, or .cmtx file.`);
      return;
    }
    await importStructureFile(file);
  };

  const handleExport = async (format: "cif" | "cmtx") => {
    if (!structure) return;
    try {
      const content = await exportStructure(structure, format);
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = structure.title.replace(/[^a-z0-9_-]+/gi, "_").toLowerCase();
      a.href = url;
      a.download = `${safeName || "structure"}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleToggleAlwaysOnTop = () => {
    setPreferences((prev) => {
      const next = { ...prev, alwaysOnTop: !prev.alwaysOnTop };
      savePreferences(next);
      return next;
    });
  };

  const applySectionFromPrefs = (prefs: AppPreferences, tab: AppTab) => {
    if (tab === "3d") {
      setSceneOptions(buildDefaultSceneOptions(prefs));
      setShowCell(prefs.structure3d.showCell);
      setShowBonds(prefs.structure3d.showBonds);
    } else if (tab === "xrd") {
      setXrdParams(buildDefaultXrdParams(prefs));
      setXrdAxis(prefs.powderXrd.axis);
    } else if (tab === "laue") {
      setLaueParams(buildDefaultLaueParams(prefs));
      setLaueDetectorDisplay(buildDefaultLaueDetectorSettings(prefs));
      setLaueShowLabels(prefs.laue.showLabels);
      setLaueShowStereogram(prefs.laue.showStereogram);
    }
  };

  const applyAllSections = (prefs: AppPreferences) => {
    applySectionFromPrefs(prefs, "3d");
    applySectionFromPrefs(prefs, "xrd");
    applySectionFromPrefs(prefs, "laue");
    setResetNonce((n) => n + 1);
  };

  const handleSetCurrentDefault = () => {
    let next: AppPreferences;
    if (activeTab === "3d") {
      next = {
        ...preferences,
        structure3d: {
          supercell: [...sceneOptions.supercell],
          bond_factor: sceneOptions.bond_factor,
          show_polyhedra: sceneOptions.show_polyhedra,
          showCell,
          showBonds,
        },
      };
    } else if (activeTab === "xrd") {
      next = {
        ...preferences,
        powderXrd: {
          ...xrdParams,
          march_dollase_hkl: [...xrdParams.march_dollase_hkl],
          axis: xrdAxis,
        },
      };
    } else {
      // Save the Euler angles only. The quaternion is transient drag state.
      const { orientation_quat: _quat, ...params } = laueParams;
      next = {
        ...preferences,
        laue: {
          ...params,
          zone_axis: [...params.zone_axis],
          ...laueDetectorDisplay,
          showLabels: laueShowLabels,
          showStereogram: laueShowStereogram,
          stereogramOpacity: preferences.laue.stereogramOpacity,
        },
      };
    }

    savePreferences(next);
    setPreferences(next);
    setNotice({
      title: t.defaultsSet,
      message: t.savedFor(sectionLabel),
    });
  };

  const handleRestoreFactoryCurrent = () => {
    const defaults = cloneFactoryPreferences();
    const next = { ...preferences };
    if (activeTab === "3d") next.structure3d = defaults.structure3d;
    else if (activeTab === "xrd") next.powderXrd = defaults.powderXrd;
    else next.laue = defaults.laue;

    savePreferences(next);
    setPreferences(next);
    applySectionFromPrefs(next, activeTab);
    setActiveModal(null);
    setNotice({
      title: t.restored,
      message: t.restoredFor(sectionLabel),
    });
  };

  const handleRestoreFactoryAll = () => {
    const next = cloneFactoryPreferences();
    next.alwaysOnTop = preferences.alwaysOnTop;
    savePreferences(next);
    setPreferences(next);
    applyAllSections(next);
    setActiveModal(null);
    setNotice({
      title: t.restored,
      message: t.allRestored,
    });
  };

  const handleOpenUrl = (url: string) => {
    openExternalUrl(url).catch((err) => setError(String(err)));
  };

  // Drag window from anywhere in the top bar or brand header:
  // - Empty areas drag immediately on left mouse down.
  // - Tabs, theme pills, and the logo button trigger their normal click if released
  //   within DRAG_THRESHOLD_PX, or drag the window if held and moved past the threshold.
  const handleTitlebarMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0 || !isTauriRuntime()) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest(".win-btn, .logo-dropdown")) return;

    const interactiveBtn = target.closest(".tab-btn, .theme-pill, .brand-logo-btn");
    if (!interactiveBtn) {
      getCurrentWindow().startDragging().catch(() => {});
      return;
    }

    const startX = e.clientX;
    const startY = e.clientY;

    const cleanup = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    const onMouseMove = (moveEvent: MouseEvent) => {
      if ((moveEvent.buttons & 1) === 0) {
        cleanup();
        return;
      }
      if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) >= DRAG_THRESHOLD_PX) {
        cleanup();
        // Suppress the trailing click if the platform emits one after native drag
        const suppressClick = (clickEvent: MouseEvent) => {
          clickEvent.preventDefault();
          clickEvent.stopPropagation();
        };
        window.addEventListener("click", suppressClick, true);
        window.setTimeout(() => {
          window.removeEventListener("click", suppressClick, true);
        }, 400);
        getCurrentWindow().startDragging().catch(() => {});
      }
    };

    const onMouseUp = () => {
      cleanup();
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  }, []);

  const handleTitlebarDoubleClick = useCallback((e: React.MouseEvent) => {
    if (isTauriRuntime() && !(e.target as HTMLElement).closest("button, .logo-dropdown")) {
      getCurrentWindow().toggleMaximize().catch(() => {});
    }
  }, []);

  return (
    <div
      className="app-shell"
      onDragEnter={handleHtmlDragEnter}
      onDragOver={handleHtmlDragOver}
      onDragLeave={handleHtmlDragLeave}
      onDrop={handleHtmlDrop}
    >
      {/* Left Sidebar */}
      <aside className="sidebar">
        <div
          className="brand"
          onMouseDown={handleTitlebarMouseDown}
          onDoubleClick={handleTitlebarDoubleClick}
        >
          <LogoMenu
            themeId={themeId}
            alwaysOnTop={preferences.alwaysOnTop}
            onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
            onResetAll={() => applyAllSections(preferences)}
            onOpenHelp={() => setActiveModal("help")}
            onCheckUpdates={() => setActiveModal("update")}
            onReportIssue={() => handleOpenUrl(ISSUES_URL)}
            onOpenSupport={() => setActiveModal("support")}
            onOpenAbout={() => setActiveModal("about")}
          />
          <div className="brand-text">
            <h1>CrysRust</h1>
            <p>{t.studio}</p>
          </div>
        </div>

        <div>
          <div className="section-title">{t.files}</div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".cif,.mcif,.cmtx,.txt"
            style={{ display: "none" }}
            onChange={handleFileImport}
          />
          <button
            className="btn primary"
            style={{ width: "100%", marginBottom: 6 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} /> {t.openFile}
          </button>
          <div className="btn-row">
            <button className="btn" onClick={() => handleExport("cif")} disabled={!structure}>
              <Download size={13} /> {t.exportCif}
            </button>
            <button className="btn" onClick={() => handleExport("cmtx")} disabled={!structure}>
              <Download size={13} /> {t.exportCmtx}
            </button>
          </div>
        </div>

        <div>
          <div className="section-title">{Object.keys(importedStructures).length ? t.structures : t.samples}</div>
          <div className="sample-list">
            {samples.map((s) => (
              <button
                key={s.id}
                className={`sample-btn ${activeSampleId === s.id ? "active" : ""}`}
                onClick={() => handleSelectSample(s.id)}
              >
                <div className="name">
                  <span>{sampleText(language, s.id)?.name ?? s.name}</span>
                  <span className="tag">{s.format}</span>
                </div>
                <div className="desc">
                  {importedStructures[s.id]
                    ? t.imported(s.description)
                    : sampleText(language, s.id)?.description ?? s.description}
                </div>
              </button>
            ))}
          </div>
        </div>

        {scene3d && (
          <div className="card">
            <div className="section-title">{t.inspector}</div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              {sampleText(language, activeSampleId)?.title ?? scene3d.title}
            </div>
            <div className="kv-grid">
              <div>
                <div className="kv-label">{t.spaceGroup}</div>
                {scene3d.space_group} (#{scene3d.space_group_number})
              </div>
              <div>
                <div className="kv-label">{t.formula}</div>
                {scene3d.formula}
              </div>
              <div>
                <div className="kv-label">a / b / c (Å)</div>
                {scene3d.cell.a.toFixed(3)} / {scene3d.cell.b.toFixed(3)} /{" "}
                {scene3d.cell.c.toFixed(3)}
              </div>
              <div>
                <div className="kv-label">α / β / γ (°)</div>
                {scene3d.cell.alpha.toFixed(1)} / {scene3d.cell.beta.toFixed(1)} /{" "}
                {scene3d.cell.gamma.toFixed(1)}
              </div>
              <div>
                <div className="kv-label">{t.volume}</div>
                {scene3d.volume.toFixed(2)} Å³
              </div>
              <div>
                <div className="kv-label">{t.sites}</div>
                {structure?.sites.length ?? 0}
              </div>
            </div>
          </div>
        )}

        {visibleError && <div className="error-banner">{localizeError(language, visibleError)}</div>}
      </aside>

      {/* Main Content */}
      <main className="main-area">
        <header
          className="topbar"
          onMouseDown={handleTitlebarMouseDown}
          onDoubleClick={handleTitlebarDoubleClick}
        >
          <div className="tabs">
            <button
              className={`tab-btn ${activeTab === "3d" ? "active" : ""}`}
              onClick={() => setActiveTab("3d")}
            >
              <Box size={15} /> {t.structure}
            </button>
            <button
              className={`tab-btn ${activeTab === "xrd" ? "active" : ""}`}
              onClick={() => setActiveTab("xrd")}
            >
              <Activity size={15} /> {t.powder}
            </button>
            <button
              className={`tab-btn ${activeTab === "laue" ? "active" : ""}`}
              onClick={() => setActiveTab("laue")}
            >
              <Sparkles size={15} /> {t.laue}
            </button>
          </div>
          <div className="topbar-right">
            <div className="theme-switcher" role="group" aria-label={t.themes}>
              {THEME_LIST.map((theme) => (
                <button
                  key={theme.id}
                  className={`theme-pill ${themeId === theme.id ? "active" : ""}`}
                  onClick={() => setThemeId(theme.id)}
                  title={t.themeHint(t.themesById[theme.id])}
                >
                  <span className="theme-dot" style={{ background: theme.swatch }} />
                  {t.themesById[theme.id]}
                </button>
              ))}
            </div>
            <div className="window-controls">
              <button
                className="win-btn"
                title={t.minimize}
                onClick={() => {
                  if (isTauriRuntime()) getCurrentWindow().minimize().catch(() => {});
                }}
              >
                <Minus size={14} />
              </button>
              <button
                className="win-btn"
                title={t.maximize}
                onClick={() => {
                  if (isTauriRuntime()) getCurrentWindow().toggleMaximize().catch(() => {});
                }}
              >
                <Square size={12} />
              </button>
              <button
                className="win-btn close"
                title={t.close}
                onClick={() => {
                  if (isTauriRuntime()) getCurrentWindow().close().catch(() => {});
                }}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </header>

        {activeTab === "3d" && (
          <Structure3DView
            scene={scene3d}
            options={sceneOptions}
            onChangeOptions={setSceneOptions}
            showCell={showCell}
            onChangeShowCell={setShowCell}
            showBonds={showBonds}
            onChangeShowBonds={setShowBonds}
            onReset={() => applySectionFromPrefs(preferences, "3d")}
            onSetDefault={handleSetCurrentDefault}
            onOpenFactoryDefaults={() => setActiveModal("factory-defaults")}
            theme={activeTheme}
            resetNonce={resetNonce}
          />
        )}
        {activeTab === "xrd" && (
          <PowderXRDView
            result={xrdResult}
            params={xrdParams}
            onChangeParams={setXrdParams}
            axis={xrdAxis}
            onChangeAxis={setXrdAxis}
            onReset={() => applySectionFromPrefs(preferences, "xrd")}
            onSetDefault={handleSetCurrentDefault}
            onOpenFactoryDefaults={() => setActiveModal("factory-defaults")}
            theme={activeTheme}
            resetNonce={resetNonce}
          />
        )}
        {activeTab === "laue" && (
          <LaueView
            result={laueResult}
            params={laueParams}
            onChangeParams={setLaueParams}
            detectorDisplay={laueDetectorDisplay}
            onChangeDetectorDisplay={setLaueDetectorDisplay}
            showLabels={laueShowLabels}
            onChangeShowLabels={setLaueShowLabels}
            showStereogram={laueShowStereogram}
            onChangeShowStereogram={setLaueShowStereogram}
            stereogramOpacity={preferences.laue.stereogramOpacity}
            onReset={() => applySectionFromPrefs(preferences, "laue")}
            onSetDefault={handleSetCurrentDefault}
            onOpenFactoryDefaults={() => setActiveModal("factory-defaults")}
            theme={activeTheme}
          />
        )}
      </main>

      {isFileDragOver && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <Upload size={28} />
            <div className="drop-overlay-title">{t.dropFile}</div>
            <div className="drop-overlay-sub">{t.releaseFile}</div>
          </div>
        </div>
      )}

      {activeModal === "help" && <HelpModal onClose={() => setActiveModal(null)} />}
      {activeModal === "update" && (
        <UpdateModal
          currentVersion={appVersion}
          onClose={() => setActiveModal(null)}
          onOpenUrl={handleOpenUrl}
        />
      )}
      {activeModal === "factory-defaults" && (
        <FactoryDefaultsModal
          sectionLabel={sectionLabel}
          onRestoreCurrent={handleRestoreFactoryCurrent}
          onRestoreAll={handleRestoreFactoryAll}
          onClose={() => setActiveModal(null)}
        />
      )}
      {activeModal === "support" && (
        <SupportModal
          onClose={() => setActiveModal(null)}
          onOpenUrl={handleOpenUrl}
        />
      )}
      {activeModal === "about" && (
        <AboutModal
          themeId={themeId}
          version={appVersion}
          onClose={() => setActiveModal(null)}
          onOpenUrl={handleOpenUrl}
        />
      )}
      {notice && (
        <NoticeModal
          title={notice.title}
          message={notice.message}
          onClose={() => setNotice(null)}
        />
      )}
    </div>
  );
}
