import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";
import { RotateCcw } from "lucide-react";
import * as THREE from "three";
import type { ExpandedAtom, Polyhedron3D, Scene3D, Scene3DOptions } from "../types/crystal";
import type { AppTheme } from "../types/theme";
import { SliderInput } from "./SliderInput";
import { WheelNumberInput } from "./WheelNumberInput";

interface Props {
  scene: Scene3D | null;
  options: Scene3DOptions;
  onChangeOptions: (next: Scene3DOptions) => void;
  showCell: boolean;
  onChangeShowCell: (next: boolean) => void;
  showBonds: boolean;
  onChangeShowBonds: (next: boolean) => void;
  onReset: () => void;
  onSetDefault: () => void;
  onOpenFactoryDefaults: () => void;
  theme: AppTheme;
  resetNonce?: number;
}

interface AxisScreenVec {
  label: "a" | "b" | "c";
  color: string;
  x: number;
  y: number;
  z: number;
}

const DualColorBonds = React.memo(function DualColorBonds({ scene }: { scene: Scene3D }) {
  const segments = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    return scene.bonds.flatMap((bond, idx) => {
      const p1 = new THREE.Vector3(...bond.pos1);
      const p2 = new THREE.Vector3(...bond.pos2);
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const halfLen = dir.length() * 0.5;
      if (halfLen < 1e-4) return [];
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
      const c1 = new THREE.Vector3().addVectors(p1, mid).multiplyScalar(0.5);
      const c2 = new THREE.Vector3().addVectors(mid, p2).multiplyScalar(0.5);
      return [
        { key: `${idx}-a`, pos: c1, quat, len: halfLen, color: bond.color1 },
        { key: `${idx}-b`, pos: c2, quat, len: halfLen, color: bond.color2 },
      ];
    });
  }, [scene.bonds]);

  return (
    <group>
      {segments.map((seg) => (
        <mesh key={seg.key} position={seg.pos} quaternion={seg.quat}>
          <cylinderGeometry args={[0.09, 0.09, seg.len, 12]} />
          <meshStandardMaterial color={seg.color} roughness={0.35} metalness={0.15} />
        </mesh>
      ))}
    </group>
  );
});

const PolyhedronMesh = React.memo(function PolyhedronMesh({ poly }: { poly: Polyhedron3D }) {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions: number[] = [];
    for (const [i, j, k] of poly.triangles) {
      positions.push(...poly.vertices[i], ...poly.vertices[j], ...poly.vertices[k]);
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    return geo;
  }, [poly]);

  return (
    <group>
      <mesh geometry={geometry}>
        <meshStandardMaterial
          color={poly.color}
          transparent
          opacity={0.32}
          side={THREE.DoubleSide}
          roughness={0.3}
          depthWrite={false}
        />
      </mesh>
      {poly.edges.map(([a, b], idx) => (
        <Line
          key={idx}
          points={[poly.vertices[a], poly.vertices[b]]}
          color={poly.color}
          lineWidth={1.2}
          transparent
          opacity={0.75}
        />
      ))}
    </group>
  );
});

interface CameraCommand {
  preset: [number, number, number] | "default";
  nonce: number;
}

/**
 * Smooth, zero-stutter screen-space quaternion 3D camera controller:
 * - Left-drag: pure screen-space pitch/yaw with smooth exponential damping (no polar lock, no unwanted Z-roll)
 * - Shift + Left-drag: smooth in-plane roll around viewing axis
 * - Right-drag / Middle-drag: smooth pan
 * - Wheel: smooth zoom
 * - Updates the bottom-right a/b/c axis SVG directly via DOM ref (ZERO React re-renders while dragging!)
 */
function CameraController({
  command,
  scene,
  axisOverlayRef,
}: {
  command: CameraCommand | null;
  scene: Scene3D;
  axisOverlayRef: React.RefObject<SVGSVGElement>;
}) {
  const { camera, gl } = useThree();
  const targetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const lastQuatRef = useRef<THREE.Quaternion>(new THREE.Quaternion(9, 9, 9, 9));

  // Pending smooth motion accumulators (drained smoothly in useFrame)
  const motionRef = useRef({
    yaw: 0,
    pitch: 0,
    roll: 0,
    panX: 0,
    panY: 0,
    zoomDelta: 0,
  });

  const unitAxes = useMemo(() => {
    const [va, vb, vc] = scene.lattice_vectors;
    return [
      { label: "a" as const, color: "#f87171", vec: new THREE.Vector3(...va).normalize() },
      { label: "b" as const, color: "#4ade80", vec: new THREE.Vector3(...vb).normalize() },
      { label: "c" as const, color: "#60a5fa", vec: new THREE.Vector3(...vc).normalize() },
    ];
  }, [scene.lattice_vectors]);

  React.useEffect(() => {
    lastQuatRef.current.set(9, 9, 9, 9);
  }, [unitAxes]);

  React.useEffect(() => {
    const dom = gl.domElement;
    let mode: "none" | "rotate" | "spin" | "pan" = "none";
    let lastX = 0;
    let lastY = 0;
    let lastAngle = 0;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0 && e.shiftKey) {
        mode = "spin";
        const rect = dom.getBoundingClientRect();
        lastAngle = Math.atan2(
          e.clientY - (rect.top + rect.height / 2),
          e.clientX - (rect.left + rect.width / 2)
        );
      } else if (e.button === 0) {
        mode = "rotate";
      } else if (e.button === 2 || e.button === 1) {
        mode = "pan";
      } else {
        return;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      dom.style.cursor = "grabbing";
    };

    const onMouseMove = (e: MouseEvent) => {
      if (mode === "none") return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const m = motionRef.current;
      if (mode === "rotate") {
        const speed = 0.0075;
        m.yaw += -dx * speed;
        m.pitch += -dy * speed;
      } else if (mode === "spin") {
        const rect = dom.getBoundingClientRect();
        const ang = Math.atan2(
          e.clientY - (rect.top + rect.height / 2),
          e.clientX - (rect.left + rect.width / 2)
        );
        m.roll += -(ang - lastAngle);
        lastAngle = ang;
      } else if (mode === "pan") {
        m.panX += -dx;
        m.panY += dy;
      }
    };

    const onMouseUp = () => {
      if (mode !== "none") {
        mode = "none";
        dom.style.cursor = "grab";
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      motionRef.current.zoomDelta += e.deltaY * 0.0012;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    dom.style.cursor = "grab";
    dom.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    dom.addEventListener("contextmenu", onContextMenu);

    return () => {
      dom.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("contextmenu", onContextMenu);
    };
  }, [gl]);

  // Reusable scratch vectors/quaternions to avoid GC allocations in useFrame
  const scratch = useRef({
    offset: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    fwd: new THREE.Vector3(),
    shift: new THREE.Vector3(),
    qYaw: new THREE.Quaternion(),
    qPitch: new THREE.Quaternion(),
    qRoll: new THREE.Quaternion(),
    invQ: new THREE.Quaternion(),
    tmpV: new THREE.Vector3(),
  });

  // Cache SVG child refs and last depth order so useFrame does zero querySelector / unnecessary reparenting
  const axisDomCache = useRef<{
    svg: SVGSVGElement | null;
    lastOrder: string;
    els: Record<
      "a" | "b" | "c",
      {
        g: SVGGElement;
        line: SVGLineElement;
        dot: SVGCircleElement;
        txt: SVGTextElement;
      }
    > | null;
  }>({ svg: null, lastOrder: "", els: null });

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const alpha = 1 - Math.exp(-22 * dt);
    const m = motionRef.current;
    const s = scratch.current;
    const target = targetRef.current;

    const hasMotion =
      Math.abs(m.yaw) > 1e-5 ||
      Math.abs(m.pitch) > 1e-5 ||
      Math.abs(m.roll) > 1e-5 ||
      Math.abs(m.panX) > 1e-3 ||
      Math.abs(m.panY) > 1e-3 ||
      Math.abs(m.zoomDelta) > 1e-5;

    if (hasMotion) {
      const dYaw = m.yaw * alpha;
      const dPitch = m.pitch * alpha;
      const dRoll = m.roll * alpha;
      const dPanX = m.panX * alpha;
      const dPanY = m.panY * alpha;
      const dZoom = m.zoomDelta * alpha;

      m.yaw -= dYaw;
      m.pitch -= dPitch;
      m.roll -= dRoll;
      m.panX -= dPanX;
      m.panY -= dPanY;
      m.zoomDelta -= dZoom;

      s.offset.copy(camera.position).sub(target);
      s.right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      s.up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      s.fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();

      if (Math.abs(dYaw) > 1e-6 || Math.abs(dPitch) > 1e-6) {
        s.qYaw.setFromAxisAngle(s.up, dYaw);
        s.qPitch.setFromAxisAngle(s.right, dPitch);
        s.qYaw.multiply(s.qPitch);
        s.offset.applyQuaternion(s.qYaw);
        camera.up.applyQuaternion(s.qYaw).normalize();
      }

      if (Math.abs(dRoll) > 1e-6) {
        s.qRoll.setFromAxisAngle(s.fwd, dRoll);
        camera.up.applyQuaternion(s.qRoll).normalize();
      }

      if (Math.abs(dZoom) > 1e-6) {
        const newLen = THREE.MathUtils.clamp(s.offset.length() * Math.exp(dZoom), 2.5, 250);
        s.offset.setLength(newLen);
      }

      if (Math.abs(dPanX) > 1e-4 || Math.abs(dPanY) > 1e-4) {
        const panScale = s.offset.length() * 0.0015;
        s.shift
          .copy(s.right)
          .multiplyScalar(dPanX * panScale)
          .addScaledVector(s.up, dPanY * panScale);
        target.add(s.shift);
      }

      camera.position.copy(target).add(s.offset);
      camera.lookAt(target);
    }

    // Lock-step update of bottom-right a/b/c axis SVG (cached refs, reorder DOM only when depth order changes)
    const svg = axisOverlayRef.current;
    if (svg && (hasMotion || camera.quaternion.angleTo(lastQuatRef.current) > 1e-5)) {
      lastQuatRef.current.copy(camera.quaternion);
      if (axisDomCache.current.svg !== svg || !axisDomCache.current.els) {
        const grab = (lbl: "a" | "b" | "c") => {
          const g = svg.querySelector(`[data-axis="${lbl}"]`) as SVGGElement | null;
          if (!g) return null;
          const line = g.querySelector("line");
          const dot = g.querySelector("circle");
          const txt = g.querySelector("text");
          if (!line || !dot || !txt) return null;
          return { g, line, dot, txt };
        };
        const aEl = grab("a");
        const bEl = grab("b");
        const cEl = grab("c");
        if (aEl && bEl && cEl) {
          axisDomCache.current = {
            svg,
            lastOrder: "",
            els: { a: aEl, b: bEl, c: cEl },
          };
        }
      }

      const els = axisDomCache.current.els;
      if (els) {
        s.invQ.copy(camera.quaternion).invert();
        const cx = 52;
        const cy = 52;
        const len = 34;

        const projected = unitAxes.map((ax) => {
          s.tmpV.copy(ax.vec).applyQuaternion(s.invQ);
          return {
            label: ax.label,
            x: s.tmpV.x,
            y: -s.tmpV.y,
            z: s.tmpV.z,
          };
        });
        projected.sort((p, q) => p.z - q.z);

        const orderKey = `${projected[0].label}${projected[1].label}${projected[2].label}`;
        const needsReorder = orderKey !== axisDomCache.current.lastOrder;
        if (needsReorder) {
          axisDomCache.current.lastOrder = orderKey;
        }

        for (const ax of projected) {
          const item = els[ax.label];
          if (needsReorder) {
            svg.appendChild(item.g);
          }
          item.g.setAttribute("opacity", ax.z < -0.15 ? "0.55" : "1");
          const ex = (cx + ax.x * len).toFixed(1);
          const ey = (cy + ax.y * len).toFixed(1);
          const lx = (cx + ax.x * (len + 11)).toFixed(1);
          const ly = (cy + ax.y * (len + 11) + 3.5).toFixed(1);
          item.line.setAttribute("x2", ex);
          item.line.setAttribute("y2", ey);
          item.dot.setAttribute("cx", ex);
          item.dot.setAttribute("cy", ey);
          item.txt.setAttribute("x", lx);
          item.txt.setAttribute("y", ly);
        }
      }
    }
  });

  React.useEffect(() => {
    if (!command) return;
    targetRef.current.set(0, 0, 0);
    motionRef.current = { yaw: 0, pitch: 0, roll: 0, panX: 0, panY: 0, zoomDelta: 0 };
    if (command.preset === "default") {
      camera.position.set(12, 10, 14);
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
    } else {
      const [u, v, w] = command.preset;
      const [va, vb, vc] = scene.lattice_vectors;
      const dir = new THREE.Vector3(
        u * va[0] + v * vb[0] + w * vc[0],
        u * va[1] + v * vb[1] + w * vc[1],
        u * va[2] + v * vb[2] + w * vc[2]
      );
      if (dir.length() < 1e-5) dir.set(0, 0, 1);
      const maxCell =
        Math.max(scene.cell.a, scene.cell.b, scene.cell.c) * Math.max(...scene.supercell);
      dir.normalize().multiplyScalar(Math.max(10, maxCell * 2.2));
      camera.position.copy(dir);
      if (Math.abs(dir.clone().normalize().y) > 0.98) {
        camera.up.set(0, 0, -1);
      } else {
        camera.up.set(0, 1, 0);
      }
      camera.lookAt(0, 0, 0);
    }
    lastQuatRef.current.set(9, 9, 9, 9);
  }, [command, scene, camera]);

  return null;
}

const AxisReferenceOverlay: React.FC<{ svgRef: React.RefObject<SVGSVGElement> }> =
  React.memo(({ svgRef }) => {
    const size = 104;
    const cx = 52;
    const cy = 52;
    const initial: { label: "a" | "b" | "c"; color: string; ex: number; ey: number }[] = [
      { label: "a", color: "#f87171", ex: cx + 34, ey: cy },
      { label: "b", color: "#4ade80", ex: cx, ey: cy - 34 },
      { label: "c", color: "#60a5fa", ex: cx, ey: cy },
    ];

    return (
      <div
        style={{
          position: "absolute",
          right: 14,
          bottom: 14,
          width: size,
          height: size,
          background: "var(--hud-bg)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          pointerEvents: "none",
        }}
      >
        <svg ref={svgRef} width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={cx} cy={cy} r={2.5} fill="#94a3b8" />
          {initial.map((ax) => (
            <g key={ax.label} data-axis={ax.label}>
              <line
                x1={cx}
                y1={cy}
                x2={ax.ex}
                y2={ax.ey}
                stroke={ax.color}
                strokeWidth={2}
                strokeLinecap="round"
              />
              <circle cx={ax.ex} cy={ax.ey} r={2.4} fill={ax.color} />
              <text
                x={ax.ex}
                y={ax.ey}
                fill={ax.color}
                fontSize="11.5"
                fontWeight="700"
                fontFamily="monospace"
                textAnchor="middle"
              >
                {ax.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    );
  });

export const Structure3DView: React.FC<Props> = ({
  scene,
  options,
  onChangeOptions,
  showCell,
  onChangeShowCell,
  showBonds,
  onChangeShowBonds,
  onReset,
  onSetDefault,
  onOpenFactoryDefaults,
  theme,
  resetNonce,
}) => {
  const [hoveredAtom, setHoveredAtom] = useState<ExpandedAtom | null>(null);
  const [cameraCmd, setCameraCmd] = useState<CameraCommand | null>(null);
  const axisOverlayRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!resetNonce || resetNonce <= 0) return;
    setCameraCmd({ preset: "default", nonce: Date.now() });
  }, [resetNonce]);

  const handleResetAll = () => {
    setCameraCmd({ preset: "default", nonce: Date.now() });
    onReset();
  };

  if (!scene) {
    return (
      <div className="viewport" style={{ padding: 24 }}>
        Loading 3D crystal structure...
      </div>
    );
  }

  return (
    <div className="workspace">
      <div className="viewport">
        <Canvas camera={{ position: [12, 10, 14], fov: 40 }} dpr={[1, 2]}>
          <color attach="background" args={[theme.canvasBg]} />
          <ambientLight intensity={theme.isLight ? 0.78 : 0.6} />
          <directionalLight position={[12, 18, 14]} intensity={1.1} />
          <directionalLight position={[-12, -10, -10]} intensity={0.45} />

          {/* CPK Atoms */}
          <group>
            {scene.atoms.map((atom) => (
              <mesh
                key={atom.index}
                position={atom.cart}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  setHoveredAtom(atom);
                }}
                onPointerOut={() => setHoveredAtom(null)}
              >
                <sphereGeometry args={[atom.radius, 24, 24]} />
                <meshStandardMaterial color={atom.color} roughness={0.28} metalness={0.2} />
              </mesh>
            ))}
          </group>

          {/* Dual-Color Bonds */}
          {showBonds && <DualColorBonds scene={scene} />}

          {/* Convex-Hull Coordination Polyhedra */}
          {options.show_polyhedra &&
            scene.polyhedra.map((poly, idx) => <PolyhedronMesh key={idx} poly={poly} />)}

          {/* Unit Cell Wireframe */}
          {showCell &&
            scene.cell_edges.map((edge, idx) => (
              <Line key={idx} points={edge} color={theme.cellEdge} lineWidth={1.3} />
            ))}

          {/* Hovered atom name callout right beside the atom */}
          {hoveredAtom && (
            <Html
              position={[
                hoveredAtom.cart[0] + hoveredAtom.radius + 0.18,
                hoveredAtom.cart[1] + hoveredAtom.radius + 0.12,
                hoveredAtom.cart[2],
              ]}
              style={{ pointerEvents: "none", userSelect: "none" }}
              zIndexRange={[10, 0]}
            >
              <div
                style={{
                  background: "var(--hud-bg)",
                  color: "var(--text)",
                  border: "1px solid var(--accent)",
                  borderRadius: 5,
                  padding: "2px 7px",
                  fontFamily: "var(--mono)",
                  fontSize: 11.5,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.22)",
                }}
              >
                {hoveredAtom.label}
              </div>
            </Html>
          )}

          <CameraController
            command={cameraCmd}
            scene={scene}
            axisOverlayRef={axisOverlayRef}
          />
        </Canvas>

        {/* Bottom-Right Live Crystallographic a, b, c Axis Reference */}
        <AxisReferenceOverlay svgRef={axisOverlayRef} />

        <div className="hud-overlay">
          {hoveredAtom ? (
            <div>
              <strong>{hoveredAtom.label}</strong> ({hoveredAtom.element}) &nbsp;|&nbsp; fract:{" "}
              ({hoveredAtom.fract.map((v) => v.toFixed(3)).join(", ")}) &nbsp;|&nbsp; occ:{" "}
              {hoveredAtom.occupancy.toFixed(2)}
            </div>
          ) : (
            <div>
              {scene.formula} &nbsp;|&nbsp; {scene.atoms.length} atoms &nbsp;|&nbsp;{" "}
              {scene.bonds.length} bonds &nbsp;|&nbsp; {scene.polyhedra.length} polyhedra
            </div>
          )}
        </div>
      </div>

      <div className="control-drawer">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div className="section-title" style={{ margin: 0 }}>
            3D Controls
          </div>
          <button
            className="btn"
            style={{ flex: "0 0 auto", padding: "4px 9px", fontSize: 11.5 }}
            onClick={handleResetAll}
            title="Reset 3D view and display options"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        <div>
          <div className="section-title">View Direction [uvw]</div>
          <div className="grid-2">
            {(
              [
                ["[100]", [1, 0, 0]],
                ["[010]", [0, 1, 0]],
                ["[001]", [0, 0, 1]],
                ["[111]", [1, 1, 1]],
              ] as [string, [number, number, number]][]
            ).map(([label, vec]) => (
              <button
                key={label}
                className="btn"
                onClick={() =>
                  setCameraCmd({
                    preset: [...vec] as [number, number, number],
                    nonce: Date.now(),
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="section-title">Supercell (a × b × c)</div>
          <div className="grid-3">
            {[0, 1, 2].map((axis) => (
              <WheelNumberInput
                key={axis}
                min={1}
                max={4}
                step={1}
                value={options.supercell[axis]}
                onWheelValue={(val) => {
                  const next: [number, number, number] = [...options.supercell] as [
                    number,
                    number,
                    number,
                  ];
                  next[axis] = Math.max(1, Math.min(4, Math.round(val)));
                  onChangeOptions({ ...options, supercell: next });
                }}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(4, Number(e.target.value) || 1));
                  const next: [number, number, number] = [...options.supercell] as [
                    number,
                    number,
                    number,
                  ];
                  next[axis] = val;
                  onChangeOptions({ ...options, supercell: next });
                }}
              />
            ))}
          </div>
        </div>

        <SliderInput
          label="Bond Distance Factor"
          value={options.bond_factor}
          min={0.8}
          max={1.5}
          step={0.02}
          decimals={2}
          suffix="×"
          onChange={(v) => onChangeOptions({ ...options, bond_factor: v })}
        />

        <div className="field">
          <label>
            <span>Show Unit Cell</span>
            <input
              type="checkbox"
              checked={showCell}
              onChange={(e) => onChangeShowCell(e.target.checked)}
            />
          </label>
          <label>
            <span>Show Bonds</span>
            <input
              type="checkbox"
              checked={showBonds}
              onChange={(e) => onChangeShowBonds(e.target.checked)}
            />
          </label>
          <label>
            <span>Coordination Polyhedra</span>
            <input
              type="checkbox"
              checked={options.show_polyhedra}
              onChange={(e) =>
                onChangeOptions({ ...options, show_polyhedra: e.target.checked })
              }
            />
          </label>
        </div>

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
