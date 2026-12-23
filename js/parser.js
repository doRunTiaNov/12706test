/* =========================================================
 * parser.js — 型号规格解析
 * 支持：YJV 0.6/1 3×25+1×16 / YJV22-0.6/1-4×120 / 3×(1×240)
 *       YJQ22 0.6/1 3×240（铅套）/ YJV-T16 0.6/1 3×240（同心导体）等
 * ========================================================= */

window.GBT = window.GBT || {};

GBT.parseSpec = function (rawInput) {
  if (!rawInput || !rawInput.trim()) {
    return { ok: false, error: "请输入电缆型号规格。" };
  }

  let raw = String(rawInput).trim();
  // 全角 → 半角，统一符号
  let s = raw
    .replace(/[×✕✖*xX]/g, "x")
    .replace(/[＋]/g, "+")
    .replace(/[（）]/g, m => (m === "（" ? "(" : ")"))
    .replace(/[／]/g, "/")
    .replace(/[－—_]/g, "-")
    .replace(/[，,]/g, " ")
    .replace(/kv/gi, " ")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();

  const warnings = [];

  /* ---------- 1. 解析电压等级 U0/U ---------- */
  let voltage = null;
  const vMatch = s.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
  if (vMatch) {
    const u0 = parseFloat(vMatch[1]);
    const u = parseFloat(vMatch[2]);
    voltage = GBT.VOLTAGES.find(v => {
      const [a, b] = v.u.split("/").map(parseFloat);
      return Math.abs(a - u0) < 1e-6 && Math.abs(b - u) < 1e-6;
    }) || null;
    if (!voltage) {
      return {
        ok: false,
        error: `不支持的电压等级「${vMatch[0]}」。GB/T 12706-2020 覆盖：0.6/1、1.8/3、3.6/6、6/10、8.7/15、12/20、18/30、21/35、26/35 kV。`
      };
    }
    s = s.replace(vMatch[0], " ");
  } else {
    return {
      ok: false,
      error: "未识别到电压等级 U₀/U，请在型号中加入如 0.6/1、8.7/15、26/35 等。"
    };
  }

  /* ---------- 2. 解析芯数 × 截面 ---------- */
  const cores = [];

  // 支持 3×(1×240) 形式
  s = s.replace(/(\d+)\s*x\s*\(\s*(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*\)/gi, (m, a, b, c) => {
    cores.push({ count: parseInt(a, 10) * parseInt(b, 10), section: parseFloat(c) });
    return " ";
  });

  // 常规 3×25 / 1×16
  const coreRe = /(\d+)\s*x\s*(\d+(?:\.\d+)?)/gi;
  let m;
  while ((m = coreRe.exec(s)) !== null) {
    cores.push({ count: parseInt(m[1], 10), section: parseFloat(m[2]) });
  }
  s = s.replace(coreRe, " ");

  if (!cores.length) {
    return { ok: false, error: "未识别到芯数×截面，请使用如 3×25、4×120、1×400 的写法。" };
  }

  // 截面校验
  for (const c of cores) {
    if (!GBT.CONDUCTOR[c.section]) {
      return {
        ok: false,
        error: `导体标称截面 ${c.section} mm² 不在 GB/T 12706-2020 常用规格中（1.5 ~ 1000 mm²）。`
      };
    }
  }
  const totalCores = cores.reduce((a, c) => a + c.count, 0);
  if (cores.some(c => !(c.count >= 1))) {
    return { ok: false, error: "芯数必须为大于 0 的整数，请检查输入的“芯数×截面”写法。" };
  }
  if (totalCores > 5) {
    return { ok: false, error: `芯数 ${totalCores} 超出 GB/T 12706-2020 范围（1 ~ 5 芯）。` };
  }
  if (cores.some(c => c.count > 5)) {
    return { ok: false, error: "单组芯数超过 5 芯，超出 GB/T 12706-2020 范围。" };
  }

  /* ---------- 3. 解析型号代号 ---------- */
  let modelStr = s.replace(/[-\s]+/g, "").trim();
  if (!modelStr) {
    return { ok: false, error: "未识别到电缆型号，请在电压与截面之前加入型号（如 YJV、YJV22、VV）。" };
  }
  const model = GBT.parseModel(modelStr);
  if (model.warnings && model.warnings.length) {
    warnings.push(...model.warnings);
  }

  // 同心导体标称截面校验（表 A.3）
  if (model.concentric && model.concentricSection != null) {
    if (!(model.concentricSection > 0) || GBT.CONCENTRIC_SECTIONS.indexOf(model.concentricSection) < 0) {
      return {
        ok: false,
        error: `同心导体标称截面 ${model.concentricSection} mm² 未在附录 A 表 A.3 范围内，可写：${GBT.CONCENTRIC_SECTIONS.join("、")} mm²（如 -T16）；不写截面时按主芯截面一半自动取值。`
      };
    }
  }

  return {
    ok: true,
    raw,
    modelStr: modelStr,
    voltage,
    cores,
    totalCores,
    maxSection: Math.max(...cores.map(c => c.section)),
    model,
    warnings
  };
};

/* ---------------------------------------------------------
 * 型号代码解析
 * 前缀（特性）+ 绝缘 + 导体 + 护套 + 铠装/外护层
 * --------------------------------------------------------- */
GBT.PREFIX_TABLE = [
  { code: "WDZN",  desc: "低烟无卤阻燃耐火" },
  { code: "WDZ",   desc: "低烟无卤阻燃" },
  { code: "ZAN",   desc: "阻燃 A 类耐火" },
  { code: "ZBN",   desc: "阻燃 B 类耐火" },
  { code: "ZCN",   desc: "阻燃 C 类耐火" },
  { code: "ZA",    desc: "阻燃 A 类" },
  { code: "ZB",    desc: "阻燃 B 类" },
  { code: "ZC",    desc: "阻燃 C 类" },
  { code: "ZR",    desc: "阻燃（旧代号）" },
  { code: "NH",    desc: "耐火" },
  { code: "FS",    desc: "其他特性代号（按厂家命名，如防鼠防蚁、防水树等）" },
  { code: "N",     desc: "耐火（简化代号）" },
  { code: "D",     desc: "低烟无卤（简化代号）" }
];

GBT.parseModel = function (modelStr) {
  const out = {
    raw: modelStr,
    prefixes: [],
    insulation: null,   // "XLPE" | "PVC" | "PE"
    conductor: null,    // "Cu" | "Al"
    sheath: null,       // "PVC" | "PE" | "LEAD"
    armor: null,        // null | "钢带" | "钢丝"
    outerSheath: null,  // "PVC" | "PE"
    armorCode: null,
    concentric: false,        // 是否带同心导体（型号后缀 T / T16）
    concentricSection: null,  // 同心导体标称截面 mm²（未写则为 null）
    warnings: []
  };

  let s = modelStr;

  // 0) 同心导体后缀：T / T16 / T(16)（写在型号末尾，如 YJV-T、YJQ22-T16）
  const tMatch = s.match(/T(?:\((\d+)\)|(\d+))?$/);
  if (tMatch) {
    out.concentric = true;
    const num = tMatch[1] || tMatch[2];
    if (num) out.concentricSection = parseFloat(num);
    s = s.slice(0, tMatch.index);
  }

  // 1) 特性前缀
  for (const p of GBT.PREFIX_TABLE) {
    if (s.startsWith(p.code)) {
      out.prefixes.push({ code: p.code, desc: p.desc });
      s = s.slice(p.code.length).replace(/^-+/, "");
      break;
    }
  }

  // 2) 绝缘
  if (s.startsWith("YJ")) {
    out.insulation = "XLPE";
    s = s.slice(2);
  } else if (s.startsWith("V")) {
    out.insulation = "PVC";
    s = s.slice(1);
  } else if (s.startsWith("Y")) {
    out.insulation = "PE";
    s = s.slice(1);
  } else {
    out.warnings.push(`未能识别型号「${modelStr}」的绝缘代号，按交联聚乙烯（XLPE）处理。`);
    out.insulation = "XLPE";
  }

  // 3) 导体
  if (s.startsWith("L")) {
    out.conductor = "Al";
    s = s.slice(1);
  } else {
    out.conductor = "Cu";
  }

  // 4) 护套
  if (s.startsWith("V")) {
    out.sheath = "PVC";
    s = s.slice(1);
  } else if (s.startsWith("Y")) {
    out.sheath = "PE";
    s = s.slice(1);
  } else if (s.startsWith("E")) {
    out.sheath = "PE";
    s = s.slice(1);
  } else if (s.startsWith("Q")) {
    out.sheath = "LEAD";
    s = s.slice(1);
  } else {
    out.sheath = "PVC";
    if (s.length > 0 && !/^[0-9]/.test(s)) {
      out.warnings.push(`型号「${modelStr}」的护套代号未识别，按聚氯乙烯（PVC）处理。`);
    }
  }

  // 5) 铠装与外护层（数字）
  const numMatch = s.match(/\d+/);
  if (numMatch) {
    const code = numMatch[0];
    out.armorCode = code;
    const first = code[0];
    const second = code[1];
    if (first === "2") out.armor = "钢带";
    else if (first === "3") out.armor = "钢丝";       // 细钢丝
    else if (first === "4") out.armor = "钢丝";       // 粗钢丝
    else {
      out.warnings.push(`铠装代号「${code}」未识别，按无铠装处理。`);
    }
    if (second === "3") out.outerSheath = "PE";
    else if (second === "2") out.outerSheath = "PVC";
    else if (!second) out.outerSheath = "PVC";
    else out.warnings.push(`外护层代号「${code}」未识别，按 PVC 外护套处理。`);
  }

  return out;
};
