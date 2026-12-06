# CrysRust

**CrysRust** is an open-source, cross-platform crystallography and diffraction desktop studio built with **Rust + Tauri v2** and **React + TypeScript + Three.js**.

## Core Features

1. **CIF & CMTX Parsing & Export**
   - Full **IUCr `.cif`** parser & exporter (unit cell, space-group H–M / Hall / IT number, explicit symmetry operations, fractional & Cartesian sites, occupancies, $U_{\text{iso}}/B_{\text{iso}}$, anisotropic $U_{ij}$).
   - **CrystalMaker Text (`.cmtx`)** parser & exporter (`TITL`, `NOTE`, `CELL`, `SPGR`, `SYMM`, `OSHF`, `ATOM`, `OCCU`, `UISO`/`UANI`/`BANI`, `BOND`/`BRNG`).
   - Embedded **564-entry IUCr 230 space-group table** (all Hall/H–M settings and origin choices such as `F d -3 m :2`).
   - Built-in sample structures: Silicon (Si), Halite (NaCl), $\alpha$-Quartz ($\text{SiO}_2$), Barium Titanate ($\text{BaTiO}_3$), and Gold (Au).
2. **3D Crystal Structure Visualization**
   - CPK atomic spheres, dual-color periodic bonds, 3D convex-hull coordination polyhedra, unit cell wireframe, supercells ($a \times b \times c$), and crystallographic view presets (`[100]`, `[010]`, `[001]`, `[111]`).
3. **Powder XRD Simulation**
   - Kinematic $|F_{hkl}|^2$ with International Tables (IT92) Cromer–Mann X-ray scattering factors, Debye–Waller damping, Lorentz–Polarization, March–Dollase preferred orientation, optional $K\alpha_1/K\alpha_2$ doublet, and Pseudo-Voigt / Gaussian / Lorentzian profiles with Caglioti FWHM.
   - Interactive $2\theta$, $d$-spacing, and $Q$ axis toggle + peak inspection table.
4. **Single-Crystal Laue Simulation**
   - White-beam Ewald sphere construction for flat-plate **Back-Reflection** and **Transmission** detectors.
   - Zone-axis `[u v w]` alignment, live Euler `Tilt X` / `Tilt Y` / `Spin Z`, collinear harmonic superposition $(nh, nk, nl)$, and interactive spot hover.

## Architecture

```text
crysrust/
├── crates/crysrust-core/   # Pure Rust crystallography & diffraction library (zero GUI deps)
├── src-tauri/              # Tauri v2 native desktop shell exposing crysrust-core commands
├── src/                    # React 18 + TypeScript + Three.js (@react-three/fiber) UI
└── .github/workflows/      # CI tests + automated Windows/macOS/Linux GitHub Releases
```

## Development

### Prerequisites
- [Rust](https://rustup.rs/) (stable)
- [Node.js](https://nodejs.org/) (v20+) and [pnpm](https://pnpm.io/)
- Platform Tauri v2 prerequisites (see [Tauri Prerequisites](https://v2.tauri.app/start/prerequisites/))

### Run Tests & Dev Mode

```bash
# Run pure-Rust crystallography unit tests
cargo test -p crysrust-core

# Install frontend dependencies
pnpm install

# Launch the native desktop app in dev mode
pnpm tauri dev

# Build native release installer (.exe/.msi, .dmg, .AppImage/.deb)
pnpm tauri build
```

## Creating a Release

Push a version tag (e.g., `v0.1.0`) to trigger `.github/workflows/release.yml`, which builds and attaches native installers for Windows, macOS, and Linux via `tauri-apps/tauri-action`.

## License

MIT — see [LICENSE](LICENSE).
