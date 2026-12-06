import React, { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import * as THREE from "three";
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

function eulerDegToQuat(tx: number, ty: number, sz: number): THREE.Quaternion {
  // Matches Rust R_z(sz) * R_y(ty) * R_x(tx) => Three.js Euler order "ZYX"
  const e = new THREE.Euler(
    THREE.MathUtils.degToRad(tx),
    THREE.MathUtils.degToRad(ty),
    THREE.MathUtils.degToRad(sz),
    "ZYX"
  );
  return new THREE.Quaternion().setFromEuler(e);
}

function quatToEulerDeg(q: THREE.Quaternion): { tx: number; ty: number; sz: number } {
  const e = new THREE.Euler().setFromQuaternion(q, "ZYX");
  const roundHalf = (deg: number) => Math.round(deg * 2) / 2;
  return {
    tx: roundHalf(THREE.MathUtils.radToDeg(e.x)),
    ty: roundHalf(THREE.MathUtils.radToDeg(e.y)),
    sz: roundHalf(THREE.MathUtils.radToDeg(e.z)),
  };
}

function getCurrentQuat(p: LaueParams): THREE.Quaternion {
  if (p.orientation_quat) {
    return new THREE.Quaternion(
      p.orientation_quat[0],
      p.orientation_quat[1],
      p.orientation_quat[2],
      p.orientation_quat[3]
    ).normalize();
  }
  return eulerDegToQuat(p.tilt_x_deg, p.tilt_y_deg, p.spin_z_deg);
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

  // Incremental quaternion drag state: zero gimbal lock, zero rotation limit
  const dragRef = useRef<{
    active: boolean;
    mode: "tilt" | "spin";
    lastX: number;
    lastY: number;
    centerX: number;
    centerY: number;
    lastAngleRad: number;
    quat: THREE.Quaternion;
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

  // Global mousemove/mouseup listeners for unrestricted screen-space quaternion tumbling
  useEffect(() => {
    const axisX = new THREE.Vector3(1, 0, 0);
    const axisY = new THREE.Vector3(0, 1, 0);
    const axisZ = new THREE.Vector3(0, 0, 1);

    const onWindowMouseMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d || !d.active) return;

      if (d.mode === "spin") {
        const ang = Math.atan2(e.clientY - d.centerY, e.clientX - d.centerX);
        const deltaRad = ang - d.lastAngleRad;
        d.lastAngleRad = ang;
        const qSpin = new THREE.Quaternion().setFromAxisAngle(axisZ, -deltaRad);
        d.quat.premultiply(qSpin).normalize();
      } else {
        const sensitivity = THREE.MathUtils.degToRad(0.25);
        const dx = e.clientX - d.lastX;
        const dy = e.clientY - d.lastY;
        d.lastX = e.clientX;
        d.lastY = e.clientY;
        // Screen-space incremental rotation: spots always follow cursor regardless of orientation
        const qY = new THREE.Quaternion().setFromAxisAngle(axisY, -dx * sensitivity);
        const qX = new THREE.Quaternion().setFromAxisAngle(axisX, -dy * sensitivity);
        d.quat.premultiply(qX).premultiply(qY).normalize();
      }

      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const activeDrag = dragRef.current;
        if (!activeDrag) return;
        const q = activeDrag.quat;
        const euler = quatToEulerDeg(q);
        const cur = paramsRef.current;
        onChangeParams({
          ...cur,
          tilt_x_deg: euler.tx,
          tilt_y_deg: euler.ty,
          spin_z_deg: euler.sz,
          orientation_quat: [q.x, q.y, q.z, q.w],
        });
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
      lastX: e.clientX,
      lastY: e.clientY,
      centerX,
      centerY,
      lastAngleRad: Math.atan2(e.clientY - centerY, e.clientX - centerX),
      quat: getCurrentQuat(params),
    };
    setHoveredSpot(null);
    setIsDragging(true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const deltaRad = THREE.MathUtils.degToRad(e.deltaY > 0 ? 2 : -2);
    const q = getCurrentQuat(params);
    const qSpin = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      deltaRad
    );
    q.premultiply(qSpin).normalize();
    const euler = quatToEulerDeg(q);
    onChangeParams({
      ...params,
      tilt_x_deg: euler.tx,
      tilt_y_deg: euler.ty,
      spin_z_deg: euler.sz,
      orientation_quat: [q.x, q.y, q.z, q.w],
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

  const updateEulerSlider = (patch: Partial<Pick<LaueParams, "tilt_x_deg" | "tilt_y_deg" | "spin_z_deg">>) => {
    const next = { ...params, ...patch };
    const q = eulerDegToQuat(next.tilt_x_deg, next.tilt_y_deg, next.spin_z_deg);
    onChangeParams({
      ...next,
      orientation_quat: [q.x, q.y, q.z, q.w],
    });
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
              {params.zone_axis.join(" ")}] &nbsp;|&nbsp; Drag: free 3D tilt • Shift/Right-drag or
              Wheel: spin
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
                    orientation_quat: null,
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
                  onChangeParams({ ...params, zone_axis: next, orientation_quat: null });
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
            onChange={(e) => updateEulerSlider({ tilt_x_deg: parseFloat(e.target.value) })}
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
            onChange={(e) => updateEulerSlider({ tilt_y_deg: parseFloat(e.target.value) })}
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
            onChange={(e) => updateEulerSlider({ spin_z_deg: parseFloat(e.target.value) })}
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
