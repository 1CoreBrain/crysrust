**Choose a language for downloads and release notes.**

**请选择语言，查看下载链接和更新说明。**

<details>
<summary><strong>English</strong> · Downloads and release notes</summary>

### Download CrysRust 1.0.0

| Platform | Installer |
| --- | --- |
| Windows x64 | [Setup wizard](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_x64-setup.exe) (English or Simplified Chinese) · [MSI](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_x64_en-US.msi) (English) |
| macOS | [Apple Silicon](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_aarch64.dmg) · [Intel](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_x64.dmg) |
| Linux x86-64 | [AppImage](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_amd64.AppImage) · [DEB](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_amd64.deb) · [RPM](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust-1.0.0-1.x86_64.rpm) |

The Windows setup wizard lets you choose the language for first launch. To switch later, click the CrysRust logo and choose **Language**. Upgrades keep your preference.

Windows may warn about an unknown publisher and macOS may block the app. These builds lack Windows publisher signing and Apple notarization. CrysRust verifies in-app update signatures separately.

### What's new

Explore crystal structures in 3D, simulate powder XRD patterns and inspect single-crystal Laue spots in back-reflection or transmission geometry.

- Switch between structures in a multi-block CIF using the sidebar. Export saves the selected structure.
- Preserve anisotropic displacement parameters in CIF and CMTX exports. XRD and Laue simulations transform the tensors for symmetry-equivalent sites.
- Get a warning when a large unit cell requires too many reflections to search. Earlier versions could omit high-index reflections silently.
- Open issue reports and support links in your default Windows browser.

**Scientific scope**

Simulations give relative intensities. Exports may omit metadata and measurement uncertainties. Keep your original files. See the [numerical checks and limitations](https://github.com/1CoreBrain/crysrust/blob/v1.0.0/crates/crysrust-core/tests/README.md).

[English user guide](https://github.com/1CoreBrain/crysrust/blob/v1.0.0/README.md)

</details>

<details>
<summary><strong>简体中文</strong> · 下载与更新说明</summary>

### 下载 CrysRust 1.0.0

| 操作系统 | 安装包 |
| --- | --- |
| Windows x64 | [安装向导](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_x64-setup.exe)（支持简体中文和英文）· [MSI](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_x64_en-US.msi)（英文） |
| macOS | [Apple 芯片](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_aarch64.dmg) · [Intel 芯片](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_x64.dmg) |
| Linux x86-64 | [AppImage](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_amd64.AppImage) · [DEB](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust_1.0.0_amd64.deb) · [RPM](https://github.com/1CoreBrain/crysrust/releases/download/v1.0.0/CrysRust-1.0.0-1.x86_64.rpm) |

在 Windows 安装向导中选择 **简体中文**，首次启动时即可使用中文界面。安装后也可单击左上角的 CrysRust 图标，选择 **Language → 简体中文**。升级时会保留已保存的语言设置。

Windows 安装包尚未进行发布者签名，系统可能提示发布者未知。macOS 版本尚未通过 Apple 公证，系统可能阻止打开应用。CrysRust 会单独验证应用内更新包的数字签名。

### 更新内容

CrysRust 支持查看三维晶体结构、模拟粉末 XRD 图谱，以及在背反射或透射模式下分析单晶 Laue 衍射斑点。

- 打开包含多个结构的 CIF 文件后，可在侧栏切换结构。导出时仅保存所选结构。
- CIF 和 CMTX 导出均保留各向异性位移参数。XRD 和 Laue 模拟会对各个对称等价位点的位移张量进行相应变换。
- 大晶胞的反射搜索范围过大时，软件会提示用户调整参数，避免漏掉高指数反射。
- 在 Windows 上可通过默认浏览器打开问题反馈和项目赞助页面。

**计算适用范围**

模拟结果为相对强度。导出文件可能缺少部分元数据和测量不确定度，请保留原始文件。详见[数值验证与适用范围（英文）](https://github.com/1CoreBrain/crysrust/blob/v1.0.0/crates/crysrust-core/tests/README.md)。

[简体中文使用说明](https://github.com/1CoreBrain/crysrust/blob/v1.0.0/README.zh-CN.md)

</details>
