import type { Language } from "./index";
import type { SampleInfo } from "../types/crystal";

// Use the original Rust values for English and for all user-supplied structures.
const chineseSamples: Record<string, Pick<SampleInfo, "name" | "description"> & { title: string }> = {
  silicon: {
    name: "硅 (Si)",
    title: "硅（金刚石型结构）",
    description: "金刚石型立方结构，F d -3 m :2 (a = 5.4309 Å)",
  },
  halite: {
    name: "石盐 (NaCl)",
    title: "石盐 (NaCl)",
    description: "岩盐型立方结构，F m -3 m (a = 5.6402 Å)",
  },
  quartz: {
    name: "α-石英 (SiO2)",
    title: "α-石英 (SiO2)",
    description: "三方晶系，SiO4 四面体，P 32 2 1",
  },
  batio3: {
    name: "钛酸钡 (BaTiO3)",
    title: "钛酸钡 (BaTiO3)",
    description: "四方钙钛矿结构，P 4 m m，TiO6 八面体",
  },
  gold: {
    name: "金 (Au)",
    title: "金（面心立方）",
    description: "面心立方金属，F m -3 m (a = 4.0782 Å)",
  },
};

export function sampleText(language: Language, id: string) {
  return language === "zh-CN" ? chineseSamples[id] : undefined;
}

// Match errors at the display boundary. Keep file paths, IDs and OS diagnostics intact.
const errors = new Map([
  ["Singular unit cell matrix", "晶胞矩阵不可逆"],
  ["Unit cell lengths must be positive", "晶胞边长必须大于零"],
  ["Invalid gamma angle", "晶胞夹角 γ 无效"],
  ["Degenerate unit cell volume", "晶胞体积异常，请检查晶胞参数"],
  ["Too many reflections. Increase the minimum d-spacing or wavelength.", "反射数过多，请增大最小晶面间距或波长。"],
  ["Invalid Laue wavelength range", "Laue 波长范围无效"],
  ["Detector dimensions must be positive", "探测器尺寸必须大于零"],
  ["Wavelength must be positive", "波长必须大于零"],
  ["Invalid 2-theta range or step", "2θ 范围或步长无效"],
  ["Missing _cell_length_a in CIF", "CIF 文件缺少 _cell_length_a"],
  ["No atomic sites found in CIF", "CIF 文件中未找到原子位点"],
  ["XML file. Export the structure as CIF or CMTX first.", "这是 XML 文件，请先将晶体结构导出为 CIF 或 CMTX。"],
  ["Powder data without atom coordinates. Open the structure CIF.", "此粉末衍射文件没有原子坐标，请打开包含晶体结构的 CIF 文件。"],
  ["Modulated structures require superspace symmetry. Supply a separate 3D average structure.", "调制结构需要超空间对称性。请另行提供三维平均结构。"],
  ["Missing CELL card in CMTX file", "CMTX 文件缺少 CELL 记录"],
  ["No ATOM entries found in CMTX file", "CMTX 文件中未找到 ATOM 记录"],
  ["Unable to detect CIF or CMTX format from input", "无法识别 CIF 或 CMTX 格式"],
  ["Unsupported external URL", "不支持此外部链接"],
  ["Windows could not open the default browser.", "Windows 无法打开默认浏览器。"],
  ["Failed to fetch", "网络请求失败，请检查网络连接。"],
]);

const prefixes = new Map([
  ["Parse error: ", "解析错误："],
  ["Invalid crystallographic parameter: ", "晶体学参数无效："],
  ["Simulation error: ", "模拟错误："],
  ["Unknown space group: ", "未知空间群："],
  ["Invalid symmetry operation triplet: ", "对称操作三元组无效："],
  ["Incomplete displacement tensor for ", "位移张量不完整，原子位点为 "],
  ["Duplicate displacement tensor for ", "位移张量重复，原子位点为 "],
  ["Unmatched displacement tensor for ", "位移张量找不到对应的原子位点 "],
  ["Incomplete CIF loop near ", "CIF 循环数据不完整，请检查 "],
  ["Invalid atomic coordinates in row ", "原子坐标无效，行号为 "],
  ["Duplicate atom label ", "原子位点标签重复 "],
  ["Invalid mixed atom type ", "混合原子类型无效 "],
  ["Invalid UANI card: ", "UANI 数据无效："],
  ["Invalid BANI card: ", "BANI 数据无效："],
  ["Missing value for ", "缺少数据项的值 "],
  ["Invalid numerator in ", "分子无效："],
  ["Invalid denominator in ", "分母无效："],
  ["Zero denominator in ", "分母为零："],
  ["Invalid number ", "数值无效："],
  ["Unknown built-in sample ", "未知内置示例："],
  ["Unsupported export format ", "不支持的导出格式："],
  ["Failed to read ", "无法读取文件 "],
  ["GitHub API responded with HTTP ", "GitHub API 返回 HTTP "],
]);

export function localizeError(language: Language, message: string): string {
  if (language === "en") return message;
  const fileType = message.match(/^Unsupported file type '([^']*)'\./);
  if (fileType) return `不支持的文件类型“${fileType[1]}”。请拖入 .cif、.mcif 或 .cmtx 文件。`;
  const block = message.match(/^Parse error: (data_\S+): (.+)$/);
  if (block) return `${block[1]}：${localizeError(language, block[2])}`;
  let detail = message;
  let title = "";
  for (const [prefix, translated] of prefixes) {
    if (detail.startsWith(prefix)) {
      title += translated;
      detail = detail.slice(prefix.length);
    }
  }
  return title + (errors.get(detail) ?? detail);
}
