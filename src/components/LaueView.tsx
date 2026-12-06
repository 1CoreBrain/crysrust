import React, { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { LaueDetectorMode, LaueParams, LaueResult, LaueSpot } from "../types/crystal";

interface Props {
  result: LaueResult | null;
  params: LaueParams;
  onChangeParams: (next: LaueParams) => void;
  onReset: () => void;
}

function wavelengthToColor(lambda: number, lMin: number, lMax: number): string {
  const t = Math.max(0, Math.min(1, (lambda - lMin) / Math.max(lMax - lMin, 1e-4)));
  const hue = (1 - t) * 215;
  return `hsl(${hue.toFixed(0)}, 92%, 64%)`;
}

function wrapAngle180(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Math.abs(a + 180) < 1e-6) a = 180;
  return Math.round(a * 2) / 2;
}

export const LaueView: React.FC<Props> = ({
  result,
  params,
  onChangeParams,
  onReset,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredSpot, setHoveredSpot] = useState<LaueSpot | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  // Drag state stored in refs for 60fps smooth updates without stale closures
  const dragRef = useRef<{
    active: boolean;
    mode: "tilt" | "spin";
    startX: number;
    startY: number;
    startTiltX: number;
    startTiltY: number;
    startSpinZ: number;
    centerX: number;
    centerY: number;
    startAngleRad: number;
  } | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const rafRef = useRef<number | null>(null);

  const handleResetAll = () => {
    setShowLabels(true);
    onReset();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !result) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(240, Math.min(rect.width, rect.height));
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#06090f";
    ctx.fillRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const scaleX = (size * 0.9) / result.detector_width_mm;
    const scaleY = (size * 0.9) / result.detector_height_mm;
    const scale = Math.min(scaleX, scaleY);

    ctx.strokeStyle = "rgba(100, 116, 139, 0.25)";
    ctx.lineWidth = 1;
    for (const frac of [0.2, 0.4, 0.6, 0.8, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.45 * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.lineTo(cx, size - 12);
    ctx.moveTo(12, cy);
    ctx.lineTo(size - 12, cy);
    ctx.stroke();

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#475569";
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (const spot of result.spots) {
      const sx = cx + spot.x_mm * scale;
      const sy = cy - spot.y_mm * scale;
      const norm = Math.sqrt(Math.max(0.01, spot.intensity / 100));
      const radius = 2.0 + norm * 5.2;
      const color = wavelengthToColor(spot.wavelength, params.lambda_min, params.lambda_max);

      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = hoveredSpot === spot ? 14 : 6;
      ctx.arc(sx, sy, hoveredSpot === spot ? radius + 2 : radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      if (showLabels && spot.intensity >= 16) {
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "10px monospace";
        ctx.fillText(`(${spot.hkl.join("")})`, sx + radius + 3, sy + 3);
      }
    }
  }, [result, params.lambda_min, params.lambda_max, hoveredSpot, showLabels]);

  // Global mousemove/mouseup listeners while dragging so cursor can leave canvas smoothly
  useEffect(() => {
    const onWindowMouseMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d || !d.active) return;

      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const cur = paramsRef.current;
        if (d.mode === "spin") {
          const ang = Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX);
          const deltaDeg = ((ang - d.startAngleRad) * 180) / Math.PI;
          onChangeParams({
            ...cur,
            spin_z_deg: wrapAngle180(d.startSpinZ - deltaDeg),
          });
        } else {
          // Left-drag: spots follow cursor direction naturally in both Back-Reflection and Transmission
          const sensitivity = 0.25; // deg per pixel
          const dx = e.clientX - d.startX;
          const dy = e.clientY - d.startY;
          onChangeParams({
            ...cur,
            tilt_y_deg: wrapAngle180(d.startTiltY - dx * sensitivity),
            tilt_x_deg: wrapAngle180(d.startTiltX - dy * sensitivity),
          });
        }
      });
    };

    const onWindowMouseUp = () => {
      if (dragRef.current?.active) {
        dragRef.current = null;
        setIsDragging(false);
      }
    };

    window.addEventListener("mousemove", onWindowMouseMove);
    window.addEventListener("mouseup", onWindowMouseUp);
    return () => {
      window.removeEventListener("mousemove", onWindowMouseMove);
      window.removeEventListener("mouseup", onWindowMouseUp);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [onChangeParams]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const isSpin = e.shiftKey || e.button === 2;

    dragRef.current = {
      active: true,
      mode: isSpin ? "spin" : "tilt",
      startX: e.clientX,
      startY: e.clientY,
      startTiltX: params.tilt_x_deg,
      startTiltY: params.tilt_y_deg,
      startSpinZ: params.spin_z_deg,
      centerX,
      centerY,
      startAngleRad: Math.atan2(e.clientY - centerY, e.clientX - centerX),
    };
    setHoveredSpot(null);
    setIsDragging(true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 2 : -2;
    onChangeParams({
      ...params,
      spin_z_deg: wrapAngle180(params.spin_z_deg + delta),
    });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current?.active) return;
    const canvas = canvasRef.current;
    if (!canvas || !result) return;
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(240, Math.min(rect.width, rect.height));
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const cx = size / 2;
    const cy = size / 2;
    const scale = Math.min(
      (size * 0.9) / result.detector_width_mm,
      (size * 0.9) / result.detector_height_mm
    );

    let closest: LaueSpot | null = null;
    let bestDist = 14;
    for (const spot of result.spots) {
      const sx = cx + spot.x_mm * scale;
      const sy = cy - spot.y_mm * scale;
      const d = Math.hypot(mx - sx, my - sy);
      if (d < bestDist) {
        bestDist = d;
        closest = spot;
      }
    }
    setHoveredSpot(closest);
  };

  return (
    <div className="workspace">
      <div
        className="viewport"
        style={{
          alignItems: "center",
          justifyContent: "center",
          padding: 18,
          background: "#070b12",
        }}
      >
        <div
          style={{
            width: "min(76vh, 720px)",
            height: "min(76vh, 720px)",
            border: "1px solid var(--border)",
            borderRadius: 10,
            overflow: "hidden",
            position: "relative",
          }}
        >
          <canvas
            ref={canvasRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => {
              if (!dragRef.current?.active) setHoveredSpot(null);
            }}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              width: "100%",
              height: "100%",
              display: "block",
              cursor: isDragging ? "grabbing" : "grab",
            }}
          />
        </div>

        <div className="hud-overlay">
          {hoveredSpot ? (
            <div>
              <strong>({hoveredSpot.hkl.join(" ")})</strong>
              {hoveredSpot.multiplicity > 1 ? ` [+${hoveredSpot.multiplicity - 1} harmonics]` : ""}
              &nbsp;|&nbsp; λ = {hoveredSpot.wavelength.toFixed(3)} Å &nbsp;|&nbsp; d ={" "}
              {hoveredSpot.d_spacing.toFixed(3)} Å &nbsp;|&nbsp; 2θ ={" "}
              {hoveredSpot.two_theta.toFixed(2)}° &nbsp;|&nbsp; I ={" "}
              {hoveredSpot.intensity.toFixed(1)}%
            </div>
          ) : (
            <div>
              {params.mode === "back_reflection" ? "Back-Reflection" : "Transmission"} Laue
              &nbsp;|&nbsp; {result?.spots.length ?? 0} spots &nbsp;|&nbsp; Zone [
              {params.zone_axis.join(" ")}] &nbsp;|&nbsp; Drag: tilt • Shift/Right-drag or Wheel:
              spin
            </div>
          )}
        </div>
      </div>

      {/* Laue Controls */}
      <div className="control-drawer">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="section-title" style={{ margin: 0 }}>
            Laue Controls
          </div>
          <button
            className="btn"
            style={{ flex: "0 0 auto", padding: "4px 9px", fontSize: 11.5 }}
            onClick={handleResetAll}
            title="Reset Laue orientation and detector parameters"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        <div className="field">
          <label>Detector Geometry</label>
          <div className="btn-row">
            {(
              [
                ["back_reflection", "Back-Refl"],
                ["transmission", "Transmission"],
              ] as [LaueDetectorMode, string][]
            ).map(([m, lbl]) => (
              <button
                key={m}
                className={`btn ${params.mode === m ? "primary" : ""}`}
                onClick={() => onChangeParams({ ...params, mode: m })}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="section-title">Zone Axis [u v w]</div>
          <div className="grid-2" style={{ marginBottom: 6 }}>
            {(
              [
                ["[001]", [0, 0, 1]],
                ["[110]", [1, 1, 0]],
                ["[111]", [1, 1, 1]],
                ["[100]", [1, 0, 0]],
              ] as [string, [number, number, number]][]
            ).map(([lbl, vec]) => (
              <button
                key={lbl}
                className="btn"
                onClick={() =>
                  onChangeParams({
                    ...params,
                    zone_axis: vec,
                    tilt_x_deg: 0,
                    tilt_y_deg: 0,
                    spin_z_deg: 0,
                  })
                }
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="grid-3">
            {[0, 1, 2].map((idx) => (
              <input
                key={idx}
                type="number"
                step={1}
                value={params.zone_axis[idx]}
                onChange={(e) => {
                  const next: [number, number, number] = [...params.zone_axis] as [
                    number,
                    number,
                    number,
                  ];
                  next[idx] = parseFloat(e.target.value) || 0;
                  onChangeParams({ ...params, zone_axis: next });
                }}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <label>
            Tilt X <span className="val">{params.tilt_x_deg.toFixed(1)}°</span>
          </label>
          <input
            type="range"
            min={-180}
            max={180}
            step={0.5}
            value={params.tilt_x_deg}
            onChange={(e) =>
              onChangeParams({ ...params, tilt_x_deg: parseFloat(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            Tilt Y <span className="val">{params.tilt_y_deg.toFixed(1)}°</span>
          </label>
          <input
            type="range"
            min={-180}
            max={180}
            step={0.5}
            value={params.tilt_y_deg}
            onChange={(e) =>
              onChangeParams({ ...params, tilt_y_deg: parseFloat(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            Spin Z <span className="val">{params.spin_z_deg.toFixed(1)}°</span>
          </label>
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={params.spin_z_deg}
            onChange={(e) =>
              onChangeParams({ ...params, spin_z_deg: parseFloat(e.target.value) })
            }
          />
        </div>

        <div className="grid-2">
          <div className="field">
            <label>λ Min (Å)</label>
            <input
              type="number"
              step={0.1}
              min={0.1}
              max={5}
              value={params.lambda_min}
              onChange={(e) =>
                onChangeParams({ ...params, lambda_min: parseFloat(e.target.value) || 0.5 })
              }
            />
          </div>
          <div className="field">
            <label>λ Max (Å)</label>
            <input
              type="number"
              step={0.1}
              min={0.5}
              max={8}
              value={params.lambda_max}
              onChange={(e) =>
                onChangeParams({ ...params, lambda_max: parseFloat(e.target.value) || 2.5 })
              }
            />
          </div>
        </div>

        <div className="field">
          <label>
            Detector Distance <span className="val">{params.detector_distance_mm} mm</span>
          </label>
          <input
            type="range"
            min={15}
            max={80}
            step={1}
            value={params.detector_distance_mm}
            onChange={(e) =>
              onChangeParams({ ...params, detector_distance_mm: parseFloat(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            <span>Show Top (hkl) Labels</span>
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(e) => setShowLabels(e.target.checked)}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
