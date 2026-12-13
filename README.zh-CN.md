# CrysRust

[English](README.md) · **简体中文**

**CrysRust** 是一款开源、跨平台的晶体学与衍射模拟桌面软件。你可以用它查看晶体的三维结构、模拟粉末 XRD 图谱和单晶 Laue 衍射斑点。软件采用 **Rust + Tauri v2** 和 **React + TypeScript + Three.js** 开发。

## 下载与安装

请从 [GitHub 最新版本](https://github.com/1CoreBrain/crysrust/releases/latest) 下载安装包。Windows x64 用户可选择 `.exe`，macOS 用户请根据芯片选择 Apple Silicon（`aarch64`）或 Intel（`x64`）的 `.dmg`。Linux x86-64 用户可选择 `.AppImage`、`.deb` 或 `.rpm`。

Windows 安装包尚未进行发布者签名，系统可能提示发布者未知。macOS 版本尚未通过 Apple 公证，系统可能阻止打开应用。CrysRust 会单独验证应用内更新包的数字签名。

运行 Windows `.exe` 安装程序时，可以选择 **English** 或 **简体中文**。CrysRust 首次启动时会使用所选语言。更新或重新安装时，软件会保留已保存的界面语言设置。

单击左上角的 CrysRust 图标，选择 **Language → 简体中文** 即可切换到中文界面。设置立即生效，下次启动时会保留你的选择。若要切回英文，选择 **语言 → English**。

https://github.com/user-attachments/assets/c5691df6-5393-40cf-b611-22dc7f864058

## 核心功能

### CIF 与 CMTX 文件导入和导出

- 多结构 CIF 中的各个结构会分别列在侧栏，默认选中第一个。只包含文献信息的数据块会跳过。导出时仅保存当前选中的结构，原文件中的部分元数据和测量不确定度不会保留。
- CIF 和 CMTX 均可保留各向异性位移张量。粉末 XRD 和 Laue 模拟会对各个对称等价位点的张量进行相应变换，没有张量时使用各向同性位移参数。模拟基于运动学模型，强度为相对值。详见[参考计算与数值容差](crates/crysrust-core/tests/README.md)。

- 支持 **IUCr CIF（`.cif`）** 格式，可处理晶胞参数、空间群（H–M 符号、Hall 符号或 IT 编号）、显式对称操作、原子的分数坐标与笛卡尔坐标、占位率、各向同性位移参数 $U_{\text{iso}}/B_{\text{iso}}$ 和各向异性位移参数 $U_{ij}$。
- 支持 **CMTX（`.cmtx`）** 纯文本结构文件，可处理 `TITL`、`NOTE`、`CELL`、`SPGR`、`SYMM`、`OSHF`、`ATOM`、`OCCU`、`UISO`、`UANI`、`BANI`、`BOND` 和 `BRNG` 等记录。
- 内置 **IUCr 230 个空间群的 564 条记录**，涵盖不同的晶轴设置和原点选择，例如 `F d -3 m :2`。
- 内置五种示例结构，包括硅（Si）、石盐（NaCl）、α-石英（SiO₂）、钛酸钡（BaTiO₃）和金（Au）。

### 3D 晶体结构

- 以 CPK 原子球、双色化学键和晶胞线框显示晶体结构，支持跨周期边界的成键，并通过三维凸包构建配位多面体。
- 可沿三个晶轴扩展超晶胞（$a \times b \times c$），也可选择 `[100]`、`[010]`、`[001]` 或 `[111]` 等预设观察方向。

### 粉末 XRD 模拟

- 基于运动学衍射理论计算结构因子模平方 $|F_{hkl}|^2$，采用《国际晶体学表》（IT92）中的 Cromer–Mann X 射线散射因子，并考虑 Debye–Waller 衰减、洛伦兹–偏振因子和 March–Dollase 择优取向修正。
- 可选择是否计入 $K\alpha_1/K\alpha_2$ 双线。支持 Pseudo-Voigt、高斯和洛伦兹峰形，使用 Caglioti 公式计算半高全宽（FWHM）。
- 横轴可在衍射角 $2\theta$、晶面间距 $d$ 和散射矢量模长 $Q$ 之间切换。通过衍射峰表可查看各峰的晶面指数、峰位、相对强度和多重性。

### 单晶 Laue 模拟

- 采用白光 X 射线的 Ewald 球几何构造，模拟平面探测器在**背反射**和**透射**两种模式下记录的衍射图样。
- 可沿晶带轴 `[u v w]` 对准晶体，实时调整绕 X、Y 轴的倾转角和绕 Z 轴的旋转角。在衍射图上滚动鼠标滚轮，可调整样品到探测器的距离。
- 支持共线高阶反射 $(nh, nk, nl)$ 的叠加。将鼠标悬停在斑点上即可查看晶面指数、波长和强度等信息。

## 计算验证与适用范围

进行定量比较前，请核对特殊位置附近的坐标精度、占位率和位移参数约束。不同软件对对称等价位点的合并方式可能影响计算强度。建议保留原始文件以便核查。

## 项目结构

```text
crysrust/
├── crates/crysrust-core/   # 纯 Rust 晶体学与衍射计算库，无图形界面依赖
├── src-tauri/              # Tauri v2 原生桌面应用层，向前端提供 crysrust-core 命令
├── src/                    # React 18 + TypeScript + Three.js (@react-three/fiber) 用户界面
│   └── i18n/               # 语言切换逻辑和中英文翻译词典
└── .github/workflows/      # 持续集成测试及 Windows、macOS 和 Linux 版本的自动发布
```

## 本地开发

### 环境要求

- [Rust](https://rustup.rs/) 稳定版
- [Node.js](https://nodejs.org/) 20 或更高版本，以及 [pnpm](https://pnpm.io/)
- 按照 [Tauri v2 环境准备指南](https://v2.tauri.app/start/prerequisites/) 安装当前操作系统所需的依赖

### 测试、运行与构建

在项目根目录下执行以下命令。

```bash
# 运行 Rust 晶体学计算库的单元测试
cargo test -p crysrust-core

# 安装前端依赖
pnpm install

# 以开发模式启动桌面应用
pnpm tauri dev

# 构建当前平台的安装包（.exe/.msi、.dmg 或 .AppImage/.deb）
pnpm tauri build
```

## 许可证

本项目采用 MIT 许可证，详见 [LICENSE](LICENSE)。
