import React, { useEffect, useRef, useState } from "react";
import { Activity, Box, Download, Minus, Sparkles, Square, Upload, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  buildScene3D,
  exportStructure,
  isTauriRuntime,
  listSamples,
  loadSample,
  parseStructure,
  setWindowIcon,
  simulateLaue,
  simulatePowderXRD,
} from "./api/client";
import { LaueView } from "./components/LaueView";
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
import { THEME_LIST, THEMES, type ThemeId } from "./types/theme";

type Tab = "3d" | "xrd" | "laue";

const DEFAULT_SCENE_OPTIONS: Scene3DOptions = {
  supercell: [1, 1, 1],
  bond_factor: 1.18,
  show_polyhedra: true,
  poly_min_coord: 4,
};

const DEFAULT_XRD_PARAMS: PowderXRDParams = {
  wavelength: 1.540598,
  wavelength_ka2: 1.544426,
  ka2_ratio: 0.5,
  two_theta_min: 10,
  two_theta_max: 90,
  step: 0.05,
  profile: "pseudo_voigt",
  eta: 0.5,
  caglioti_u: 0.01,
  caglioti_v: -0.005,
  caglioti_w: 0.025,
  march_dollase_r: 1.0,
  march_dollase_hkl: [0, 0, 1],
  monochromator_angle: 0.0,
};

const DEFAULT_LAUE_PARAMS: LaueParams = {
  mode: "back_reflection",
  lambda_min: 0.5,
  lambda_max: 2.5,
  d_min: 0.6,
  detector_distance_mm: 35,
  detector_width_mm: 100,
  detector_height_mm: 100,
  zone_axis: [0, 0, 1],
  tilt_x_deg: 0,
  tilt_y_deg: 0,
  spin_z_deg: 0,
  max_hkl: 12,
  orientation_quat: null,
  polarized: true,
  zone_axis_reciprocal: false,
};

export default function App() {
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

  const [samples, setSamples] = useState<SampleInfo[]>([]);
  const [importedStructures, setImportedStructures] = useState<
    Record<string, CrystalStructure>
  >({});
  const [activeSampleId, setActiveSampleId] = useState<string>("silicon");
  const [structure, setStructure] = useState<CrystalStructure | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("3d");
  const [error, setError] = useState<string | null>(null);

  const [sceneOptions, setSceneOptions] = useState<Scene3DOptions>(DEFAULT_SCENE_OPTIONS);
  const [scene3d, setScene3d] = useState<Scene3D | null>(null);

  const [xrdParams, setXrdParams] = useState<PowderXRDParams>(DEFAULT_XRD_PARAMS);
  const [xrdResult, setXrdResult] = useState<PowderXRDResult | null>(null);

  const [laueParams, setLaueParams] = useState<LaueParams>(DEFAULT_LAUE_PARAMS);
  const [laueResult, setLaueResult] = useState<LaueResult | null>(null);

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

  return (
    <div className="app-shell">
      {/* Left Sidebar */}
      <aside className="sidebar">
        <div className="brand" data-tauri-drag-region>
          <img
            src={`/logos/${themeId}.png`}
            alt="CrysRust Logo"
            className="brand-logo"
          />
          <div data-tauri-drag-region>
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
            onReset={() => setSceneOptions(DEFAULT_SCENE_OPTIONS)}
            theme={activeTheme}
          />
        )}
        {activeTab === "xrd" && (
          <PowderXRDView
            result={xrdResult}
            params={xrdParams}
            onChangeParams={setXrdParams}
            onReset={() => setXrdParams(DEFAULT_XRD_PARAMS)}
            theme={activeTheme}
          />
        )}
        {activeTab === "laue" && (
          <LaueView
            result={laueResult}
            params={laueParams}
            onChangeParams={setLaueParams}
            onReset={() => setLaueParams(DEFAULT_LAUE_PARAMS)}
            theme={activeTheme}
          />
        )}
      </main>
    </div>
  );
}
