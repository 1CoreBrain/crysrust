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
  UpdateModal,
} from "./components/AppModals";
import { LaueView } from "./components/LaueView";
import { LogoMenu } from "./components/LogoMenu";
import { PowderXRDView } from "./components/PowderXRDView";
import { Structure3DView } from "./components/Structure3DView";
import type {
  CrystalStructure,
  LaueParams,
  LaueResult,
  PowderXRDParams,
  PowderXRDResult,
  SampleInfo,
  Scene3D,
  Scene3DOptions,
} from "./types/crystal";
import {
  buildDefaultLaueDetectorSettings,
  buildDefaultLaueParams,
  buildDefaultSceneOptions,
  buildDefaultXrdParams,
  FACTORY_LAUE,
  FACTORY_POWDER_XRD,
  FACTORY_STRUCTURE_3D,
  loadPreferences,
  savePreferences,
  SECTION_LABELS,
  type AppPreferences,
  type AppTab,
  type AxisMode,
  type LaueDetectorDisplaySettings,
} from "./types/preferences";
import { THEME_LIST, THEMES, type ThemeId } from "./types/theme";

type ActiveModal = "help" | "update" | "about" | "factory-defaults" | null;

interface NoticeState {
  title: string;
  message: string;
}

const ISSUES_URL = "https://github.com/1CoreBrain/crysrust/issues";
const DRAG_THRESHOLD_PX = 5;

export default function App() {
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

  const [appVersion, setAppVersion] = useState<string>("0.2.3");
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
  const [error, setError] = useState<string | null>(null);

  // 3D Structure state (initialized from saved defaults)
  const [sceneOptions, setSceneOptions] = useState<Scene3DOptions>(() =>
    buildDefaultSceneOptions(preferences)
  );
  const [showCell, setShowCell] = useState<boolean>(() => preferences.structure3d.showCell);
  const [showBonds, setShowBonds] = useState<boolean>(() => preferences.structure3d.showBonds);
  const [scene3d, setScene3d] = useState<Scene3D | null>(null);

  // Powder XRD state (initialized from saved defaults)
  const [xrdParams, setXrdParams] = useState<PowderXRDParams>(() =>
    buildDefaultXrdParams(preferences)
  );
  const [xrdAxis, setXrdAxis] = useState<AxisMode>(() => preferences.powderXrd.axis);
  const [xrdResult, setXrdResult] = useState<PowderXRDResult | null>(null);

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
  const [laueResult, setLaueResult] = useState<LaueResult | null>(null);

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);
  const [isFileDragOver, setIsFileDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlDragCounterRef = useRef<number>(0);

  const registerImportedStructure = useCallback((st: CrystalStructure, filename: string) => {
    const importId = `imported-${Date.now()}-${filename}`;
    const newEntry: SampleInfo = {
      id: importId,
      name: st.title || filename,
      format: st.source_format || "cif",
      description: `Imported: ${filename} (${st.space_group || "P 1"})`,
    };
    setImportedStructures((prev) => ({ ...prev, [importId]: st }));
    setSamples((prev) => [newEntry, ...prev]);
    setActiveSampleId(importId);
    setStructure(st);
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
              .then(({ structure: st, filename }) => {
                registerImportedStructure(st, filename);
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
  }, [registerImportedStructure]);

  // Allow changing any numeric input box by scrolling while hovering over it (no click needed)
  useEffect(() => {
    const nativeValueSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    )?.set;

    const handleNumberWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      const target = e.target as HTMLElement | null;
      const input = target?.closest?.('input[type="number"]') as HTMLInputElement | null;
      if (!input || input.disabled || input.readOnly) return;

      e.preventDefault();

      const stepAttr = parseFloat(input.step);
      const baseStep = Number.isFinite(stepAttr) && stepAttr > 0 ? stepAttr : 1;
      const deltaStep = e.shiftKey ? baseStep * 10 : baseStep;
      const dir = e.deltaY < 0 ? 1 : -1;

      const min = input.min !== "" ? parseFloat(input.min) : -Infinity;
      const max = input.max !== "" ? parseFloat(input.max) : Infinity;
      const current = parseFloat(input.value);
      if (!Number.isFinite(current)) return;

      const rawNext = current + dir * deltaStep;
      const clamped = Math.max(min, Math.min(max, rawNext));

      const stepStr = baseStep.toString();
      const dotIdx = stepStr.indexOf(".");
      const decimals = dotIdx >= 0 ? stepStr.length - dotIdx - 1 : 0;
      const rounded = Number(clamped.toFixed(decimals));
      if (rounded === current) return;

      const formatted = decimals > 0 ? rounded.toFixed(decimals) : String(rounded);
      nativeValueSetter?.call(input, formatted);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };

    window.addEventListener("wheel", handleNumberWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", handleNumberWheel);
    };
  }, []);

  // Load sample catalog and default Silicon structure on boot
  useEffect(() => {
    listSamples()
      .then((list) => setSamples(list))
      .catch((err) => setError(String(err)));
    loadSample("silicon")
      .then((st) => {
        setStructure(st);
        setError(null);
      })
      .catch((err) => setError(String(err)));
  }, []);

  // Rebuild 3D scene whenever structure or options change
  useEffect(() => {
    if (!structure) return;
    buildScene3D(structure, sceneOptions)
      .then((s) => {
        setScene3d(s);
        setError(null);
      })
      .catch((err) => setError(String(err)));
  }, [structure, sceneOptions]);

  // Simulate Powder XRD when active tab is XRD or structure/params change
  useEffect(() => {
    if (!structure || activeTab !== "xrd") return;
    simulatePowderXRD(structure, xrdParams)
      .then((res) => {
        setXrdResult(res);
        setError(null);
      })
      .catch((err) => setError(String(err)));
  }, [structure, xrdParams, activeTab]);

  // Simulate Laue when active tab is Laue or structure/params change
  useEffect(() => {
    if (!structure || activeTab !== "laue") return;
    simulateLaue(structure, laueParams)
      .then((res) => {
        setLaueResult(res);
        setError(null);
      })
      .catch((err) => setError(String(err)));
  }, [structure, laueParams, activeTab]);

  const handleSelectSample = async (id: string) => {
    try {
      setActiveSampleId(id);
      if (importedStructures[id]) {
        setStructure(importedStructures[id]);
        setError(null);
        return;
      }
      const st = await loadSample(id);
      setStructure(st);
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const st = await parseStructure(text, file.name);
      registerImportedStructure(st, file.name);
    } catch (err) {
      setError(String(err));
    } finally {
      e.target.value = "";
    }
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
    try {
      const text = await file.text();
      const st = await parseStructure(text, file.name);
      registerImportedStructure(st, file.name);
    } catch (err) {
      setError(String(err));
    }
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

  const handleResetAll = () => {
    applySectionFromPrefs(preferences, "3d");
    applySectionFromPrefs(preferences, "xrd");
    applySectionFromPrefs(preferences, "laue");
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
          wavelength: xrdParams.wavelength,
          wavelength_ka2: xrdParams.wavelength_ka2,
          ka2_ratio: xrdParams.ka2_ratio,
          two_theta_min: xrdParams.two_theta_min,
          two_theta_max: xrdParams.two_theta_max,
          step: xrdParams.step,
          profile: xrdParams.profile,
          eta: xrdParams.eta,
          caglioti_u: xrdParams.caglioti_u,
          caglioti_v: xrdParams.caglioti_v,
          caglioti_w: xrdParams.caglioti_w,
          march_dollase_r: xrdParams.march_dollase_r,
          march_dollase_hkl: [...xrdParams.march_dollase_hkl],
          monochromator_angle: xrdParams.monochromator_angle,
          axis: xrdAxis,
        },
      };
    } else {
      next = {
        ...preferences,
        laue: {
          mode: laueParams.mode,
          lambda_min: laueParams.lambda_min,
          lambda_max: laueParams.lambda_max,
          d_min: laueParams.d_min,
          detector_distance_mm: laueParams.detector_distance_mm,
          detector_width_mm: laueParams.detector_width_mm,
          detector_height_mm: laueParams.detector_height_mm,
          zone_axis: [...laueParams.zone_axis],
          tilt_x_deg: laueParams.tilt_x_deg,
          tilt_y_deg: laueParams.tilt_y_deg,
          spin_z_deg: laueParams.spin_z_deg,
          max_hkl: laueParams.max_hkl,
          polarized: laueParams.polarized,
          zone_axis_reciprocal: laueParams.zone_axis_reciprocal,
          spotSize: laueDetectorDisplay.spotSize,
          saturation: laueDetectorDisplay.saturation,
          gamma: laueDetectorDisplay.gamma,
          show000: laueDetectorDisplay.show000,
          intensity000: laueDetectorDisplay.intensity000,
          showLabels: laueShowLabels,
          showStereogram: laueShowStereogram,
          stereogramOpacity: preferences.laue.stereogramOpacity,
        },
      };
    }

    savePreferences(next);
    setPreferences(next);
    setNotice({
      title: "Default Values Set",
      message: `The default values for ${SECTION_LABELS[activeTab]} have been set.`,
    });
  };

  const handleRestoreFactoryCurrent = () => {
    let next: AppPreferences;
    if (activeTab === "3d") {
      next = {
        ...preferences,
        structure3d: {
          ...FACTORY_STRUCTURE_3D,
          supercell: [...FACTORY_STRUCTURE_3D.supercell],
        },
      };
    } else if (activeTab === "xrd") {
      next = {
        ...preferences,
        powderXrd: {
          ...FACTORY_POWDER_XRD,
          march_dollase_hkl: [...FACTORY_POWDER_XRD.march_dollase_hkl],
        },
      };
    } else {
      next = {
        ...preferences,
        laue: {
          ...FACTORY_LAUE,
          zone_axis: [...FACTORY_LAUE.zone_axis],
        },
      };
    }

    savePreferences(next);
    setPreferences(next);
    applySectionFromPrefs(next, activeTab);
    setActiveModal(null);
    setNotice({
      title: "Factory Defaults Restored",
      message: `${SECTION_LABELS[activeTab]} has been set to factory default values.`,
    });
  };

  const handleRestoreFactoryAll = () => {
    const next: AppPreferences = {
      alwaysOnTop: preferences.alwaysOnTop,
      structure3d: {
        ...FACTORY_STRUCTURE_3D,
        supercell: [...FACTORY_STRUCTURE_3D.supercell],
      },
      powderXrd: {
        ...FACTORY_POWDER_XRD,
        march_dollase_hkl: [...FACTORY_POWDER_XRD.march_dollase_hkl],
      },
      laue: {
        ...FACTORY_LAUE,
        zone_axis: [...FACTORY_LAUE.zone_axis],
      },
    };

    savePreferences(next);
    setPreferences(next);
    applySectionFromPrefs(next, "3d");
    applySectionFromPrefs(next, "xrd");
    applySectionFromPrefs(next, "laue");
    setResetNonce((n) => n + 1);
    setActiveModal(null);
    setNotice({
      title: "Factory Defaults Restored",
      message: "All sections have been set to factory default values.",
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
            onResetAll={handleResetAll}
            onOpenHelp={() => setActiveModal("help")}
            onCheckUpdates={() => setActiveModal("update")}
            onReportIssue={() => handleOpenUrl(ISSUES_URL)}
            onOpenAbout={() => setActiveModal("about")}
          />
          <div className="brand-text">
            <h1>CrysRust</h1>
            <p>Crystallography &amp; Diffraction Studio</p>
          </div>
        </div>

        <div>
          <div className="section-title">Import / Export</div>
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
            <Upload size={14} /> Open .CIF / .CMTX File
          </button>
          <div className="btn-row">
            <button className="btn" onClick={() => handleExport("cif")} disabled={!structure}>
              <Download size={13} /> Export CIF
            </button>
            <button className="btn" onClick={() => handleExport("cmtx")} disabled={!structure}>
              <Download size={13} /> Export CMTX
            </button>
          </div>
        </div>

        <div>
          <div className="section-title">Built-in Samples</div>
          <div className="sample-list">
            {samples.map((s) => (
              <button
                key={s.id}
                className={`sample-btn ${activeSampleId === s.id ? "active" : ""}`}
                onClick={() => handleSelectSample(s.id)}
              >
                <div className="name">
                  <span>{s.name}</span>
                  <span className="tag">{s.format}</span>
                </div>
                <div className="desc">{s.description}</div>
              </button>
            ))}
          </div>
        </div>

        {scene3d && (
          <div className="card">
            <div className="section-title">Structure Inspector</div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{scene3d.title}</div>
            <div className="kv-grid">
              <div>
                <div className="kv-label">Space Group</div>
                {scene3d.space_group} (#{scene3d.space_group_number})
              </div>
              <div>
                <div className="kv-label">Formula (cell)</div>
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
                <div className="kv-label">Volume</div>
                {scene3d.volume.toFixed(2)} Å³
              </div>
              <div>
                <div className="kv-label">Asym. Sites</div>
                {structure?.sites.length ?? 0}
              </div>
            </div>
          </div>
        )}

        {error && <div className="error-banner">{error}</div>}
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
              <Box size={15} /> 3D Structure
            </button>
            <button
              className={`tab-btn ${activeTab === "xrd" ? "active" : ""}`}
              onClick={() => setActiveTab("xrd")}
            >
              <Activity size={15} /> Powder XRD
            </button>
            <button
              className={`tab-btn ${activeTab === "laue" ? "active" : ""}`}
              onClick={() => setActiveTab("laue")}
            >
              <Sparkles size={15} /> Single-Crystal Laue
            </button>
          </div>
          <div className="topbar-right">
            <div className="theme-switcher" role="group" aria-label="Theme Switcher">
              {THEME_LIST.map((t) => (
                <button
                  key={t.id}
                  className={`theme-pill ${themeId === t.id ? "active" : ""}`}
                  onClick={() => setThemeId(t.id)}
                  title={`Switch to ${t.label} theme`}
                >
                  <span className="theme-dot" style={{ background: t.swatch }} />
                  {t.label}
                </button>
              ))}
            </div>
            <div className="window-controls">
              <button
                className="win-btn"
                title="Minimize"
                onClick={() => {
                  if (isTauriRuntime()) getCurrentWindow().minimize().catch(() => {});
                }}
              >
                <Minus size={14} />
              </button>
              <button
                className="win-btn"
                title="Maximize / Restore"
                onClick={() => {
                  if (isTauriRuntime()) getCurrentWindow().toggleMaximize().catch(() => {});
                }}
              >
                <Square size={12} />
              </button>
              <button
                className="win-btn close"
                title="Close"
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
            <div className="drop-overlay-title">Drop .CIF or .CMTX file to load</div>
            <div className="drop-overlay-sub">Release to import into CrysRust</div>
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
          sectionLabel={SECTION_LABELS[activeTab]}
          onRestoreCurrent={handleRestoreFactoryCurrent}
          onRestoreAll={handleRestoreFactoryAll}
          onClose={() => setActiveModal(null)}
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
