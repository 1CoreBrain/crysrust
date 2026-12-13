import React, { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { PowderPeak, PowderXRDParams, PowderXRDResult, ProfileType } from "../types/crystal";
import { detectXrdTargetId, XRD_TARGET_PRESETS, type AxisMode } from "../types/preferences";
import type { AppTheme } from "../types/theme";
import { SliderInput } from "./SliderInput";
import { WheelNumberInput } from "./WheelNumberInput";

interface Props {
  result: PowderXRDResult | null;
  params: PowderXRDParams;
  onChangeParams: (next: PowderXRDParams) => void;
  axis: AxisMode;
  onChangeAxis: (next: AxisMode) => void;
  onReset: () => void;
  onSetDefault: () => void;
  onOpenFactoryDefaults: () => void;
  theme: AppTheme;
  resetNonce?: number;
}

type SortKey = "hkl" | "two_theta" | "d_spacing" | "q" | "intensity" | "multiplicity";
type SortDir = "asc" | "desc";

export const PowderXRDView: React.FC<Props> = ({
  result,
  params,
  onChangeParams,
  axis,
  onChangeAxis,
  onReset,
  onSetDefault,
  onOpenFactoryDefaults,
  theme,
  resetNonce,
}) => {
  const [hoveredPeak, setHoveredPeak] = useState<PowderPeak | null>(null);
  const [sourceMode, setSourceMode] = useState<string>(() =>
    detectXrdTargetId(params.wavelength)
  );
  const [customLambdaText, setCustomLambdaText] = useState<string>(
    params.wavelength.toString()
  );

  // Peak table sorting state
  const [sortKey, setSortKey] = useState<SortKey>("two_theta");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // Draggable split ratio (% of viewport height occupied by the XRD plot)
  const [plotPercent, setPlotPercent] = useState<number>(64);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const plotBoxRef = useRef<HTMLDivElement | null>(null);
  const [plotSize, setPlotSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 380,
  });

  useEffect(() => {
    const el = plotBoxRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width));
      const h = Math.max(120, Math.round(rect.height));
      setPlotSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };
    updateSize();
    const obs = new ResizeObserver(updateSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [result !== null]);

  useEffect(() => {
    setSourceMode((prev) => {
      const parsedCustom = parseFloat(customLambdaText);
      if (
        prev === "custom" &&
        Number.isFinite(parsedCustom) &&
        Math.abs(parsedCustom - params.wavelength) < 1e-6
      ) {
        return "custom";
      }
      return detectXrdTargetId(params.wavelength);
    });
    setCustomLambdaText((prevText) => {
      const parsed = parseFloat(prevText);
      if (Number.isFinite(parsed) && Math.abs(parsed - params.wavelength) < 1e-6) {
        return prevText;
      }
      return params.wavelength.toString();
    });
  }, [params.wavelength]);

  useEffect(() => {
    if (!resetNonce || resetNonce <= 0) return;
    setSortKey("two_theta");
    setSortDir("asc");
    setPlotPercent(64);
  }, [resetNonce]);

  const handleResetAll = () => {
    setSortKey("two_theta");
    setSortDir("asc");
    setPlotPercent(64);
    onReset();
  };

  const handleHeaderSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "intensity" ? "desc" : "asc");
    }
  };

  const handleSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = viewportRef.current;
    if (!container) return;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;
      const pct = ((moveEvent.clientY - rect.top) / rect.height) * 100;
      setPlotPercent(Math.max(20, Math.min(85, pct)));
    };

    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      document.body.style.cursor = "";
    };

    document.body.style.cursor = "row-resize";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const chart = useMemo(() => {
    if (!result || result.two_theta.length === 0) return null;
    const xs =
      axis === "two_theta"
        ? result.two_theta
        : axis === "d_spacing"
          ? result.d_spacing
          : result.q;
    const ys = result.intensity;

    let xMin = Infinity;
    let xMax = -Infinity;
    for (const x of xs) {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
    }
    if (axis === "d_spacing") {
      xMax = Math.min(xMax, 12.0);
    }

    const W = Math.max(240, plotSize.width);
    const H = Math.max(120, plotSize.height);
    const padL = 56;
    const padR = 20;
    const padT = 26;
    const padB = 42;
    const plotW = Math.max(40, W - padL - padR);
    const plotH = Math.max(40, H - padT - padB);

    const toX = (x: number) => padL + ((x - xMin) / Math.max(xMax - xMin, 1e-6)) * plotW;
    const toY = (y: number) => padT + (1 - y / 105) * plotH;

    const pts: string[] = [];
    for (let i = 0; i < xs.length; i++) {
      if (xs[i] < xMin || xs[i] > xMax) continue;
      pts.push(`${toX(xs[i]).toFixed(1)},${toY(ys[i]).toFixed(1)}`);
    }

    const ticks: number[] = [];
    const nTicks = Math.max(4, Math.min(8, Math.floor(plotW / 85)));
    for (let i = 0; i <= nTicks; i++) {
      ticks.push(xMin + ((xMax - xMin) * i) / nTicks);
    }

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      xMin,
      xMax,
      toX,
      toY,
      path: pts.join(" "),
      ticks,
    };
  }, [result, axis, plotSize]);

  const ka1Peaks = useMemo(
    () => (result ? result.peaks.filter((p) => !p.is_ka2) : []),
    [result]
  );

  const sortedPeaks = useMemo(() => {
    const copy = [...ka1Peaks];
    const mult = sortDir === "asc" ? 1 : -1;
    copy.sort((a, b) => {
      let va = 0;
      let vb = 0;
      switch (sortKey) {
        case "hkl":
        case "q":
          // Clicking (h,k,l) or Q sorts by |Q|
          va = Math.abs(a.q);
          vb = Math.abs(b.q);
          break;
        case "two_theta":
          va = a.two_theta;
          vb = b.two_theta;
          break;
        case "d_spacing":
          va = a.d_spacing;
          vb = b.d_spacing;
          break;
        case "intensity":
          va = a.intensity;
          vb = b.intensity;
          break;
        case "multiplicity":
          va = a.multiplicity;
          vb = b.multiplicity;
          break;
      }
      return (va - vb) * mult;
    });
    return copy;
  }, [ka1Peaks, sortKey, sortDir]);

  const sortIndicator = (key: SortKey) => {
    if (sortKey !== key) return " ↕";
    return sortDir === "asc" ? " ▲" : " ▼";
  };

  const axisLabel =
    axis === "two_theta"
      ? "2θ (degrees)"
      : axis === "d_spacing"
        ? "d-spacing (Å)"
        : "Q (Å⁻¹)";

  const handleSourceChange = (id: string) => {
    setSourceMode(id);
    if (id === "custom") {
      setCustomLambdaText(params.wavelength.toString());
      return;
    }
    const found = XRD_TARGET_PRESETS.find((r) => r.id === id);
    if (found) {
      setCustomLambdaText(found.ka1.toString());
      onChangeParams({
        ...params,
        wavelength: found.ka1,
        wavelength_ka2: params.wavelength_ka2 !== null ? found.ka2 : null,
      });
    }
  };

  const handleCustomLambdaChange = (raw: string) => {
    setCustomLambdaText(raw);
    const val = parseFloat(raw);
    if (Number.isFinite(val) && val > 0.01 && val <= 20.0) {
      onChangeParams({
        ...params,
        wavelength: val,
        wavelength_ka2: params.wavelength_ka2 !== null ? val * 1.0025 : null,
      });
    }
  };

  return (
    <div className="workspace">
      <div className="viewport" ref={viewportRef}>
        {/* Top Resizable Plot Pane */}
        <div
          style={{
            height: `${plotPercent}%`,
            padding: "14px 14px 8px 14px",
            display: "flex",
            flexDirection: "column",
            minHeight: 120,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 8,
            }}
          >
            <div style={{ fontWeight: 600 }}>
              Simulated Powder XRD Pattern &nbsp;
              <span style={{ color: "var(--muted)", fontWeight: 400 }}>
                (λ = {params.wavelength.toFixed(4)} Å • {ka1Peaks.length} reflections)
              </span>
            </div>
            <div className="btn-row" style={{ flex: "0 0 auto" }}>
              {(
                [
                  ["two_theta", "2θ"],
                  ["d_spacing", "d (Å)"],
                  ["q", "Q (Å⁻¹)"],
                ] as [AxisMode, string][]
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  className={`btn ${axis === m ? "primary" : ""}`}
                  style={{ flex: "0 0 auto", padding: "4px 10px" }}
                  onClick={() => onChangeAxis(m)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {chart ? (
            <div
              ref={plotBoxRef}
              style={{
                flex: 1,
                minHeight: 0,
                position: "relative",
                background: theme.plotBg,
                border: "1px solid var(--border)",
                borderRadius: 8,
                overflow: "hidden",
              }}
            >
              <svg
                width={chart.W}
                height={chart.H}
                viewBox={`0 0 ${chart.W} ${chart.H}`}
                style={{ width: "100%", height: "100%", display: "block" }}
              >
                {[0, 25, 50, 75, 100].map((yVal) => (
                  <g key={yVal}>
                    <line
                      x1={chart.padL}
                      y1={chart.toY(yVal)}
                      x2={chart.W - chart.padR}
                      y2={chart.toY(yVal)}
                      stroke={theme.gridLine}
                      strokeDasharray="3 3"
                    />
                    <text
                      x={chart.padL - 8}
                      y={chart.toY(yVal) + 4}
                      fill={theme.axisText}
                      fontSize="11"
                      textAnchor="end"
                      fontFamily="monospace"
                    >
                      {yVal}
                    </text>
                  </g>
                ))}

                {chart.ticks.map((t, idx) => (
                  <g key={idx}>
                    <line
                      x1={chart.toX(t)}
                      y1={chart.padT}
                      x2={chart.toX(t)}
                      y2={chart.H - chart.padB}
                      stroke={theme.gridLine}
                      strokeDasharray="3 3"
                    />
                    <text
                      x={chart.toX(t)}
                      y={chart.H - chart.padB + 16}
                      fill={theme.axisText}
                      fontSize="11"
                      textAnchor="middle"
                      fontFamily="monospace"
                    >
                      {t.toFixed(1)}
                    </text>
                  </g>
                ))}

                <line
                  x1={chart.padL}
                  y1={chart.H - chart.padB}
                  x2={chart.W - chart.padR}
                  y2={chart.H - chart.padB}
                  stroke={theme.axisLine}
                />
                <line
                  x1={chart.padL}
                  y1={chart.padT}
                  x2={chart.padL}
                  y2={chart.H - chart.padB}
                  stroke={theme.axisLine}
                />

                <polyline
                  fill="none"
                  stroke={theme.curveColor}
                  strokeWidth="1.9"
                  points={chart.path}
                />

                {ka1Peaks
                  .filter((p) => p.intensity >= 4.0)
                  .slice(0, 24)
                  .map((p, idx) => {
                    const px =
                      axis === "two_theta"
                        ? p.two_theta
                        : axis === "d_spacing"
                          ? p.d_spacing
                          : p.q;
                    if (px < chart.xMin || px > chart.xMax) return null;
                    const sx = chart.toX(px);
                    const sy = chart.toY(p.intensity);
                    const isHovered = hoveredPeak === p;
                    return (
                      <g
                        key={idx}
                        style={{ cursor: "pointer" }}
                        onMouseEnter={() => setHoveredPeak(p)}
                        onMouseLeave={() => setHoveredPeak(null)}
                      >
                        <circle
                          cx={sx}
                          cy={sy}
                          r={isHovered ? 5 : 3}
                          fill={isHovered ? theme.peakHighlight : theme.curveColor}
                        />
                        {p.intensity >= 14.0 && (
                          <text
                            x={sx}
                            y={sy - 8}
                            fill={isHovered ? theme.peakHighlight : theme.peakLabel}
                            fontSize="10"
                            textAnchor="middle"
                            fontFamily="monospace"
                          >
                            ({p.hkl.join("")})
                          </text>
                        )}
                      </g>
                    );
                  })}

                <text
                  x={chart.padL + chart.plotW / 2}
                  y={chart.H - 6}
                  fill={theme.axisText}
                  fontSize="12"
                  textAnchor="middle"
                >
                  {axisLabel}
                </text>
                <text
                  x={14}
                  y={chart.padT + chart.plotH / 2}
                  fill={theme.axisText}
                  fontSize="12"
                  textAnchor="middle"
                  transform={`rotate(-90 14 ${chart.padT + chart.plotH / 2})`}
                >
                  Relative Intensity (%)
                </text>
              </svg>

              {hoveredPeak && (
                <div className="hud-overlay">
                  ({hoveredPeak.hkl.join(" ")}) &nbsp;|&nbsp; 2θ ={" "}
                  {hoveredPeak.two_theta.toFixed(3)}° &nbsp;|&nbsp; d ={" "}
                  {hoveredPeak.d_spacing.toFixed(4)} Å &nbsp;|&nbsp; I ={" "}
                  {hoveredPeak.intensity.toFixed(1)}% &nbsp;|&nbsp; m ={" "}
                  {hoveredPeak.multiplicity}
                </div>
              )}
            </div>
          ) : (
            <div style={{ padding: 24, color: "var(--muted)" }}>
              Simulating Powder XRD...
            </div>
          )}
        </div>

        {/* Draggable Horizontal Splitter */}
        <div
          className="split-handle"
          onMouseDown={handleSplitterMouseDown}
          title="Drag to resize XRD plot and peak table"
        >
          <div className="split-grip" />
        </div>

        {/* Bottom Resizable & Sortable Peak Table */}
        <div className="peak-table-wrap" style={{ flex: 1, height: "auto", minHeight: 80 }}>
          <table className="peak-table">
            <thead>
              <tr>
                {(
                  [
                    ["hkl", "(h k l)"],
                    ["two_theta", "2θ (°)"],
                    ["d_spacing", "d (Å)"],
                    ["q", "Q (Å⁻¹)"],
                    ["intensity", "I / I₀ (%)"],
                    ["multiplicity", "Mult"],
                  ] as [SortKey, string][]
                ).map(([key, label]) => (
                  <th
                    key={key}
                    className="sortable-th"
                    onClick={() => handleHeaderSort(key)}
                    title={
                      key === "hkl"
                        ? "Sort by |Q| magnitude"
                        : `Sort by ${label}`
                    }
                  >
                    {label}
                    <span className="sort-arrow">{sortIndicator(key)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedPeaks.slice(0, 120).map((p, idx) => (
                <tr
                  key={idx}
                  onMouseEnter={() => setHoveredPeak(p)}
                  onMouseLeave={() => setHoveredPeak(null)}
                >
                  <td>({p.hkl.join(" ")})</td>
                  <td>{p.two_theta.toFixed(3)}</td>
                  <td>{p.d_spacing.toFixed(4)}</td>
                  <td>{p.q.toFixed(4)}</td>
                  <td>{p.intensity.toFixed(2)}</td>
                  <td>{p.multiplicity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Powder XRD Controls */}
      <div className="control-drawer">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="section-title" style={{ margin: 0 }}>
            XRD Controls
          </div>
          <button
            className="btn"
            style={{ flex: "0 0 auto", padding: "4px 9px", fontSize: 11.5 }}
            onClick={handleResetAll}
            title="Reset Powder XRD parameters"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        <div className="field">
          <label>Radiation Source</label>
          <select value={sourceMode} onChange={(e) => handleSourceChange(e.target.value)}>
            {XRD_TARGET_PRESETS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
            <option value="custom">Custom Wavelength (Å)</option>
          </select>
        </div>

        {sourceMode === "custom" && (
          <div className="field">
            <label>
              Custom Wavelength λ (Å)
              <span className="val">{params.wavelength.toFixed(4)} Å</span>
            </label>
            <WheelNumberInput
              step={0.0001}
              wheelStep={0.01}
              min={0.05}
              max={20}
              value={customLambdaText}
              onWheelValue={(v) => handleCustomLambdaChange(v.toFixed(4))}
              onChange={(e) => handleCustomLambdaChange(e.target.value)}
            />
          </div>
        )}

        <div className="field">
          <label>
            <span>Include Kα₂ Doublet (0.5×)</span>
            <input
              type="checkbox"
              checked={params.wavelength_ka2 !== null}
              onChange={(e) => {
                const found = XRD_TARGET_PRESETS.find((r) => r.id === sourceMode);
                onChangeParams({
                  ...params,
                  wavelength_ka2: e.target.checked
                    ? (found?.ka2 ?? params.wavelength * 1.0025)
                    : null,
                });
              }}
            />
          </label>
        </div>

        <div className="grid-2">
          <div className="field">
            <label>2θ Min (°)</label>
            <WheelNumberInput
              value={params.two_theta_min}
              min={2}
              max={150}
              step={1}
              onWheelValue={(v) => onChangeParams({ ...params, two_theta_min: v })}
              onChange={(e) =>
                onChangeParams({ ...params, two_theta_min: parseFloat(e.target.value) || 5 })
              }
            />
          </div>
          <div className="field">
            <label>2θ Max (°)</label>
            <WheelNumberInput
              value={params.two_theta_max}
              min={15}
              max={170}
              step={1}
              onWheelValue={(v) => onChangeParams({ ...params, two_theta_max: v })}
              onChange={(e) =>
                onChangeParams({ ...params, two_theta_max: parseFloat(e.target.value) || 90 })
              }
            />
          </div>
        </div>

        <div className="field">
          <label>Peak Profile</label>
          <select
            value={params.profile}
            onChange={(e) =>
              onChangeParams({ ...params, profile: e.target.value as ProfileType })
            }
          >
            <option value="pseudo_voigt">Pseudo-Voigt</option>
            <option value="gaussian">Gaussian</option>
            <option value="lorentzian">Lorentzian</option>
          </select>
        </div>

        {params.profile === "pseudo_voigt" && (
          <SliderInput
            label="Mixing η (Lorentzian)"
            value={params.eta}
            min={0}
            max={1}
            step={0.05}
            decimals={2}
            onChange={(v) => onChangeParams({ ...params, eta: v })}
          />
        )}

        <SliderInput
          label="Caglioti W (Broadening)"
          value={params.caglioti_w}
          min={0.002}
          max={0.25}
          step={0.005}
          decimals={3}
          onChange={(v) => onChangeParams({ ...params, caglioti_w: v })}
        />

        <SliderInput
          label="March–Dollase Pref. Orient. r"
          value={params.march_dollase_r}
          min={0.3}
          max={2.0}
          step={0.05}
          decimals={2}
          onChange={(v) => onChangeParams({ ...params, march_dollase_r: v })}
        />

        <div className="drawer-footer">
          <button type="button" className="btn" onClick={onSetDefault}>
            Set Default
          </button>
          <button type="button" className="btn" onClick={onOpenFactoryDefaults}>
            Factory Defaults
          </button>
        </div>
      </div>
    </div>
  );
};
