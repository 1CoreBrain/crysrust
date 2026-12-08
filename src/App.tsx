import React, { useEffect, useRef, useState } from "react";
import { Activity, Box, Download, Minus, Sparkles, Square, Upload, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  buildScene3D,
  exportStructure,
  getAppVersion,
  isTauriRuntime,
  listSamples,
  loadSample,
  openExternalUrl,
  parseStructure,
  setWindowIcon,
  simulateLaue,
  simulatePowderXRD,
} from "./api/client";
import {
  AboutModal,
  HelpModal,
  PreferencesModal,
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
  buildDefaultLaueParams,
  buildDefaultSceneOptions,
  buildDefaultXrdParams,
  loadPreferences,
  savePreferences,
  type AppPreferences,
  type AppTab,
} from "./types/preferences";
import { THEME_LIST, THEMES, type ThemeId } from "./types/theme";

type ActiveModal = "help" | "update" | "preferences" | "about" | null;

const ISSUES_URL = "https://github.com/1CoreBrain/crysrust/issues";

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

  const [appVersion, setAppVersion] = useState<string>("0.2.0");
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
  const [activeTab, setActiveTab] = useState<AppTab>(() => preferences.defaultTab);
  const [error, setError] = useState<string | null>(null);

  const [sceneOptions, setSceneOptions] = useState<Scene3DOptions>(() =>
    buildDefaultSceneOptions(preferences)
  );
  const [scene3d, setScene3d] = useState<Scene3D | null>(null);

  const [xrdParams, setXrdParams] = useState<PowderXRDParams>(() =>
    buildDefaultXrdParams(preferences)
  );
  const [xrdResult, setXrdResult] = useState<PowderXRDResult | null>(null);

  const [laueParams, setLaueParams] = useState<LaueParams>(() =>
    buildDefaultLaueParams(preferences)
  );
  const [laueResult, setLaueResult] = useState<LaueResult | null>(null);

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      const importId = `imported-${Date.now()}-${file.name}`;
      const newEntry: SampleInfo = {
        id: importId,
        name: st.title || file.name,
        format: st.source_format || "cif",
        description: `Imported: ${file.name} (${st.space_group || "P 1"})`,
      };
      setImportedStructures((prev) => ({ ...prev, [importId]: st }));
      setSamples((prev) => [newEntry, ...prev]);
      setActiveSampleId(importId);
      setStructure(st);
      setError(null);
    } catch (err) {
      setError(String(err));
    } finally {
      e.target.value = "";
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

  const handleSavePreferences = (next: AppPreferences) => {
    savePreferences(next);
    setPreferences(next);
    setSceneOptions((prev) => ({ ...prev, show_polyhedra: next.sceneShowPolyhedra }));
    setXrdParams((prev) => ({
      ...prev,
      wavelength: next.xrdWavelength,
      wavelength_ka2: next.xrdKa2Ratio > 0 ? next.xrdWavelengthKa2 : null,
      ka2_ratio: next.xrdKa2Ratio,
    }));
    setLaueParams((prev) => ({ ...prev, mode: next.laueMode }));
  };

  const handleResetAll = () => {
    setSceneOptions(buildDefaultSceneOptions(preferences));
    setXrdParams(buildDefaultXrdParams(preferences));
    setLaueParams(buildDefaultLaueParams(preferences));
    setResetNonce((n) => n + 1);
  };

  const handleOpenUrl = (url: string) => {
    openExternalUrl(url).catch((err) => setError(String(err)));
  };

  return (
    <div className="app-shell">
      {/* Left Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <LogoMenu
            themeId={themeId}
            alwaysOnTop={preferences.alwaysOnTop}
            onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
            onOpenPreferences={() => setActiveModal("preferences")}
            onResetAll={handleResetAll}
            onOpenHelp={() => setActiveModal("help")}
            onCheckUpdates={() => setActiveModal("update")}
            onReportIssue={() => handleOpenUrl(ISSUES_URL)}
            onOpenAbout={() => setActiveModal("about")}
          />
          <div className="brand-text" data-tauri-drag-region>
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
          data-tauri-drag-region
          onDoubleClick={(e) => {
            if (
              isTauriRuntime() &&
              !(e.target as HTMLElement).closest("button")
            ) {
              getCurrentWindow().toggleMaximize().catch(() => {});
            }
          }}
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
            onReset={() => setSceneOptions(buildDefaultSceneOptions(preferences))}
            theme={activeTheme}
            resetNonce={resetNonce}
          />
        )}
        {activeTab === "xrd" && (
          <PowderXRDView
            result={xrdResult}
            params={xrdParams}
            onChangeParams={setXrdParams}
            onReset={() => setXrdParams(buildDefaultXrdParams(preferences))}
            theme={activeTheme}
            resetNonce={resetNonce}
          />
        )}
        {activeTab === "laue" && (
          <LaueView
            result={laueResult}
            params={laueParams}
            onChangeParams={setLaueParams}
            onReset={() => setLaueParams(buildDefaultLaueParams(preferences))}
            theme={activeTheme}
            defaultShowStereogram={preferences.laueShowStereogram}
            stereogramOpacity={preferences.laueStereogramOpacity}
            resetNonce={resetNonce}
          />
        )}
      </main>

      {activeModal === "help" && <HelpModal onClose={() => setActiveModal(null)} />}
      {activeModal === "update" && (
        <UpdateModal
          currentVersion={appVersion}
          onClose={() => setActiveModal(null)}
          onOpenUrl={handleOpenUrl}
        />
      )}
      {activeModal === "preferences" && (
        <PreferencesModal
          preferences={preferences}
          currentTab={activeTab}
          currentXrdParams={xrdParams}
          currentLaueParams={laueParams}
          currentSceneOptions={sceneOptions}
          currentAlwaysOnTop={preferences.alwaysOnTop}
          onSave={handleSavePreferences}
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
    </div>
  );
}
