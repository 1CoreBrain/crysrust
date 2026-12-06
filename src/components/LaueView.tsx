import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Compass, RotateCcw, X } from "lucide-react";
import * as THREE from "three";
import type { LaueDetectorMode, LaueParams, LaueResult, LaueSpot } from "../types/crystal";

interface Props {
  result: LaueResult | null;
  params: LaueParams;
  onChangeParams: (next: LaueParams) => void;
  onReset: () => void;
}

interface DetectorDisplaySettings {
  spotSize: number; // multiplier 0.4 .. 2.5
  saturation: number; // 5 .. 100
  gamma: number; // 0.3 .. 4.0
  show000: boolean;
  intensity000: number; // % (e.g., 400)
}

const DEFAULT_DETECTOR_SETTINGS: DetectorDisplaySettings = {
  spotSize: 1.0,
  saturation: 100,
  gamma: 2.0,
  show000: true,
  intensity000: 400,
};

function wavelengthToColor(lambda: number, lMin: number, lMax: number): string {
  const t = Math.max(0, Math.min(1, (lambda - lMin) / Math.max(lMax - lMin, 1e-4)));
  const hue = (1 - t) * 215;
  return `hsl(${hue.toFixed(0)}, 92%, 64%)`;
}

function eulerDegToQuat(tx: number, ty: number, sz: number): THREE.Quaternion {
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

/** Stereographic projection of a unit vector onto the upper hemisphere (z >= 0) */
function stereoProject(v: [number, number, number]): { x: number; y: number; upper: boolean } {
  const upper = v[2] >= -1e-6;
  const denom = 1 + Math.abs(v[2]);
  return {
    x: v[0] / denom,
    y: -v[1] / denom, // SVG y goes down
    upper,
  };
}

function buildGreatCirclePoints(
  u: [number, number, number],
  v: [number, number, number],
  cx: number,
  cy: number,
  r: number
): string {
  const pts: string[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = u[0] * c + v[0] * s;
    const py = u[1] * c + v[1] * s;
    const pz = u[2] * c + v[2] * s;
    if (pz >= -0.02) {
      const denom = 1 + Math.max(0, pz);
      const sx = cx + (px / denom) * r;
      const sy = cy - (py / denom) * r;
      pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
  }
  return pts.join(" ");
}

const MiniStereogram: React.FC<{
  axes: [[number, number, number], [number, number, number], [number, number, number]];
  isDragging: boolean;
  onMouseDown: (e: React.MouseEvent<SVGSVGElement>) => void;
  onClose: () => void;
}> = ({ axes, isDragging, onMouseDown, onClose }) => {
  const [a, b, c] = axes;
  const size = 152;
  const cx = size / 2;
  const cy = size / 2;
  const r = 50;

  const poles: {
    vec: [number, number, number];
    label: string;
    color: string;
  }[] = [
    { vec: a, label: "100", color: "#f87171" },
    { vec: [-a[0], -a[1], -a[2]], label: "1̄00", color: "#f87171" },
    { vec: b, label: "010", color: "#4ade80" },
    { vec: [-b[0], -b[1], -b[2]], label: "01̄0", color: "#4ade80" },
    { vec: c, label: "001", color: "#60a5fa" },
    { vec: [-c[0], -c[1], -c[2]], label: "001̄", color: "#60a5fa" },
  ];

  const abArc = buildGreatCirclePoints(a, b, cx, cy, r);
  const bcArc = buildGreatCirclePoints(b, c, cx, cy, r);
  const caArc = buildGreatCirclePoints(c, a, cx, cy, r);

  return (
    <div
      style={{
        position: "absolute",
        top: 14,
        right: 14,
        width: size + 16,
        background: "rgba(15, 23, 36, 0.92)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: "6px 8px 8px 8px",
        backdropFilter: "blur(6px)",
        boxShadow: "0 6px 20px rgba(0, 0, 0, 0.45)",
        userSelect: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 2,
          fontSize: 10.5,
          color: "var(--muted)",
          fontWeight: 600,
        }}
      >
        <span>Mini Stereogram</span>
        <button
          onClick={onClose}
          style={{
            background: "transparent",
            border: "none",
            color: "var(--muted)",
            cursor: "pointer",
            padding: 0,
            display: "flex",
          }}
          title="Hide Mini Stereogram"
        >
          <X size={13} />
        </button>
      </div>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        onMouseDown={onMouseDown}
        onContextMenu={(e) => e.preventDefault()}
        style={{ cursor: isDragging ? "grabbing" : "grab", display: "block" }}
      >
        {/* Outer stereogram circle */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="#090d14"
          stroke="#3b82f6"
          strokeWidth="1.2"
        />
        {/* Great-circle arcs */}
        {abArc && (
          <polyline fill="none" stroke="rgba(96, 165, 250, 0.45)" strokeWidth="1" points={abArc} />
        )}
        {bcArc && (
          <polyline fill="none" stroke="rgba(248, 113, 113, 0.45)" strokeWidth="1" points={bcArc} />
        )}
        {caArc && (
          <polyline fill="none" stroke="rgba(74, 222, 128, 0.45)" strokeWidth="1" points={caArc} />
        )}

        {/* Poles */}
        {poles.map((p, idx) => {
          const proj = stereoProject(p.vec);
          if (!proj.upper) return null;
          const sx = cx + proj.x * r;
          const sy = cy + proj.y * r;
          const lx = sx + (proj.x >= 0 ? 6 : -22);
          const ly = sy + (proj.y >= 0 ? 11 : -5);
          return (
            <g key={idx}>
              <circle cx={sx} cy={sy} r={3.2} fill={p.color} />
              <text
                x={Math.max(4, Math.min(size - 24, lx))}
                y={Math.max(11, Math.min(size - 4, ly))}
                fill={p.color}
                fontSize="9.5"
                fontFamily="monospace"
                fontWeight="600"
              >
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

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
  const [showStereogram, setShowStereogram] = useState(true);

  // Direction open by default; Instrument (Laue) and Detector collapsed by default
  const [openDirection, setOpenDirection] = useState(true);
  const [openInstrument, setOpenInstrument] = useState(false);
  const [openDetector, setOpenDetector] = useState(false);
  const [detectorDisplay, setDetectorDisplay] = useState<DetectorDisplaySettings>(
    DEFAULT_DETECTOR_SETTINGS
  );

  // Incremental quaternion drag state shared by both Laue canvas (1:1 spot tracking) & Mini Stereogram (fast)
  const dragRef = useRef<{
    active: boolean;
    source: "canvas" | "stereogram";
    mode: "tilt" | "spin";
    lastX: number;
    lastY: number;
    centerX: number;
    centerY: number;
    lastAngleRad: number;
    radPerPx: number;
    quat: THREE.Quaternion;
  } | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const rafRef = useRef<number | null>(null);

  const handleResetAll = () => {
    setShowLabels(true);
    setShowStereogram(true);
    setDetectorDisplay(DEFAULT_DETECTOR_SETTINGS);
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

    ctx.strokeStyle = "rgba(100, 116, 139, 0.22)";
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

    // Central 000 transmitted/direct beam spot
    if (detectorDisplay.show000) {
      const r000 = Math.max(
        3.5,
        Math.min(18, 4.5 * detectorDisplay.spotSize * Math.sqrt(detectorDisplay.intensity000 / 100))
      );
      ctx.beginPath();
      ctx.fillStyle = "#e2e8f0";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 10;
      ctx.arc(cx, cy, r000, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "#475569";
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    const sat = Math.max(1, detectorDisplay.saturation);
    const gamma = Math.max(0.2, detectorDisplay.gamma);

    for (const spot of result.spots) {
      const sx = cx + spot.x_mm * scale;
      const sy = cy - spot.y_mm * scale;
      const clipped = Math.min(1.0, spot.intensity / sat);
      const shaped = Math.pow(Math.max(0.005, clipped), 1 / gamma);
      const radius = (1.6 + shaped * 5.6) * detectorDisplay.spotSize;
      const color = wavelengthToColor(spot.wavelength, params.lambda_min, params.lambda_max);
      const isHovered = hoveredSpot === spot;

      ctx.beginPath();
      ctx.fillStyle = isHovered ? "#facc15" : color;
      ctx.shadowColor = isHovered ? "#facc15" : color;
      ctx.shadowBlur = isHovered ? 14 : 5;
      ctx.arc(sx, sy, isHovered ? radius + 2.2 : radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      if (showLabels && !isHovered && spot.intensity >= 18) {
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "10px monospace";
        ctx.fillText(`(${spot.hkl.join(" ")})`, sx + radius + 3, sy + 3);
      }
    }

    // Crisp (h k l) callout pill right beside the hovered spot
    if (hoveredSpot) {
      const sx = cx + hoveredSpot.x_mm * scale;
      const sy = cy - hoveredSpot.y_mm * scale;
      const label = `(${hoveredSpot.hkl.join(" ")})`;
      ctx.font = "bold 11.5px monospace";
      const textW = ctx.measureText(label).width;
      const padX = 6;
      const boxW = textW + padX * 2;
      const boxH = 20;
      let bx = sx + 12;
      let by = sy - boxH / 2;
      if (bx + boxW > size - 6) bx = sx - boxW - 12;
      if (by < 6) by = 6;
      if (by + boxH > size - 6) by = size - boxH - 6;

      ctx.fillStyle = "rgba(11, 16, 23, 0.92)";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde047";
      ctx.fillText(label, bx + padX, by + 14);
    }
  }, [result, params.lambda_min, params.lambda_max, hoveredSpot, showLabels, detectorDisplay]);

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
        const dx = e.clientX - d.lastX;
        const dy = e.clientY - d.lastY;
        d.lastX = e.clientX;
        d.lastY = e.clientY;
        // Stereogram poles live on +z hemisphere (invert sign vs Laue spots which reflect from -z)
        const sign = d.source === "stereogram" ? 1 : -1;
        const qY = new THREE.Quaternion().setFromAxisAngle(axisY, sign * dx * d.radPerPx);
        const qX = new THREE.Quaternion().setFromAxisAngle(axisX, sign * dy * d.radPerPx);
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

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();

    const rect = canvas.getBoundingClientRect();
    const size = Math.max(240, Math.min(rect.width, rect.height));
    const detW = result?.detector_width_mm ?? params.detector_width_mm;
    const scalePxPerMm = (size * 0.9) / Math.max(1, detW);
    // Exact 1:1 cursor tracking: beam deflects by 2*dAlpha => dx_px = 2 * D * scale * dAlpha
    const radPerPx = 1 / (2 * Math.max(10, params.detector_distance_mm) * scalePxPerMm);

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const isSpin = e.shiftKey || e.button === 2;

    dragRef.current = {
      active: true,
      source: "canvas",
      mode: isSpin ? "spin" : "tilt",
      lastX: e.clientX,
      lastY: e.clientY,
      centerX,
      centerY,
      lastAngleRad: Math.atan2(e.clientY - centerY, e.clientX - centerX),
      radPerPx,
      quat: getCurrentQuat(params),
    };
    setHoveredSpot(null);
    setIsDragging(true);
  };

  const handleStereogramMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const isSpin = e.shiftKey || e.button === 2;

    // Fast stereographic dragging (~2 / r rad/px so poles track cursor quickly across the sphere)
    const stereoRadiusPx = 50;
    const radPerPx = 2.0 / stereoRadiusPx;

    dragRef.current = {
      active: true,
      source: "stereogram",
      mode: isSpin ? "spin" : "tilt",
      lastX: e.clientX,
      lastY: e.clientY,
      centerX,
      centerY,
      lastAngleRad: Math.atan2(e.clientY - centerY, e.clientX - centerX),
      radPerPx,
      quat: getCurrentQuat(params),
    };
    setHoveredSpot(null);
    setIsDragging(true);
  };

  // Mouse wheel adjusts Cam Length (detector distance in mm)
  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 2 : -2;
    const nextDist = Math.max(15, Math.min(100, params.detector_distance_mm + step));
    if (nextDist !== params.detector_distance_mm) {
      onChangeParams({
        ...params,
        detector_distance_mm: nextDist,
      });
    }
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

  const updateEulerSlider = (
    patch: Partial<Pick<LaueParams, "tilt_x_deg" | "tilt_y_deg" | "spin_z_deg">>
  ) => {
    const next = { ...params, ...patch };
    const q = eulerDegToQuat(next.tilt_x_deg, next.tilt_y_deg, next.spin_z_deg);
    onChangeParams({
      ...next,
      orientation_quat: [q.x, q.y, q.z, q.w],
    });
  };

  const setZonePreset = (vec: [number, number, number], reciprocal: boolean) => {
    onChangeParams({
      ...params,
      zone_axis: vec,
      zone_axis_reciprocal: reciprocal,
      tilt_x_deg: 0,
      tilt_y_deg: 0,
      spin_z_deg: 0,
      orientation_quat: null,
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
            onMouseDown={handleCanvasMouseDown}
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

        {/* Draggable Mini Stereogram on Top-Right */}
        {showStereogram && result?.stereogram_axes ? (
          <MiniStereogram
            axes={result.stereogram_axes}
            isDragging={isDragging}
            onMouseDown={handleStereogramMouseDown}
            onClose={() => setShowStereogram(false)}
          />
        ) : (
          <button
            className="btn"
            style={{
              position: "absolute",
              top: 14,
              right: 14,
              flex: "0 0 auto",
              padding: "5px 9px",
              fontSize: 11.5,
            }}
            onClick={() => setShowStereogram(true)}
            title="Show Mini Stereogram"
          >
            <Compass size={13} /> Stereogram
          </button>
        )}

        {/* Bottom HUD Overlay */}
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
              &nbsp;|&nbsp; {result?.spots.length ?? 0} spots &nbsp;|&nbsp; Cam:{" "}
              {params.detector_distance_mm} mm &nbsp;|&nbsp; Drag: tilt • Shift/Right-drag: spin •
              Wheel: cam length
            </div>
          )}
        </div>
      </div>

      {/* Laue Controls: Direction (top, open) -> Instrument (Laue) (closed) -> Detector (closed) */}
      <div className="control-drawer">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="section-title" style={{ margin: 0 }}>
            Laue Controls
          </div>
          <button
            className="btn"
            style={{ flex: "0 0 auto", padding: "4px 9px", fontSize: 11.5 }}
            onClick={handleResetAll}
            title="Reset Laue orientation, instrument, and detector settings"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        {/* Geometry Toggle */}
        <div className="field">
          <label>Geometry</label>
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

        {/* 1. Direction Section (Top, Open by Default) */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            onClick={() => setOpenDirection((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: "none",
              color: "var(--text)",
              fontWeight: 600,
              fontSize: 12,
              cursor: "pointer",
              padding: 0,
            }}
          >
            {openDirection ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Direction
          </button>

          {openDirection && (
            <>
              <div>
                <div className="section-title" style={{ marginBottom: 6 }}>
                  Zone Axis {params.zone_axis_reciprocal ? "(h k l)* Recip." : "[u v w] Direct"}
                </div>
                <div className="grid-3" style={{ marginBottom: 6 }}>
                  {(
                    [
                      ["a [100]", [1, 0, 0], false],
                      ["b [010]", [0, 1, 0], false],
                      ["c [001]", [0, 0, 1], false],
                      ["a*", [1, 0, 0], true],
                      ["b*", [0, 1, 0], true],
                      ["c*", [0, 0, 1], true],
                    ] as [string, [number, number, number], boolean][]
                  ).map(([lbl, vec, recip]) => (
                    <button
                      key={lbl}
                      className="btn"
                      style={{ padding: "5px 6px", fontSize: 11.5 }}
                      onClick={() => setZonePreset(vec, recip)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="grid-2" style={{ marginBottom: 6 }}>
                  <button
                    className="btn"
                    style={{ padding: "5px 6px", fontSize: 11.5 }}
                    onClick={() => setZonePreset([1, 1, 0], false)}
                  >
                    [110]
                  </button>
                  <button
                    className="btn"
                    style={{ padding: "5px 6px", fontSize: 11.5 }}
                    onClick={() => setZonePreset([1, 1, 1], false)}
                  >
                    [111]
                  </button>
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
            </>
          )}
        </div>

        {/* 2. Instrument (Laue) Section (Collapsed by Default) */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            onClick={() => setOpenInstrument((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: "none",
              color: "var(--text)",
              fontWeight: 600,
              fontSize: 12,
              cursor: "pointer",
              padding: 0,
            }}
          >
            {openInstrument ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Instrument (Laue)
          </button>

          {openInstrument && (
            <>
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
                      onChangeParams({
                        ...params,
                        lambda_min: parseFloat(e.target.value) || 0.5,
                      })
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
                      onChangeParams({
                        ...params,
                        lambda_max: parseFloat(e.target.value) || 2.5,
                      })
                    }
                  />
                </div>
              </div>

              <div className="field">
                <label>
                  <span>Polarized radiation</span>
                  <input
                    type="checkbox"
                    checked={params.polarized}
                    onChange={(e) =>
                      onChangeParams({ ...params, polarized: e.target.checked })
                    }
                  />
                </label>
              </div>

              <div className="field">
                <label>
                  Min. d-Spacing (Å)
                  <span className="val">{params.d_min.toFixed(2)} Å</span>
                </label>
                <div className="btn-row">
                  <input
                    type="number"
                    step={0.05}
                    min={0.25}
                    max={4.0}
                    value={params.d_min}
                    onChange={(e) =>
                      onChangeParams({
                        ...params,
                        d_min: Math.max(0.25, parseFloat(e.target.value) || 0.6),
                      })
                    }
                  />
                  <button
                    className="btn"
                    style={{ flex: "0 0 auto", padding: "4px 8px", fontSize: 11 }}
                    onClick={() => onChangeParams({ ...params, d_min: 0.6 })}
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="field">
                <label>
                  Cam Length
                  <span className="val">
                    {params.detector_distance_mm} mm ({(params.detector_distance_mm / 1000).toFixed(3)} m)
                  </span>
                </label>
                <input
                  type="range"
                  min={15}
                  max={100}
                  step={1}
                  value={params.detector_distance_mm}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      detector_distance_mm: parseFloat(e.target.value),
                    })
                  }
                />
              </div>
            </>
          )}
        </div>

        {/* 3. Detector Section (Collapsed by Default) */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button
            onClick={() => setOpenDetector((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "transparent",
              border: "none",
              color: "var(--text)",
              fontWeight: 600,
              fontSize: 12,
              cursor: "pointer",
              padding: 0,
            }}
          >
            {openDetector ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Detector
          </button>

          {openDetector && (
            <>
              <div className="field">
                <label>
                  Spot Size
                  <span className="val">{detectorDisplay.spotSize.toFixed(2)}×</span>
                </label>
                <input
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  value={detectorDisplay.spotSize}
                  onChange={(e) =>
                    setDetectorDisplay({
                      ...detectorDisplay,
                      spotSize: parseFloat(e.target.value),
                    })
                  }
                />
              </div>

              <div className="field">
                <label>
                  Saturation
                  <span className="val">{detectorDisplay.saturation.toFixed(0)}</span>
                </label>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={1}
                  value={detectorDisplay.saturation}
                  onChange={(e) =>
                    setDetectorDisplay({
                      ...detectorDisplay,
                      saturation: parseFloat(e.target.value),
                    })
                  }
                />
              </div>

              <div className="field">
                <label>
                  Gamma
                  <span className="val">{detectorDisplay.gamma.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  min={0.3}
                  max={4.0}
                  step={0.1}
                  value={detectorDisplay.gamma}
                  onChange={(e) =>
                    setDetectorDisplay({
                      ...detectorDisplay,
                      gamma: parseFloat(e.target.value),
                    })
                  }
                />
              </div>

              <div className="field">
                <label>
                  <span>Show 000 spot</span>
                  <input
                    type="checkbox"
                    checked={detectorDisplay.show000}
                    onChange={(e) =>
                      setDetectorDisplay({
                        ...detectorDisplay,
                        show000: e.target.checked,
                      })
                    }
                  />
                </label>
                {detectorDisplay.show000 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 11, color: "var(--muted)" }}>Intensity (%):</span>
                    <input
                      type="number"
                      min={20}
                      max={1000}
                      step={25}
                      value={detectorDisplay.intensity000}
                      onChange={(e) =>
                        setDetectorDisplay({
                          ...detectorDisplay,
                          intensity000: Math.max(20, parseFloat(e.target.value) || 400),
                        })
                      }
                    />
                  </div>
                )}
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
            </>
          )}
        </div>
      </div>
    </div>
  );
};
