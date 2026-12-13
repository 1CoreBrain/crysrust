import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Heart,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { isTauriRuntime } from "../api/client";
import type { ThemeId } from "../types/theme";

const REPO_URL = "https://github.com/1CoreBrain/crysrust";
const RELEASES_URL = "https://github.com/1CoreBrain/crysrust/releases";
const LATEST_RELEASE_API = "https://api.github.com/repos/1CoreBrain/crysrust/releases/latest";
const KOFI_URL = "https://ko-fi.com/onecorebrain";
const GITHUB_SPONSORS_URL = "https://github.com/sponsors/1CoreBrain";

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
          <span>
            Import from the sidebar or drag &amp; drop a structure file directly onto the window;
            export CIF or CMTX from the sidebar
          </span>
          <span className="kbd">Logo Left-Click</span>
          <span>Open Always on Top, resets, Help, Updates, and About (or drag to move window)</span>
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
  const [status, setStatus] = useState<
    "checking" | "up-to-date" | "update-available" | "downloading" | "installing" | "error"
  >("checking");
  const [nativeUpdate, setNativeUpdate] = useState<Update | null>(null);
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [checkNonce, setCheckNonce] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState<number | null>(null);

  const runCheck = useCallback(() => {
    setCheckNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setStatus("checking");
    setErrorMsg("");
    setNativeUpdate(null);
    setRelease(null);
    setDownloadedBytes(0);
    setTotalBytes(null);

    if (isTauriRuntime()) {
      check()
        .then((update) => {
          if (cancelled) return;
          if (update) {
            setNativeUpdate(update);
            setStatus("update-available");
          } else {
            setStatus("up-to-date");
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setErrorMsg(err instanceof Error ? err.message : String(err));
          setStatus("error");
        });
    } else {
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
    }

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [currentVersion, checkNonce]);

  const handleInstallUpdate = async () => {
    if (!nativeUpdate) return;
    setStatus("downloading");
    setErrorMsg("");
    setDownloadedBytes(0);
    setTotalBytes(null);
    try {
      let downloaded = 0;
      await nativeUpdate.downloadAndInstall((event) => {
        if (event.event === "Started") {
          setTotalBytes(event.data.contentLength ?? null);
        } else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setDownloadedBytes(downloaded);
        } else if (event.event === "Finished") {
          setStatus("installing");
        }
      });
      setStatus("installing");
      await relaunch();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setStatus("error");
    }
  };

  const bodyText = nativeUpdate?.body ?? release?.body ?? "";
  const releaseSummaryLines = bodyText
    ? bodyText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith("|") && !line.startsWith("---"))
        .slice(0, 6)
    : [];

  const pct =
    totalBytes && totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : null;
  const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  const busy = status === "checking" || status === "downloading" || status === "installing";

  return (
    <ModalShell
      title="Check for Updates"
      subtitle={`Installed version: v${currentVersion.replace(/^v/i, "")}`}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <button type="button" className="btn" onClick={runCheck} disabled={busy}>
            <RefreshCw size={13} /> Check Again
          </button>
          {status === "update-available" && nativeUpdate ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => onOpenUrl(RELEASES_URL)}
              >
                <ExternalLink size={13} /> GitHub
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={handleInstallUpdate}
              >
                <Download size={13} /> Download &amp; Install
              </button>
            </>
          ) : status === "update-available" && release?.html_url ? (
            <button
              type="button"
              className="btn primary"
              onClick={() => onOpenUrl(release.html_url)}
            >
              <Download size={13} /> Download Release
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={onClose} disabled={busy}>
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
            <div className="status-title">Checking for updates...</div>
            <div className="status-sub">Connecting to update server</div>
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
                ? `Latest published release is ${release.tag_name}.`
                : "You are running the latest version of CrysRust."}
            </div>
          </div>
        </div>
      )}

      {status === "update-available" && (nativeUpdate || release) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="status-card accent">
            <Sparkles size={18} />
            <div>
              <div className="status-title">
                Update available: v{(nativeUpdate?.version ?? release?.tag_name ?? "").replace(/^v/i, "")}
              </div>
              <div className="status-sub">
                {nativeUpdate
                  ? "Ready to download, verify, and install inside CrysRust."
                  : `${release?.name || `Release ${release?.tag_name}`} · Published ${
                      release?.published_at ? new Date(release.published_at).toLocaleDateString() : ""
                    }`}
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

      {(status === "downloading" || status === "installing") && (
        <div className="update-progress-wrap">
          <div className="status-card accent">
            <RefreshCw size={18} className="spin" />
            <div>
              <div className="status-title">
                {status === "installing"
                  ? "Installing update & restarting..."
                  : `Downloading CrysRust v${nativeUpdate?.version ?? ""}...`}
              </div>
              <div className="status-sub">
                {status === "installing"
                  ? "CrysRust will reopen automatically once installation completes."
                  : "Signature will be verified automatically before installing."}
              </div>
            </div>
          </div>
          <div className="update-progress-track">
            <div
              className="update-progress-fill"
              style={{ width: `${status === "installing" ? 100 : (pct ?? 15)}%` }}
            />
          </div>
          <div className="update-progress-meta">
            <span>
              {totalBytes
                ? `${formatMb(downloadedBytes)} / ${formatMb(totalBytes)}`
                : formatMb(downloadedBytes)}
            </span>
            <span>{status === "installing" ? "100%" : pct !== null ? `${pct}%` : "..."}</span>
          </div>
        </div>
      )}

      {status === "error" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="status-card danger">
            <AlertCircle size={18} />
            <div>
              <div className="status-title">Unable to check or install update</div>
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
 * Factory Defaults Choice Modal
 * ========================================================================= */

export const FactoryDefaultsModal: React.FC<{
  sectionLabel: string;
  onRestoreCurrent: () => void;
  onRestoreAll: () => void;
  onClose: () => void;
}> = ({ sectionLabel, onRestoreCurrent, onRestoreAll, onClose }) => {
  return (
    <ModalShell
      title="Restore Factory Defaults"
      subtitle="Choose which section defaults and current settings to restore"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" onClick={onRestoreCurrent}>
            <RotateCcw size={13} /> Current Section
          </button>
          <button type="button" className="btn primary" onClick={onRestoreAll}>
            <RotateCcw size={13} /> All Sections
          </button>
        </>
      }
    >
      <div className="status-card">
        <RotateCcw size={18} />
        <div>
          <div className="status-title">Restore factory default values?</div>
          <div className="status-sub">
            Restore factory defaults for <strong>{sectionLabel}</strong> only, or for{" "}
            <strong>all sections</strong> (3D Structure, Powder XRD, and Single-Crystal Laue).
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* =========================================================================
 * Confirmation Notice Modal
 * ========================================================================= */

export const NoticeModal: React.FC<{
  title: string;
  message: string;
  onClose: () => void;
}> = ({ title, message, onClose }) => {
  return (
    <ModalShell
      title={title}
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          OK
        </button>
      }
    >
      <div className="status-card success">
        <CheckCircle2 size={18} />
        <div>
          <div className="status-title">{message}</div>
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

/* =========================================================================
 * Support / Donate Modal
 * ========================================================================= */

export const SupportModal: React.FC<{
  onClose: () => void;
  onOpenUrl: (url: string) => void;
}> = ({ onClose, onOpenUrl }) => {
  const [copiedKey, setCopiedKey] = useState<"kofi" | "github" | null>(null);
  const [chinaExpanded, setChinaExpanded] = useState(false);

  const handleCopy = async (key: "kofi" | "github", url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <ModalShell
      title="Support CrysRust"
      subtitle="CrysRust is free, open-source, and runs 100% offline"
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          Close
        </button>
      }
    >
      <p className="support-intro">
        Donations are completely optional and help support ongoing crystallography features and
        release mirror hosting. Thank you for using CrysRust!
      </p>

      <div className="help-section">
        <h3>International</h3>
        <div className="support-links">
          <div className="support-link-group">
            <button
              type="button"
              className="btn primary"
              onClick={() => onOpenUrl(KOFI_URL)}
            >
              <Coffee size={14} /> Support on Ko-fi
            </button>
            <button
              type="button"
              className="btn support-copy-btn"
              onClick={() => handleCopy("kofi", KOFI_URL)}
              title={copiedKey === "kofi" ? "Copied!" : "Copy Ko-fi link"}
              aria-label="Copy Ko-fi link"
            >
              {copiedKey === "kofi" ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          <div className="support-link-group">
            <button
              type="button"
              className="btn"
              onClick={() => onOpenUrl(GITHUB_SPONSORS_URL)}
            >
              <Heart size={14} /> GitHub Sponsors
            </button>
            <button
              type="button"
              className="btn support-copy-btn"
              onClick={() => handleCopy("github", GITHUB_SPONSORS_URL)}
              title={copiedKey === "github" ? "Copied!" : "Copy GitHub Sponsors link"}
              aria-label="Copy GitHub Sponsors link"
            >
              {copiedKey === "github" ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
        </div>
      </div>

      <div className="help-section">
        <button
          type="button"
          className="support-collapse-toggle"
          onClick={() => setChinaExpanded((prev) => !prev)}
          aria-expanded={chinaExpanded}
        >
          <span
            className={`support-triangle${chinaExpanded ? " expanded" : ""}`}
            aria-hidden="true"
          >
            ▸
          </span>
          <span>China Mainland (WeChat Pay / Alipay)</span>
        </button>
        {chinaExpanded && (
          <div className="support-qr-grid" style={{ marginTop: 10 }}>
            <div className="support-qr-card">
              <img
                src="/donate/wechat.png"
                alt="WeChat Pay QR Code"
                className="support-qr-img"
                draggable={false}
              />
              <div className="support-qr-label">WeChat Pay · 微信支付</div>
            </div>
            <div className="support-qr-card">
              <img
                src="/donate/alipay.png"
                alt="Alipay QR Code"
                className="support-qr-img"
                draggable={false}
              />
              <div className="support-qr-label">Alipay · 支付宝</div>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
