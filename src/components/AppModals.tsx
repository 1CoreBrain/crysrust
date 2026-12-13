import { useLanguage } from "../i18n";
import { localizeError } from "../i18n/data";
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
  const { t } = useLanguage();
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
            aria-label={t.closeModal}
            title={t.close}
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
  const { t } = useLanguage();
  return (
    <ModalShell
      title={t.help}
      subtitle={t.helpIntro}
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          {t.gotIt}
        </button>
      }
    >
      <div className="help-section">
        <h3>{t.viewer}</h3>
        <div className="help-grid">
          <span className="kbd">{t.leftDrag}</span>
          <span>{t.rotateHelp}</span>
          <span className="kbd">{t.scroll}</span>
          <span>{t.zoomHelp}</span>
          <span className="kbd">{t.rightDrag}</span>
          <span>{t.panHelp}</span>
          <span className="kbd">{t.hover}</span>
          <span>{t.hoverHelp}</span>
          <span className="kbd">{t.side}</span>
          <span>{t.sideHelp}</span>
        </div>
      </div>

      <div className="help-section">
        <h3>{t.powderHelp}</h3>
        <div className="help-grid">
          <span className="kbd">{t.axis}</span>
          <span>{t.axisHelp}</span>
          <span className="kbd">{t.xray}</span>
          <span>{t.sourceHelp}</span>
          <span className="kbd">{t.texture}</span>
          <span>{t.textureHelp}</span>
          <span className="kbd">{t.peakTable}</span>
          <span>{t.peakHelp}</span>
        </div>
      </div>

      <div className="help-section">
        <h3>{t.laueHelp}</h3>
        <div className="help-grid">
          <span className="kbd">{t.leftDrag}</span>
          <span>{t.dragHelp}</span>
          <span className="kbd">{t.scroll}</span>
          <span>{t.lengthHelp}</span>
          <span className="kbd">{t.shift}</span>
          <span>{t.spinHelp}</span>
          <span className="kbd">{t.modes}</span>
          <span>{t.modesHelp}</span>
        </div>
      </div>

      <div className="help-section">
        <h3>{t.filesHelp}</h3>
        <div className="help-grid">
          <span className="kbd">.CIF / .MCIF / .CMTX</span>
          <span>{t.importHelp}</span>
          <span className="kbd">{t.logoLeft}</span>
          <span>{t.logoHelp}</span>
          <span className="kbd">{t.logoRight}</span>
          <span>{t.logoRightHelp}</span>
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
  const { language, t } = useLanguage();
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
      title={t.updates}
      subtitle={`${t.installed}${currentVersion.replace(/^v/i, "")}`}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <button type="button" className="btn" onClick={runCheck} disabled={busy}>
            <RefreshCw size={13} /> {t.checkAgain}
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
                <Download size={13} /> {t.install}
              </button>
            </>
          ) : status === "update-available" && release?.html_url ? (
            <button
              type="button"
              className="btn primary"
              onClick={() => onOpenUrl(release.html_url)}
            >
              <Download size={13} /> {t.download}
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={onClose} disabled={busy}>
              {t.close}
            </button>
          )}
        </>
      }
    >
      {status === "checking" && (
        <div className="status-card">
          <RefreshCw size={18} className="spin" />
          <div>
            <div className="status-title">{t.checking}</div>
            <div className="status-sub">{t.connecting}</div>
          </div>
        </div>
      )}

      {status === "up-to-date" && (
        <div className="status-card success">
          <CheckCircle2 size={18} />
          <div>
            <div className="status-title">
              {t.current}{currentVersion.replace(/^v/i, "")})
            </div>
            <div className="status-sub">
              {release?.tag_name
                ? t.latestRelease(release.tag_name)
                : t.latest}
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
                {t.available}{(nativeUpdate?.version ?? release?.tag_name ?? "").replace(/^v/i, "")}
              </div>
              <div className="status-sub">
                {nativeUpdate
                  ? t.ready
                  : `${release?.name || `${t.release} ${release?.tag_name}`} · ${t.published} ${
                      release?.published_at ? new Date(release.published_at).toLocaleDateString(language) : ""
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
                  ? t.installing
                  : `${t.downloading}${nativeUpdate?.version ?? ""}...`}
              </div>
              <div className="status-sub">
                {status === "installing"
                  ? t.reopen
                  : t.verify}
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
              <div className="status-title">{t.updateFailed}</div>
              <div className="status-sub">{errorMsg ? localizeError(language, errorMsg) : t.networkError}</div>
            </div>
          </div>
          <button
            type="button"
            className="btn"
            style={{ alignSelf: "flex-start" }}
            onClick={() => onOpenUrl(RELEASES_URL)}
          >
            <ExternalLink size={13} /> {t.releases}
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
  const { t } = useLanguage();
  return (
    <ModalShell
      title={t.restore}
      subtitle={t.chooseRestore}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t.cancel}
          </button>
          <button type="button" className="btn" onClick={onRestoreCurrent}>
            <RotateCcw size={13} /> {t.currentSection}
          </button>
          <button type="button" className="btn primary" onClick={onRestoreAll}>
            <RotateCcw size={13} /> {t.allSections}
          </button>
        </>
      }
    >
      <div className="status-card">
        <RotateCcw size={18} />
        <div>
          <div className="status-title">{t.restoreQuestion}</div>
          <div className="status-sub">
            {t.restoreScope(sectionLabel)}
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
  const { t } = useLanguage();
  return (
    <ModalShell
      title={title}
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          {t.ok}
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
  const { t } = useLanguage();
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
      title={t.about}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={handleCopyVersion}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? t.copied : t.copyVersion}
          </button>
          <button type="button" className="btn primary" onClick={() => onOpenUrl(REPO_URL)}>
            <ExternalLink size={13} /> {t.repo}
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
            v{cleanVersion} · {t.studio}
          </div>
          <div className="about-badge">{t.license}</div>
        </div>
      </div>

      <div className="help-section">
        <h3>{t.science}</h3>
        <ul className="about-list">
          <li>{t.engine}</li>
          <li>{t.groups}</li>
          <li>{t.factors}</li>
          <li>{t.offline}</li>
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
  const { t } = useLanguage();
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
      title={t.support}
      subtitle={t.free}
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={onClose}>
          {t.close}
        </button>
      }
    >
      <p className="support-intro">
        {t.donations}
      </p>

      <div className="help-section">
        <h3>{t.international}</h3>
        <div className="support-links">
          <div className="support-link-group">
            <button
              type="button"
              className="btn primary"
              onClick={() => onOpenUrl(KOFI_URL)}
            >
              <Coffee size={14} /> {t.kofi}
            </button>
            <button
              type="button"
              className="btn support-copy-btn"
              onClick={() => handleCopy("kofi", KOFI_URL)}
              title={copiedKey === "kofi" ? t.copied : t.copyKofi}
              aria-label={t.copyKofi}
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
              title={copiedKey === "github" ? t.copied : t.copySponsors}
              aria-label={t.copySponsors}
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
          <span>{t.mainland}</span>
        </button>
        {chinaExpanded && (
          <div className="support-qr-grid" style={{ marginTop: 10 }}>
            <div className="support-qr-card">
              <img
                src="/donate/wechat.png"
                alt={t.wechatCode}
                className="support-qr-img"
                draggable={false}
              />
              <div className="support-qr-label">{t.wechat}</div>
            </div>
            <div className="support-qr-card">
              <img
                src="/donate/alipay.png"
                alt={t.alipayCode}
                className="support-qr-img"
                draggable={false}
              />
              <div className="support-qr-label">{t.alipay}</div>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
