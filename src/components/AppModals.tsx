import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import type { LaueParams, PowderXRDParams, Scene3DOptions } from "../types/crystal";
import {
  detectXrdTargetId,
  FACTORY_PREFERENCES,
  XRD_TARGET_PRESETS,
  type AppPreferences,
  type AppTab,
  type XrdTargetId,
} from "../types/preferences";
import type { ThemeId } from "../types/theme";

const REPO_URL = "https://github.com/1CoreBrain/crysrust";
const RELEASES_URL = "https://github.com/1CoreBrain/crysrust/releases";
const LATEST_RELEASE_API = "https://api.github.com/repos/1CoreBrain/crysrust/releases/latest";

const ModalShell: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, footer, children }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-dialog">
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close modal"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
};

/* =========================================================================
 * Help & Controls Modal
 * ========================================================================= */

export const HelpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  return (
    <ModalShell
      title="Help & Controls"
      subtitle="Quick reference for 3D Structure, Powder XRD, Single-Crystal Laue, and file formats"
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          Got It
        </button>
      }
    >
      <div className="help-section">
        <h3>3D Structure Viewer</h3>
        <div className="help-grid">
          <span className="kbd">Left-Drag</span>
          <span>Unrestricted 3D quaternion rotation with smooth damping</span>
          <span className="kbd">Scroll Wheel</span>
          <span>Zoom in and out around the crystal</span>
          <span className="kbd">Right-Drag</span>
          <span>Pan camera view</span>
          <span className="kbd">Hover Atom</span>
          <span>Inspect element symbol and site label</span>
          <span className="kbd">Side Controls</span>
          <span>
            Toggle unit cell wireframe, bonds, coordination polyhedra, supercell{" "}
            <code>a × b × c</code>, and <code>[100] / [010] / [001] / [111]</code> view presets
          </span>
        </div>
      </div>

      <div className="help-section">
        <h3>Powder XRD Simulator</h3>
        <div className="help-grid">
          <span className="kbd">Axis Toggle</span>
          <span>
            Switch between <code>2θ (°)</code>, <code>d-spacing (Å)</code>, and <code>Q (Å⁻¹)</code>
          </span>
          <span className="kbd">X-Ray Source</span>
          <span>
            Select Cu / Mo / Co / Cr Kα presets or enter a custom wavelength and Kα2/Kα1 ratio
          </span>
          <span className="kbd">Profile &amp; Texture</span>
          <span>Pseudo-Voigt, Gaussian, or Lorentzian + March–Dollase preferred orientation</span>
          <span className="kbd">Peak Table</span>
          <span>Click any column header to sort; drag the horizontal grip bar to resize the plot</span>
        </div>
      </div>

      <div className="help-section">
        <h3>Single-Crystal Laue Simulator</h3>
        <div className="help-grid">
          <span className="kbd">Left-Drag</span>
          <span>
            1:1 cursor-tracking 3D quaternion rotation on the detector or inside the Mini Stereogram
          </span>
          <span className="kbd">Scroll Wheel</span>
          <span>Adjust detector Camera Length (mm) directly on the pattern</span>
          <span className="kbd">Shift / Right-Drag</span>
          <span>Spin the crystal smoothly around the incident X-ray beam axis</span>
          <span className="kbd">Detector Modes</span>
          <span>
            Switch Back-Reflection vs. Transmission; align along direct <code>[u v w]</code> or
            reciprocal <code>(h k l)*</code> zone axes
          </span>
        </div>
      </div>

      <div className="help-section">
        <h3>Files &amp; Logo Menu</h3>
        <div className="help-grid">
          <span className="kbd">.CIF / .MCIF / .CMTX</span>
          <span>Import crystallographic structures and export CIF or CMTX from the sidebar</span>
          <span className="kbd">Logo Left-Click</span>
          <span>Open settings, preferences, Always on Top, resets, Help, Updates, and About</span>
          <span className="kbd">Logo Right-Click</span>
          <span>Quick shrink tactile feedback without opening the menu</span>
        </div>
      </div>
    </ModalShell>
  );
};

/* =========================================================================
 * Check for Updates Modal
 * ========================================================================= */

interface ReleaseInfo {
  tag_name: string;
  name: string;
  html_url: string;
  body: string;
  published_at: string;
}

function parseSemverTuple(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0];
  const parts = cleaned.split(".").map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function compareSemver(a: string, b: string): number {
  const pa = parseSemverTuple(a);
  const pb = parseSemverTuple(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export const UpdateModal: React.FC<{
  currentVersion: string;
  onClose: () => void;
  onOpenUrl: (url: string) => void;
}> = ({ currentVersion, onClose, onOpenUrl }) => {
  const [status, setStatus] = useState<"checking" | "up-to-date" | "update-available" | "error">(
    "checking"
  );
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [checkNonce, setCheckNonce] = useState(0);

  const runCheck = useCallback(() => {
    setCheckNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("checking");
    setErrorMsg("");

    fetch(LATEST_RELEASE_API, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`GitHub API responded with HTTP ${res.status}`);
        }
        return (await res.json()) as ReleaseInfo;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRelease(data);
        const cmp = compareSemver(data.tag_name, currentVersion);
        setStatus(cmp > 0 ? "update-available" : "up-to-date");
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setStatus("error");
      });

    return () => controller.abort();
  }, [currentVersion, checkNonce]);

  const releaseSummaryLines = release?.body
    ? release.body
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("|") && !line.startsWith("---"))
        .slice(0, 6)
    : [];

  return (
    <ModalShell
      title="Check for Updates"
      subtitle={`Installed version: v${currentVersion.replace(/^v/i, "")}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={runCheck} disabled={status === "checking"}>
            <RefreshCw size={13} /> Check Again
          </button>
          {status === "update-available" && release?.html_url ? (
            <button
              type="button"
              className="btn primary"
              onClick={() => onOpenUrl(release.html_url)}
            >
              <Download size={13} /> Download Release
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={onClose}>
              Close
            </button>
          )}
        </>
      }
    >
      {status === "checking" && (
        <div className="status-card">
          <RefreshCw size={18} className="spin" />
          <div>
            <div className="status-title">Checking GitHub Releases...</div>
            <div className="status-sub">Querying latest CrysRust release metadata</div>
          </div>
        </div>
      )}

      {status === "up-to-date" && (
        <div className="status-card success">
          <CheckCircle2 size={18} />
          <div>
            <div className="status-title">
              You're up to date (v{currentVersion.replace(/^v/i, "")})
            </div>
            <div className="status-sub">
              {release?.tag_name
                ? `Latest published release on GitHub is ${release.tag_name}.`
                : "Running the latest published release."}
            </div>
          </div>
        </div>
      )}

      {status === "update-available" && release && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="status-card accent">
            <Sparkles size={18} />
            <div>
              <div className="status-title">Update available: {release.tag_name}</div>
              <div className="status-sub">
                {release.name || `Release ${release.tag_name}`} · Published{" "}
                {release.published_at ? new Date(release.published_at).toLocaleDateString() : ""}
              </div>
            </div>
          </div>
          {releaseSummaryLines.length > 0 && (
            <div className="release-notes-box">
              {releaseSummaryLines.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {status === "error" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="status-card danger">
            <AlertCircle size={18} />
            <div>
              <div className="status-title">Unable to check for updates</div>
              <div className="status-sub">{errorMsg || "Network request failed."}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn"
            style={{ alignSelf: "flex-start" }}
            onClick={() => onOpenUrl(RELEASES_URL)}
          >
            <ExternalLink size={13} /> Open GitHub Releases
          </button>
        </div>
      )}
    </ModalShell>
  );
};

/* =========================================================================
 * Preferences Modal (Persisted in localStorage across launches)
 * ========================================================================= */

export const PreferencesModal: React.FC<{
  preferences: AppPreferences;
  currentTab: AppTab;
  currentXrdParams: PowderXRDParams;
  currentLaueParams: LaueParams;
  currentSceneOptions: Scene3DOptions;
  currentAlwaysOnTop: boolean;
  onSave: (next: AppPreferences) => void;
  onClose: () => void;
}> = ({
  preferences,
  currentTab,
  currentXrdParams,
  currentLaueParams,
  currentSceneOptions,
  currentAlwaysOnTop,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<AppPreferences>(preferences);

  const handleTargetChange = (targetId: XrdTargetId) => {
    if (targetId === "custom") {
      setDraft((prev) => ({ ...prev, xrdTargetId: "custom" }));
      return;
    }
    const preset = XRD_TARGET_PRESETS.find((p) => p.id === targetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      xrdTargetId: preset.id,
      xrdWavelength: preset.ka1,
      xrdWavelengthKa2: preset.ka2,
    }));
  };

  const handleUseCurrentView = () => {
    setDraft((prev) => ({
      ...prev,
      defaultTab: currentTab,
      xrdTargetId: detectXrdTargetId(currentXrdParams.wavelength),
      xrdWavelength: currentXrdParams.wavelength,
      xrdWavelengthKa2: currentXrdParams.wavelength_ka2 ?? currentXrdParams.wavelength * 1.0025,
      xrdKa2Ratio: currentXrdParams.ka2_ratio,
      laueMode: currentLaueParams.mode,
      sceneShowPolyhedra: currentSceneOptions.show_polyhedra,
      alwaysOnTop: currentAlwaysOnTop,
    }));
  };

  const handleRestoreFactory = () => {
    setDraft({ ...FACTORY_PREFERENCES });
  };

  const handleSave = () => {
    onSave({
      ...draft,
      xrdWavelength: Math.max(0.05, Math.min(20, draft.xrdWavelength || 1.540598)),
      xrdWavelengthKa2: Math.max(0.05, Math.min(20, draft.xrdWavelengthKa2 || 1.544426)),
      xrdKa2Ratio: Math.max(0, Math.min(1, Number.isFinite(draft.xrdKa2Ratio) ? draft.xrdKa2Ratio : 0.5)),
      laueStereogramOpacity: Math.max(0.1, Math.min(1.0, draft.laueStereogramOpacity)),
    });
    onClose();
  };

  return (
    <ModalShell
      title="Preferences"
      subtitle="Default startup settings saved automatically across app launches"
      onClose={onClose}
      footer={
        <div className="modal-footer-split">
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn" onClick={handleRestoreFactory}>
              <RotateCcw size={13} /> Factory Defaults
            </button>
            <button type="button" className="btn" onClick={handleUseCurrentView}>
              Use Current View
            </button>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn primary" onClick={handleSave}>
              Save Defaults
            </button>
          </div>
        </div>
      }
    >
      <div className="pref-group">
        <div className="section-title">Startup &amp; Window</div>
        <div className="pref-row">
          <label htmlFor="pref-default-tab">Startup View</label>
          <select
            id="pref-default-tab"
            value={draft.defaultTab}
            onChange={(e) => setDraft({ ...draft, defaultTab: e.target.value as AppTab })}
          >
            <option value="3d">3D Structure</option>
            <option value="xrd">Powder XRD</option>
            <option value="laue">Single-Crystal Laue</option>
          </select>
        </div>
        <label className="pref-check">
          <input
            type="checkbox"
            checked={draft.alwaysOnTop}
            onChange={(e) => setDraft({ ...draft, alwaysOnTop: e.target.checked })}
          />
          <span>Keep window Always on Top by default</span>
        </label>
      </div>

      <div className="pref-group">
        <div className="section-title">3D Structure Defaults</div>
        <label className="pref-check">
          <input
            type="checkbox"
            checked={draft.sceneShowPolyhedra}
            onChange={(e) => setDraft({ ...draft, sceneShowPolyhedra: e.target.checked })}
          />
          <span>Show coordination polyhedra by default</span>
        </label>
      </div>

      <div className="pref-group">
        <div className="section-title">Powder XRD Default Source</div>
        <div className="pref-row">
          <label htmlFor="pref-xrd-target">X-Ray Target</label>
          <select
            id="pref-xrd-target"
            value={draft.xrdTargetId}
            onChange={(e) => handleTargetChange(e.target.value as XrdTargetId)}
          >
            {XRD_TARGET_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">Custom Wavelength</option>
          </select>
        </div>
        <div className="grid-3">
          <div className="pref-field">
            <label htmlFor="pref-xrd-ka1">λ Kα1 (Å)</label>
            <input
              id="pref-xrd-ka1"
              type="number"
              step="0.0001"
              min="0.1"
              max="10"
              value={draft.xrdWavelength}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isFinite(v)) return;
                setDraft({
                  ...draft,
                  xrdTargetId: detectXrdTargetId(v),
                  xrdWavelength: v,
                });
              }}
            />
          </div>
          <div className="pref-field">
            <label htmlFor="pref-xrd-ka2">λ Kα2 (Å)</label>
            <input
              id="pref-xrd-ka2"
              type="number"
              step="0.0001"
              min="0.1"
              max="10"
              value={draft.xrdWavelengthKa2}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isFinite(v)) return;
                setDraft({ ...draft, xrdWavelengthKa2: v });
              }}
            />
          </div>
          <div className="pref-field">
            <label htmlFor="pref-xrd-ratio">Kα2/Kα1 Ratio</label>
            <input
              id="pref-xrd-ratio"
              type="number"
              step="0.05"
              min="0"
              max="1"
              value={draft.xrdKa2Ratio}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isFinite(v)) return;
                setDraft({ ...draft, xrdKa2Ratio: v });
              }}
            />
          </div>
        </div>
      </div>

      <div className="pref-group">
        <div className="section-title">Single-Crystal Laue Defaults</div>
        <div className="pref-row">
          <label htmlFor="pref-laue-mode">Detector Geometry</label>
          <select
            id="pref-laue-mode"
            value={draft.laueMode}
            onChange={(e) =>
              setDraft({
                ...draft,
                laueMode: e.target.value as AppPreferences["laueMode"],
              })
            }
          >
            <option value="back_reflection">Back-Reflection</option>
            <option value="transmission">Transmission</option>
          </select>
        </div>
        <label className="pref-check">
          <input
            type="checkbox"
            checked={draft.laueShowStereogram}
            onChange={(e) => setDraft({ ...draft, laueShowStereogram: e.target.checked })}
          />
          <span>Show Mini Stereogram by default</span>
        </label>
        <div className="pref-row">
          <label htmlFor="pref-stereo-opacity">
            Stereogram Body Opacity ({Math.round(draft.laueStereogramOpacity * 100)}%)
          </label>
          <input
            id="pref-stereo-opacity"
            type="range"
            min="0.10"
            max="1.00"
            step="0.02"
            value={draft.laueStereogramOpacity}
            onChange={(e) =>
              setDraft({ ...draft, laueStereogramOpacity: parseFloat(e.target.value) })
            }
          />
        </div>
      </div>
    </ModalShell>
  );
};

/* =========================================================================
 * About CrysRust Modal
 * ========================================================================= */

export const AboutModal: React.FC<{
  themeId: ThemeId;
  version: string;
  onClose: () => void;
  onOpenUrl: (url: string) => void;
}> = ({ themeId, version, onClose, onOpenUrl }) => {
  const [copied, setCopied] = useState(false);
  const cleanVersion = version.replace(/^v/i, "");

  const handleCopyVersion = async () => {
    const info = `CrysRust v${cleanVersion} (${navigator.platform || "Desktop"})`;
    try {
      await navigator.clipboard.writeText(info);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <ModalShell
      title="About CrysRust"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={handleCopyVersion}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? "Copied!" : "Copy Version Info"}
          </button>
          <button type="button" className="btn primary" onClick={() => onOpenUrl(REPO_URL)}>
            <ExternalLink size={13} /> GitHub Repository
          </button>
        </>
      }
    >
      <div className="about-hero">
        <img
          src={`/logos/${themeId}.png`}
          alt="CrysRust"
          className="about-logo"
          draggable={false}
        />
        <div>
          <div className="about-title">CrysRust</div>
          <div className="about-sub">
            v{cleanVersion} · Crystallography &amp; Diffraction Studio
          </div>
          <div className="about-badge">MIT License · Independent Open-Source Project</div>
        </div>
      </div>

      <div className="help-section">
        <h3>Scientific Data &amp; Engine</h3>
        <ul className="about-list">
          <li>
            Pure-Rust crystallography engine (<code>crysrust-core</code>) with IUCr CIF and CMTX
            parsers/exporters
          </li>
          <li>Embedded 564-entry IUCr 230 space-group table (all Hall/H–M settings &amp; origins)</li>
          <li>98-element International Tables (IT92) Cromer–Mann X-ray scattering factors</li>
          <li>Runs 100% offline locally; update checks only run when manually requested</li>
        </ul>
      </div>
    </ModalShell>
  );
};
