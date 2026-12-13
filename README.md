# CrysRust

**English** · [简体中文](README.zh-CN.md)

**CrysRust** is an open-source, cross-platform crystallography and diffraction desktop studio built with **Rust + Tauri v2** and **React + TypeScript + Three.js**.

## Download and install

Download the [latest release](https://github.com/1CoreBrain/crysrust/releases/latest). Choose the Windows x64 setup `.exe`, the macOS `.dmg` for Apple Silicon (`aarch64`) or Intel (`x64`), or a Linux x86-64 `.AppImage`, `.deb` or `.rpm`.

Windows may show an unknown publisher warning and macOS may block the app because the builds lack Windows publisher signing and macOS notarization. CrysRust verifies in-app updates separately using digital signatures.

The Windows `.exe` installer lets you choose **English** or **简体中文**. CrysRust uses that language on first launch. Updates and reinstalls keep your saved app language.

To switch languages in the app, click the CrysRust logo in the upper left and choose **Language → English** or **简体中文**. The change takes effect immediately and is saved for future sessions.

https://github.com/user-attachments/assets/c5691df6-5393-40cf-b611-22dc7f864058

## Core Features

1. **CIF & CMTX Parsing & Export**
   - **IUCr `.cif`** import and export (unit cell, space-group H–M / Hall / IT number, explicit symmetry operations, fractional & Cartesian sites, occupancies, $U_{\text{iso}}/B_{\text{iso}}$, anisotropic $U_{ij}$).
   - **CMTX (`.cmtx`)** plain-text structure parser & exporter (`TITL`, `NOTE`, `CELL`, `SPGR`, `SYMM`, `OSHF`, `ATOM`, `OCCU`, `UISO`/`UANI`/`BANI`, `BOND`/`BRNG`).
   - Each structural CIF data block appears separately in the sidebar. The first is selected automatically. Export saves only the selected structure. Blocks containing publication metadata alone are skipped.
   - Both formats preserve anisotropic displacement tensors. XRD and Laue use the tensor for each symmetry copy, falling back to isotropic damping when the tensor is absent.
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

## Scientific checks and limits

See [reference calculations and numerical tolerances](crates/crysrust-core/tests/README.md). Calculations use a kinematic model and relative intensities. CIF and CMTX exports describe the selected structure and do not preserve every source field or uncertainty.

For quantitative comparisons, check rounded coordinates near special positions, site occupancies and displacement constraints. Differences in how programs merge symmetry-equivalent sites can affect calculated intensities. Keep the original file for reference.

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

## License

MIT — see [LICENSE](LICENSE).
