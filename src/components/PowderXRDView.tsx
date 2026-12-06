import React, { useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { PowderPeak, PowderXRDParams, PowderXRDResult, ProfileType } from "../types/crystal";

interface Props {
  result: PowderXRDResult | null;
  params: PowderXRDParams;
  onChangeParams: (next: PowderXRDParams) => void;
  onReset: () => void;
}

type AxisMode = "two_theta" | "d_spacing" | "q";

const RADIATIONS: { id: string; label: string; ka1: number; ka2: number }[] = [
  { id: "cu", label: "Cu Kα (1.5406 Å)", ka1: 1.540598, ka2: 1.544426 },
  { id: "mo", label: "Mo Kα (0.7093 Å)", ka1: 0.7093, ka2: 0.71359 },
  { id: "co", label: "Co Kα (1.7890 Å)", ka1: 1.78897, ka2: 1.79285 },
  { id: "cr", label: "Cr Kα (2.2897 Å)", ka1: 2.2897, ka2: 2.29361 },
];

export const PowderXRDView: React.FC<Props> = ({
  result,
  params,
  onChangeParams,
  onReset,
}) => {
  const [axis, setAxis] = useState<AxisMode>("two_theta");
  const [hoveredPeak, setHoveredPeak] = useState<PowderPeak | null>(null);
  const [sourceMode, setSourceMode] = useState<string>("cu");
  const [customLambdaText, setCustomLambdaText] = useState<string>(
    params.wavelength.toString()
  );

  const handleResetAll = () => {
    setAxis("two_theta");
    setSourceMode("cu");
    setCustomLambdaText("1.540598");
    onReset();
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

    const W = 900;
    const H = 380;
    const padL = 56;
    const padR = 20;
    const padT = 26;
    const padB = 42;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const toX = (x: number) => padL + ((x - xMin) / Math.max(xMax - xMin, 1e-6)) * plotW;
    const toY = (y: number) => padT + (1 - y / 105) * plotH;

    const pts: string[] = [];
    for (let i = 0; i < xs.length; i++) {
      if (xs[i] < xMin || xs[i] > xMax) continue;
      pts.push(`${toX(xs[i]).toFixed(1)},${toY(ys[i]).toFixed(1)}`);
    }

    const ticks: number[] = [];
    const nTicks = 8;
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
  }, [result, axis]);

  const ka1Peaks = useMemo(
    () => (result ? result.peaks.filter((p) => !p.is_ka2) : []),
    [result]
  );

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
    const found = RADIATIONS.find((r) => r.id === id);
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
      <div className="viewport">
        <div
          style={{
            flex: 1,
            padding: 14,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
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
                  onClick={() => setAxis(m)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {chart ? (
            <div
              style={{
                flex: 1,
                position: "relative",
                background: "#090d14",
                border: "1px solid var(--border)",
                borderRadius: 8,
              }}
            >
              <svg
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
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={chart.padL - 8}
                      y={chart.toY(yVal) + 4}
                      fill="#8ea0b8"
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
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={chart.toX(t)}
                      y={chart.H - chart.padB + 16}
                      fill="#8ea0b8"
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
                  stroke="#475569"
                />
                <line
                  x1={chart.padL}
                  y1={chart.padT}
                  x2={chart.padL}
                  y2={chart.H - chart.padB}
                  stroke="#475569"
                />

                <polyline
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.8"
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
                          fill={isHovered ? "#facc15" : "#38bdf8"}
                        />
                        {p.intensity >= 14.0 && (
                          <text
                            x={sx}
                            y={sy - 8}
                            fill={isHovered ? "#facc15" : "#cbd5e1"}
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
                  fill="#94a3b8"
                  fontSize="12"
                  textAnchor="middle"
                >
                  {axisLabel}
                </text>
                <text
                  x={14}
                  y={chart.padT + chart.plotH / 2}
                  fill="#94a3b8"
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

        {/* Peak Table */}
        <div className="peak-table-wrap">
          <table className="peak-table">
            <thead>
              <tr>
                <th>(h k l)</th>
                <th>2θ (°)</th>
                <th>d (Å)</th>
                <th>Q (Å⁻¹)</th>
                <th>I / I₀ (%)</th>
                <th>Mult</th>
              </tr>
            </thead>
            <tbody>
              {ka1Peaks.slice(0, 60).map((p, idx) => (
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
            {RADIATIONS.map((r) => (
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
            <input
              type="number"
              step="0.0001"
              min="0.05"
              max="20"
              value={customLambdaText}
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
                const found = RADIATIONS.find((r) => r.id === sourceMode);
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
            <input
              type="number"
              value={params.two_theta_min}
              min={2}
              max={150}
              onChange={(e) =>
                onChangeParams({ ...params, two_theta_min: parseFloat(e.target.value) || 5 })
              }
            />
          </div>
          <div className="field">
            <label>2θ Max (°)</label>
            <input
              type="number"
              value={params.two_theta_max}
              min={15}
              max={170}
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
          <div className="field">
            <label>
              Mixing η (Lorentzian)
              <span className="val">{params.eta.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={params.eta}
              onChange={(e) =>
                onChangeParams({ ...params, eta: parseFloat(e.target.value) })
              }
            />
          </div>
        )}

        <div className="field">
          <label>
            Caglioti W (Broadening)
            <span className="val">{params.caglioti_w.toFixed(3)}</span>
          </label>
          <input
            type="range"
            min={0.002}
            max={0.25}
            step={0.005}
            value={params.caglioti_w}
            onChange={(e) =>
              onChangeParams({ ...params, caglioti_w: parseFloat(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            March–Dollase Pref. Orient. r
            <span className="val">{params.march_dollase_r.toFixed(2)}</span>
          </label>
          <input
            type="range"
            min={0.3}
            max={2.0}
            step={0.05}
            value={params.march_dollase_r}
            onChange={(e) =>
              onChangeParams({ ...params, march_dollase_r: parseFloat(e.target.value) })
            }
          />
        </div>
      </div>
    </div>
  );
};
