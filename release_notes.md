## CrysRust 1.0.0

Explore crystal structures in 3D, simulate powder XRD patterns and inspect single-crystal Laue spots in back-reflection or transmission geometry.

- Open multi-structure CIF files as separate entries and switch between structures in the sidebar.
- Keep anisotropic displacement parameters through CIF and CMTX export. Powder XRD and Laue use symmetry-transformed tensors.
- Choose English or 简体中文 in the Windows setup wizard or switch languages from the CrysRust menu.
- Open issue reports and support links in your default browser on Windows.
- Large-cell calculations report excessive reflection searches instead of silently dropping high-index reflections.

## 更新内容

CrysRust 1.0.0 支持查看三维晶体结构、模拟粉末 XRD 图谱，以及在背反射或透射模式下分析单晶 Laue 衍射斑点。

- 多结构 CIF 中的各个结构会分别列在侧栏，方便切换。
- CIF 和 CMTX 导出保留各向异性位移参数。粉末 XRD 和 Laue 模拟会考虑对称操作对位移张量的影响。
- Windows 安装向导支持简体中文和英文，安装后也可在左上角菜单中切换语言。
- 在 Windows 上可通过默认浏览器打开问题反馈和项目赞助页面。
- 大晶胞的反射搜索范围过大时会提示用户调整参数，避免漏掉高指数反射。

## Downloads / 下载

| Platform | File |
| --- | --- |
| Windows x64 | `x64-setup.exe` for bilingual setup, or `x64_en-US.msi` |
| macOS | `aarch64.dmg` for Apple Silicon or `x64.dmg` for Intel |
| Linux x86-64 | `.deb`, `.rpm`, or `.AppImage` |

Windows may warn about an unknown publisher and macOS may block the app. These builds lack Windows publisher signing and Apple notarization. CrysRust verifies in-app update signatures separately.

Windows 安装包尚未进行发布者签名，系统可能提示发布者未知。macOS 版本尚未通过 Apple 公证，系统可能阻止打开应用。CrysRust 会单独验证应用内更新包的数字签名。

## Scientific scope / 计算适用范围

Simulations report relative intensities. Exports save the selected structure and may omit metadata and uncertainties. Keep your original files. See the [numerical checks and limitations](https://github.com/1CoreBrain/crysrust/blob/v1.0.0/crates/crysrust-core/tests/README.md).

模拟结果为相对强度。导出时仅保存所选结构，部分元数据和测量不确定度可能丢失，请保留原始文件。
