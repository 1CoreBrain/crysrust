import React, { useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { RotateCcw } from "lucide-react";
import * as THREE from "three";
import type { ExpandedAtom, Polyhedron3D, Scene3D, Scene3DOptions } from "../types/crystal";

interface Props {
  scene: Scene3D | null;
  options: Scene3DOptions;
  onChangeOptions: (next: Scene3DOptions) => void;
  onReset: () => void;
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
 * Direct screen-space quaternion 3D camera controller:
 * - Left-drag: pure pitch/yaw in camera's current screen frame (no polar lock, no unwanted Z-roll, no slippery drift)
 * - Shift + Left-drag: in-plane roll around viewing axis
 * - Right-drag / Middle-drag: pan
 * - Wheel: zoom
 */
function CameraController({
  command,
  scene,
  onAxesUpdate,
}: {
  command: CameraCommand | null;
  scene: Scene3D;
  onAxesUpdate: (axes: AxisScreenVec[]) => void;
}) {
  const { camera, gl } = useThree();
  const targetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
  const lastQuatRef = useRef<THREE.Quaternion>(new THREE.Quaternion(9, 9, 9, 9));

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

      const target = targetRef.current;
      const offset = camera.position.clone().sub(target);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();

      if (mode === "rotate") {
        const speed = 0.007; // radians per pixel
        const qYaw = new THREE.Quaternion().setFromAxisAngle(up, -dx * speed);
        const qPitch = new THREE.Quaternion().setFromAxisAngle(right, -dy * speed);
        const q = qYaw.multiply(qPitch);
        offset.applyQuaternion(q);
        camera.up.applyQuaternion(q).normalize();
        camera.position.copy(target).add(offset);
        camera.lookAt(target);
      } else if (mode === "spin") {
        const rect = dom.getBoundingClientRect();
        const ang = Math.atan2(
          e.clientY - (rect.top + rect.height / 2),
          e.clientX - (rect.left + rect.width / 2)
        );
        const dAng = ang - lastAngle;
        lastAngle = ang;
        const qRoll = new THREE.Quaternion().setFromAxisAngle(fwd, -dAng);
        camera.up.applyQuaternion(qRoll).normalize();
        camera.lookAt(target);
      } else if (mode === "pan") {
        const dist = offset.length();
        const panScale = dist * 0.0015;
        const shift = right.multiplyScalar(-dx * panScale).add(up.multiplyScalar(dy * panScale));
        target.add(shift);
        camera.position.add(shift);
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
      const target = targetRef.current;
      const offset = camera.position.clone().sub(target);
      const factor = Math.exp(e.deltaY * 0.0012);
      const newLen = THREE.MathUtils.clamp(offset.length() * factor, 2.5, 250);
      offset.setLength(newLen);
      camera.position.copy(target).add(offset);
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
  }, [camera, gl]);

  useFrame(() => {
    if (camera.quaternion.angleTo(lastQuatRef.current) < 0.004) return;
    lastQuatRef.current.copy(camera.quaternion);
    const invQ = camera.quaternion.clone().invert();
    const projected: AxisScreenVec[] = unitAxes.map((ax) => {
      const v = ax.vec.clone().applyQuaternion(invQ);
      return {
        label: ax.label,
        color: ax.color,
        x: v.x,
        y: -v.y,
        z: v.z,
      };
    });
    projected.sort((p, q) => p.z - q.z);
    onAxesUpdate(projected);
  });

  React.useEffect(() => {
    if (!command) return;
    targetRef.current.set(0, 0, 0);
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

const AxisReferenceOverlay: React.FC<{ axes: AxisScreenVec[] }> = ({ axes }) => {
  const size = 104;
  const cx = size / 2;
  const cy = size / 2;
  const len = 34;

  return (
    <div
      style={{
        position: "absolute",
        right: 14,
        bottom: 14,
        width: size,
        height: size,
        background: "rgba(11, 16, 23, 0.78)",
        border: "1px solid var(--border)",
        borderRadius: 8,
        pointerEvents: "none",
        backdropFilter: "blur(6px)",
      }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cy} r={2.5} fill="#94a3b8" />
        {axes.map((ax) => {
          const ex = cx + ax.x * len;
          const ey = cy + ax.y * len;
          const lx = cx + ax.x * (len + 11);
          const ly = cy + ax.y * (len + 11) + 3.5;
          const opacity = ax.z < -0.15 ? 0.55 : 1.0;
          return (
            <g key={ax.label} opacity={opacity}>
              <line
                x1={cx}
                y1={cy}
                x2={ex}
                y2={ey}
                stroke={ax.color}
                strokeWidth={2}
                strokeLinecap="round"
              />
              <circle cx={ex} cy={ey} r={2.4} fill={ax.color} />
              <text
                x={lx}
                y={ly}
                fill={ax.color}
                fontSize="11.5"
                fontWeight="700"
                fontFamily="monospace"
                textAnchor="middle"
              >
                {ax.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const Structure3DView: React.FC<Props> = ({
  scene,
  options,
  onChangeOptions,
  onReset,
}) => {
  const [hoveredAtom, setHoveredAtom] = useState<ExpandedAtom | null>(null);
  const [cameraCmd, setCameraCmd] = useState<CameraCommand | null>(null);
  const [showCell, setShowCell] = useState(true);
  const [showBonds, setShowBonds] = useState(true);
  const [axesScreen, setAxesScreen] = useState<AxisScreenVec[]>([
    { label: "a", color: "#f87171", x: 1, y: 0, z: 0 },
    { label: "b", color: "#4ade80", x: 0, y: -1, z: 0 },
    { label: "c", color: "#60a5fa", x: 0, y: 0, z: 1 },
  ]);

  const handleResetAll = () => {
    setShowCell(true);
    setShowBonds(true);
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
          <color attach="background" args={["#0b1017"]} />
          <ambientLight intensity={0.6} />
          <directionalLight position={[12, 18, 14]} intensity={1.1} />
          <directionalLight position={[-12, -10, -10]} intensity={0.4} />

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
              <Line key={idx} points={edge} color="#64748b" lineWidth={1.3} />
            ))}

          <CameraController
            command={cameraCmd}
            scene={scene}
            onAxesUpdate={setAxesScreen}
          />
        </Canvas>

        {/* Bottom-Right Live Crystallographic a, b, c Axis Reference */}
        <AxisReferenceOverlay axes={axesScreen} />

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
              <input
                key={axis}
                type="number"
                min={1}
                max={4}
                value={options.supercell[axis]}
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

        <div className="field">
          <label>
            Bond Distance Factor
            <span className="val">{options.bond_factor.toFixed(2)}×</span>
          </label>
          <input
            type="range"
            min={0.8}
            max={1.5}
            step={0.02}
            value={options.bond_factor}
            onChange={(e) =>
              onChangeOptions({ ...options, bond_factor: parseFloat(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            <span>Show Unit Cell</span>
            <input
              type="checkbox"
              checked={showCell}
              onChange={(e) => setShowCell(e.target.checked)}
            />
          </label>
          <label>
            <span>Show Bonds</span>
            <input
              type="checkbox"
              checked={showBonds}
              onChange={(e) => setShowBonds(e.target.checked)}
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
      </div>
    </div>
  );
};
