/* =========================================================
 * calc.js — 假定值计算（GB/T 12706-2020 附录 A）
 * 输入：parseSpec 的解析结果 + 可调参数
 * 输出：逐步计算过程与结果
 * ========================================================= */

window.GBT = window.GBT || {};

GBT.round = function (v, n) {
  const p = Math.pow(10, n || 1);
  return Math.round(v * p) / p;
};

GBT.lookupInsulation = function (list, section) {
  if (!list || !list.length) return null;
  for (const item of list) {
    if (section <= item.max) return item;
  }
  return list[list.length - 1];
};

GBT.calc = function (parsed, overrides) {
  const o = overrides || {};
  const voltage = parsed.voltage;
  const part = voltage.part;
  const partData = GBT["PART" + part];
  const model = parsed.model;
  const cores = parsed.cores;
  const totalCores = parsed.totalCores;
  const maxSection = parsed.maxSection;
  const warnings = [...(parsed.warnings || [])];

  /* ---------- 绝缘类型 / 厚度 ---------- */
  let insType = model.insulation;
  let insTables = partData.insulation && partData.insulation[insType];

  if (!insTables) {
    if (insType === "PVC" && part >= 2) {
      return {
        ok: false,
        error: `GB/T 12706.${part}-2020 覆盖的 6 kV 及以上电缆仅采用交联聚乙烯（XLPE）绝缘，「${parsed.modelStr}」的 PVC 绝缘不适用于 ${voltage.u} kV。`
      };
    }
    if (insType === "PE") {
      insType = "XLPE";
      warnings.push("聚乙烯（PE）绝缘未在本计算器中单列，按交联聚乙烯（XLPE）绝缘厚度处理。");
      insTables = partData.insulation["XLPE"];
    }
  }

  const insEntry = GBT.lookupInsulation(insTables[voltage.u], maxSection);
  if (!insEntry) {
    return { ok: false, error: `未找到 ${voltage.u} kV / ${insType} / ${maxSection} mm² 的绝缘厚度数据。` };
  }
  const insT = o.insulation != null ? o.insulation : insEntry.t;

  /* ---------- 屏蔽 ---------- */
  const needScreen = partData.screenRequired(voltage.u);
  const screenCfg = partData.screen || { conductor: 0, insulation: 0, metal: 0 };
  const tCondScreen = needScreen ? (o.screenConductor != null ? o.screenConductor : screenCfg.conductor) : 0;
  const tInsScreen = needScreen ? (o.screenInsulation != null ? o.screenInsulation : screenCfg.insulation) : 0;
  const tMetalScreen = needScreen ? (o.screenMetal != null ? o.screenMetal : screenCfg.metal) : 0;

  /* ---------- 铠装 / 铅套 / 同心导体 标志 ---------- */
  const single = totalCores === 1;
  const armorType = model.armor;            // "钢带" | "钢丝" | null
  const armored = !!armorType;
  const leadSheathed = model.sheath === "LEAD";
  const hasOuterSheath = true;   // 13.1：所有电缆均应具有外护套

  /* ---------- 同心导体（第 10 章 / 表 A.3） ---------- */
  let conc = null;
  if (model.concentric) {
    const sec = model.concentricSection != null ? model.concentricSection : GBT.defaultConcentric(maxSection);
    if (model.concentricSection == null) {
      warnings.push(`未指定同心导体标称截面，按主芯截面一半取 ${sec} mm²（可在型号后写 -T${sec} 指定）。`);
    }
    conc = {
      section: sec,
      increase: GBT.screenIncrease(sec),
      weight: GBT.concentricWeight(sec),
      single: single
    };
  }

  /* ---------- 逐组导体/线芯直径（不等截面时各组按自身截面查绝缘标称厚度） ---------- */
  const groups = cores.map(c => {
    const entry = GBT.lookupInsulation(insTables[voltage.u], c.section) || insEntry;
    const tInsI = (c.section === maxSection && o.insulation != null) ? o.insulation : entry.t;
    const dL = GBT.CONDUCTOR[c.section].dL;
    let d = dL;
    if (tCondScreen > 0) d += 2 * tCondScreen;
    if (tInsI > 0) d += 2 * tInsI;
    if (tInsScreen > 0) d += 2 * tInsScreen;
    if (tMetalScreen > 0) d += 2 * tMetalScreen;
    if (single && conc) d += conc.increase;   // 单芯：同心导体包覆在绝缘上
    return {
      count: c.count,
      section: c.section,
      dL,
      insT: tInsI,
      insLabel: entry.label,
      coreDiameter: d,
      conductorWeight: c.count * c.section * (model.conductor === "Al" ? 0.00270 : 0.00889)
    };
  });

  // 按截面从大到小编号：D_c1（主芯）、D_c2（副芯）……
  const orderedGroups = groups.slice().sort((a, b) => b.section - a.section);
  orderedGroups.forEach((g, i) => { g.coreTag = "D_c" + (i + 1); });
  const mainCore = orderedGroups[0];
  const subGroups = orderedGroups.slice(1);
  const multiSection = subGroups.length > 0;
  const k = GBT.LAY_COEF[totalCores] || 1;

  /* ---------- 缆芯（成缆）假定直径 ---------- */
  // 等截面：D_f = k · D_c；不等截面：D_f = k · (Σ n_i · D_ci) / N（按芯数加权）
  const weightedCore = groups.reduce((a, g) => a + g.count * g.coreDiameter, 0) / totalCores;
  // 附录 B：直径均修约到一位小数
  const laidDiameter = GBT.round(single ? mainCore.coreDiameter : k * weightedCore, 1);

  /* ---------- 逐层直径推进 + 计算步骤 ---------- */
  const steps = [];
  const layers = [];
  let dia = mainCore.dL;

  steps.push({
    name: "导体假定直径 dL",
    expr: "dL = 1.13 × √S",
    formula: `dL = 1.13 × √${maxSection}`,
    value: mainCore.dL,
    note: (model.conductor === "Al" ? "铝导体" : "铜导体") + `，S = ${maxSection} mm²，初始直径 ${GBT.round(dia, 2)} mm`
  });
  layers.push({ name: "导体", thickness: null, diameter: dia, note: `${model.conductor === "Al" ? "铝" : "铜"} ${maxSection} mm²` });

  if (tCondScreen > 0) {
    dia += 2 * tCondScreen;
    steps.push({ name: "导体屏蔽厚度", expr: "D = dL + 2t_导屏", formula: `${GBT.round(dia - 2 * tCondScreen, 2)} + 2 × ${tCondScreen} = ${GBT.round(dia, 2)}`, value: tCondScreen, note: `导体屏蔽后假定直径 ${GBT.round(dia, 2)} mm` });
    layers.push({ name: "导体屏蔽", thickness: tCondScreen, diameter: dia, note: "半导电层（假定厚度）" });
  }
  if (insT > 0) {
    dia += 2 * insT;
    steps.push({
      name: "绝缘标称厚度 t",
      expr: "D = D_前 + 2t（t 按附录 A 表查取）",
      formula: `${voltage.u} kV · ${insType} · ${insEntry.label} mm² → t = ${insT}；${GBT.round(dia - 2 * insT, 2)} + 2 × ${insT} = ${GBT.round(dia, 2)}`,
      value: insT,
      note: `最薄点 ≥ ${GBT.round(GBT.minInsulation(insT), 2)} mm；绝缘后假定直径 ${GBT.round(dia, 2)} mm`
    });
    layers.push({ name: "绝缘", thickness: insT, diameter: dia, note: `${insType}，最薄点 ≥ ${GBT.round(GBT.minInsulation(insT), 2)} mm` });
  }
  if (tInsScreen > 0) {
    dia += 2 * tInsScreen;
    steps.push({ name: "绝缘屏蔽厚度", expr: "D = D_前 + 2t_绝屏", formula: `${GBT.round(dia - 2 * tInsScreen, 2)} + 2 × ${tInsScreen} = ${GBT.round(dia, 2)}`, value: tInsScreen, note: `绝缘屏蔽后假定直径 ${GBT.round(dia, 2)} mm` });
    layers.push({ name: "绝缘屏蔽", thickness: tInsScreen, diameter: dia, note: "半导电层（假定厚度）" });
  }
  if (tMetalScreen > 0) {
    dia += 2 * tMetalScreen;
    steps.push({ name: "金属屏蔽厚度", expr: "D = D_前 + 2t_金屏", formula: `${GBT.round(dia - 2 * tMetalScreen, 2)} + 2 × ${tMetalScreen} = ${GBT.round(dia, 2)}`, value: tMetalScreen, note: `金属屏蔽后假定直径 ${GBT.round(dia, 2)} mm` });
    layers.push({ name: "金属屏蔽", thickness: tMetalScreen, diameter: dia, note: "铜带 / 铜丝屏蔽（假定厚度）" });
  }

  const cumParts = [
    mainCore.dL,
    tCondScreen > 0 ? 2 * tCondScreen : null,
    insT > 0 ? 2 * insT : null,
    tInsScreen > 0 ? 2 * tInsScreen : null,
    tMetalScreen > 0 ? 2 * tMetalScreen : null
  ].filter(x => x != null);

  if (single && conc) {
    dia += conc.increase;
    cumParts.push(conc.increase);
    steps.push({
      name: `同心导体（${conc.section} mm²）`,
      expr: "表 A.3：D = D_前 + A（A 按标称截面查表）",
      formula: `查表 A.3 → +${conc.increase} mm`,
      value: conc.increase,
      note: `单芯：包覆在绝缘上；同心导体后假定直径 ${GBT.round(dia, 2)} mm；铜重 ≈ ${conc.weight.toFixed(3)} kg/m`
    });
    layers.push({ name: "同心导体", thickness: null, diameter: dia, note: `标称 ${conc.section} mm²，表 A.3 直径增加值 +${conc.increase} mm` });
  }

  steps.push({
    name: multiSection ? "主绝缘线芯假定直径 D_c1" : "绝缘线芯假定直径 D_c",
    expr: "D_c = dL + 2t_导屏 + 2t_绝 + 2t_绝屏 + 2t_金屏（单芯含同心导体 A）",
    formula: cumParts.map(x => GBT.round(x, 2)).join(" + "),
    value: mainCore.coreDiameter,
    note: multiSection
      ? `主芯 ${mainCore.count}×${mainCore.section} mm²，绝缘标称厚度 ${GBT.round(mainCore.insT, 2)} mm（截面段 ${mainCore.insLabel}）`
      : "导体 + 各绝缘/屏蔽层（单芯时含同心导体增加值）"
  });

  // 不等截面：副芯（D_c2、D_c3……）各自按自身截面查绝缘厚度后计算线芯直径
  subGroups.forEach(g => {
    const parts = [
      g.dL,
      tCondScreen > 0 ? 2 * tCondScreen : null,
      g.insT > 0 ? 2 * g.insT : null,
      tInsScreen > 0 ? 2 * tInsScreen : null,
      tMetalScreen > 0 ? 2 * tMetalScreen : null
    ].filter(x => x != null);
    steps.push({
      name: `副绝缘线芯假定直径 ${g.coreTag}`,
      expr: "D_ci = dL_i + 2t_导屏 + 2t_绝,i + 2t_绝屏 + 2t_金屏",
      formula: parts.map(x => GBT.round(x, 2)).join(" + "),
      value: g.coreDiameter,
      note: `副芯 ${g.count}×${g.section} mm²，绝缘标称厚度 ${GBT.round(g.insT, 2)} mm（截面段 ${g.insLabel}）`
    });
  });

  // 缆芯假定直径：等截面 D_f = k×D_c；不等截面 D_f = k·Σ(n_i·D_ci)/N
  let laidFormula, laidExpr, laidNote;
  if (single) {
    laidFormula = "D_c（单芯）";
    laidExpr = "D_f = D_c（单芯，k = 1）";
    laidNote = "单芯电缆，k = 1";
  } else if (multiSection) {
    laidExpr = "D_f = k × Σ(n_i·D_ci) / N（不等截面，按芯数加权）";
    laidFormula = `k × (${orderedGroups.map(g => `${g.count}×${g.coreTag}`).join(" + ")}) / ${totalCores}`
      + ` = ${k} × (${orderedGroups.map(g => `${g.count}×${GBT.round(g.coreDiameter, 2)}`).join(" + ")}) / ${totalCores}`;
    laidNote = `不等截面 ${totalCores} 芯：成缆系数 k = ${k} 按总芯数取值，按芯数加权平均线芯假定直径`;
  } else {
    laidExpr = "D_f = k × D_c";
    laidFormula = `k × D_c = ${k} × ${GBT.round(mainCore.coreDiameter, 2)}`;
    laidNote = `${totalCores} 芯等截面成缆，k = ${k}`;
  }
  steps.push({
    name: "缆芯假定直径 D_f",
    expr: laidExpr,
    formula: laidFormula,
    value: laidDiameter,
    note: laidNote
  });
  layers.push({ name: single ? "绝缘线芯" : "缆芯", thickness: null, diameter: laidDiameter, note: single ? "单芯" : `${totalCores} 芯成缆，k = ${k}` });

  /* ---------- 内衬层（附录 A.2.4）：所有电缆均计入 ---------- */
  dia = GBT.round(laidDiameter, 1);                     // D_f
  const beddingT = GBT.innerBedding(dia);               // 0.4（≤40）/ 0.6（>40）
  const diameterB = GBT.round(dia + 2 * beddingT, 1);   // 内衬层假定直径 D_B
  steps.push({
    name: "内衬层厚度 t_B（A.2.4）",
    expr: "D_B = D_f + 2t_B；t_B = 0.4（D_f ≤ 40）/ 0.6（D_f > 40）",
    formula: `D_f = ${GBT.round(dia, 1)} ${dia > GBT.BEDDING.dLimit ? ">" : "≤"} 40 → t_B = ${beddingT}；D_B = ${GBT.round(dia, 1)} + 2 × ${beddingT} = ${diameterB}`,
    value: beddingT,
    note: `多芯（无论有无内衬层、挤包或绕包）与单芯（无论挤包或绕包）均计；D_B = D_f + 2 t_B = ${diameterB} mm`
  });
  layers.push({
    name: "内衬层",
    thickness: beddingT,
    diameter: diameterB,
    note: `D_B = D_f + 2 t_B = ${GBT.round(laidDiameter, 1)} + 2 × ${beddingT} = ${diameterB} mm`
  });
  dia = diameterB;

  /* ---------- 同心导体（多芯：内衬层外，表 A.3） ---------- */
  if (!single && conc) {
    dia = GBT.round(dia + conc.increase, 1);
    steps.push({
      name: `同心导体（${conc.section} mm²）`,
      expr: "表 A.3：D = D_前 + A（A 按标称截面查表）",
      formula: `查表 A.3 → +${conc.increase} mm`,
      value: conc.increase,
      note: `多芯：包覆在内衬层外；同心导体后假定直径 ${GBT.round(dia, 2)} mm；铜重 ≈ ${conc.weight.toFixed(3)} kg/m`
    });
    layers.push({ name: "同心导体", thickness: null, diameter: dia, note: `标称 ${conc.section} mm²，表 A.3 直径增加值 +${conc.increase} mm` });
  }

  /* ---------- 铅套（第 11 章） ---------- */
  let lead = null;
  if (leadSheathed) {
    const ls = GBT.leadSheath(dia);
    const minLeadT = GBT.minLeadSheath(ls.thickness);
    const leadWt = GBT.leadSheathWeight(dia, ls.thickness);
    lead = {
      beforeDiameter: dia,
      raw: ls.raw,
      thickness: ls.thickness,
      minThickness: minLeadT,
      weight: leadWt
    };
    steps.push({
      name: "铅套标称厚度 t_pb",
      expr: "t_pb = 0.03D + 0.7（修约 0.1，且 ≥ 1.2）",
      formula: `0.03 × ${GBT.round(dia, 1)} + 0.7 = ${GBT.round(ls.raw, 2)} → 修约 ${GBT.round(ls.raw, 1)}，且 ≥ 1.2`,
      value: ls.thickness,
      note: `第 11 章；最薄点 ≥ 0.95t − 0.1 = ${GBT.round(minLeadT, 2)} mm；铅套后假定直径 ${GBT.round(dia + 2 * ls.thickness, 2)} mm；铅重 ≈ ${leadWt.toFixed(3)} kg/m`
    });
    layers.push({ name: "铅套", thickness: ls.thickness, diameter: GBT.round(dia + 2 * ls.thickness, 1), note: `最薄点 ≥ ${GBT.round(minLeadT, 2)} mm` });
    dia = GBT.round(dia + 2 * ls.thickness, 1);
  }

  /* ---------- 包带垫层（铅套电缆，附录 A.2.8 / 12.3.4） ---------- */
  let tapeBeddingT = 0;
  if (leadSheathed) {
    tapeBeddingT = GBT.TAPE_BEDDING;
    dia = GBT.round(dia + 2 * tapeBeddingT, 1);
    steps.push({
      name: "包带垫层（A.2.8 / 12.3.4）",
      expr: "D_Lb = D_Ulb + 2t_Lb；t_Lb = 1.5",
      formula: `t_Lb = 1.5 mm；D_Lb = 铅套后直径 ${GBT.round(dia - 2 * tapeBeddingT, 1)} + 2 × ${tapeBeddingT} = ${GBT.round(dia, 1)}`,
      value: tapeBeddingT,
      note: `铅套电缆在铠装或外护套下施加包带垫层；包带垫层后假定直径 ${GBT.round(dia, 1)} mm`
    });
    layers.push({ name: "包带垫层", thickness: tapeBeddingT, diameter: dia, note: `t_Lb = 1.5 mm；D_Lb = ${GBT.round(dia, 1)} mm` });
  }

  /* ---------- 附加垫层 / 铠装（A.2.9 / A.2.10） ---------- */
  let extraBeddingT = 0;
  let armorT = 0;
  let armorLabel = "";
  let diameterA = null;   // 铠装前假定直径 D_A
  let diameterX = null;   // 铠装后假定直径 D_x
  let reverseTapeT = 0;   // 反向扎带厚度（> 0.3 mm 时计入）

  if (armored) {
    /* 金属带铠装电缆的附加垫层：附加垫层下假定直径 > 29.0 mm 时，假定直径 +1.0 mm */
    if (armorType === "钢带" && dia > GBT.EXTRA_BEDDING.dLimit) {
      extraBeddingT = GBT.EXTRA_BEDDING.add;
      steps.push({
        name: "附加垫层（A.2.9）",
        expr: "附加垫层下假定直径 > 29.0 时，D = D + 1.0（金属带铠装）",
        formula: `附加垫层下假定直径 ${GBT.round(dia, 1)} > 29.0 → 假定直径 +1.0 mm；${GBT.round(dia, 1)} + 1.0 = ${GBT.round(dia + extraBeddingT, 1)}`,
        value: extraBeddingT,
        note: `金属带铠装电缆（加在内衬层外）；附加垫层后假定直径 ${GBT.round(dia + extraBeddingT, 1)} mm`
      });
      dia = GBT.round(dia + extraBeddingT, 1);
      layers.push({ name: "附加垫层", thickness: null, diameter: dia, note: `金属带铠装电缆附加垫层，假定直径 +${extraBeddingT} mm` });
    }

    const beforeArmor = dia;   // 铠装前假定直径 D_A
    diameterA = beforeArmor;
    steps.push({
      name: "铠装前假定直径 D_A",
      expr: "D_A = 铠装前各层（内衬层 / 铅套 / 包带垫层 / 附加垫层 / 同心导体）逐层累加后的假定直径",
      formula: `D_A = ${GBT.round(beforeArmor, 1)}`,
      value: beforeArmor,
      note: `D_A = 内衬层假定直径 D_B${leadSheathed ? "→ 铅套 → 包带垫层" : ""}${extraBeddingT ? " → 附加垫层" : ""}${!single && conc ? " → 同心导体" : ""}`
    });

    if (armorType === "钢带") {
      const entry = GBT.STEEL_TAPE.find(x => beforeArmor <= x.dMax);
      armorT = entry.t;
      dia = GBT.round(beforeArmor + 4 * armorT, 1);   // 双钢带：径向 2 层，直径增加 4 t_A
      armorLabel = `双钢带铠装  带厚 ${armorT} mm（按 D_A = ${GBT.round(beforeArmor, 1)} mm 查表）`;
      if (single) {
        warnings.push("单芯电缆采用钢带铠装会产生涡流损耗，GB/T 12706 一般要求单芯铠装电缆采用非磁性材料（钢丝）铠装。");
      }
    } else {
      const entry = GBT.STEEL_WIRE.find(x => beforeArmor <= x.dMax);
      armorT = entry.t;
      const twRaw = o.reverseTape != null ? o.reverseTape : 0;
      reverseTapeT = twRaw > GBT.TAPE_IGNORE ? twRaw : 0;   // ≤ 0.3 mm 的扎带忽略
      dia = GBT.round(beforeArmor + 2 * armorT + 2 * reverseTapeT, 1);   // 钢丝铠装：径向 1 层，直径增加 2 d_w + 2 t_w
      armorLabel = `钢丝铠装  钢丝直径 ${armorT} mm（按 D_A = ${GBT.round(beforeArmor, 1)} mm 查表）`;
    }
    diameterX = dia;
    steps.push({
      name: armorType === "钢带" ? "双钢带铠装（带厚 t_A）" : "钢丝铠装（钢丝直径 d_w）",
      expr: armorType === "钢带"
        ? "D_x = D_A + 4t_A（t_A 按 D_A 查表）"
        : "D_x = D_A + 2d_w + 2t_w（t_w ≤ 0.3 不计）",
      formula: armorType === "钢带"
        ? `t_A 按 D_A 查表 = ${armorT} mm；D_x = D_A + 4 t_A = ${GBT.round(beforeArmor, 1)} + 4 × ${armorT} = ${GBT.round(dia, 1)}`
        : `d_w 按 D_A 查表 = ${armorT} mm；D_x = D_A + 2 d_w${reverseTapeT ? " + 2 t_w" : ""} = ${GBT.round(beforeArmor, 1)} + 2 × ${armorT}${reverseTapeT ? " + 2 × " + reverseTapeT : ""} = ${GBT.round(dia, 1)}`,
      value: armorT,
      note: `铠装后假定直径 D_x = ${GBT.round(dia, 1)} mm${reverseTapeT ? `（含反向扎带 2t_w = ${GBT.round(2 * reverseTapeT, 1)} mm）` : ""}`
    });
    layers.push({ name: armorType === "钢带" ? "双钢带铠装" : "钢丝铠装", thickness: armorT, diameter: dia, note: `${armorLabel}；D_x = ${GBT.round(dia, 1)} mm` });
  }

  /* ---------- 外护套（13.3）：所有电缆 ---------- */
  const beforeSheath = dia;   // 挤包护套前电缆的假定直径 D_os
  const sheathRaw = GBT.outerSheathRaw(beforeSheath);
  const sheathFloor = single ? GBT.SHEATH_MIN.single : GBT.SHEATH_MIN.multi;
  const sheathT = GBT.outerSheath(beforeSheath, single);
  const minSheathT = armored ? GBT.minSheathArmored(sheathT) : GBT.minSheathUnarmored(sheathT);
  steps.push({
    name: "外护套标称厚度 t_s（13.3）",
    expr: "t_s = 0.035D_os + 1.0（修约 0.1；单芯 < 1.4 取 1.4，多芯 < 1.8 取 1.8）",
    formula: `t_s = 0.035 × D_os + 1.0 = 0.035 × ${GBT.round(beforeSheath, 1)} + 1.0 = ${GBT.round(sheathRaw, 2)} → 修约 ${GBT.round(sheathRaw, 1)}；${single ? "单芯" : "多芯"}计算值 < ${sheathFloor} 时取 ${sheathFloor}`,
    value: sheathT,
    note: `${armored ? "有铠装 0.8t−0.2" : "无铠装 0.85t−0.1"} → 最薄点 ≥ ${GBT.round(minSheathT, 2)} mm；护套后假定直径 ${GBT.round(beforeSheath + 2 * sheathT, 1)} mm`
  });
  dia = GBT.round(beforeSheath + 2 * sheathT, 1);
  layers.push({ name: "外护套", thickness: sheathT, diameter: dia, note: `最薄点 ≥ ${GBT.round(minSheathT, 2)} mm` });

  const assumedOD = dia;
  steps.push({
    name: "电缆假定外径 Dₑ",
    expr: "Dₑ = D_os + 2t_s",
    formula: `Dₑ = D_os + 2 t_s = ${GBT.round(beforeSheath, 1)} + 2 × ${sheathT}`,
    value: assumedOD,
    note: `D_os 为挤包护套前电缆的假定直径（${armored ? "铠装后 D_x" : leadSheathed ? "铅套 + 包带垫层后" : "内衬层后 D_B"}）`
  });

  /* ---------- 最薄点 ---------- */
  const minInsT = GBT.minInsulation(insT);

  /* ---------- 重量估算 ---------- */
  const conductorWeight = groups.reduce((a, g) => a + g.conductorWeight, 0);
  const concentricWeight = conc ? conc.weight : 0;
  const leadWeight = lead ? lead.weight : 0;
  const metalWeight = conductorWeight + concentricWeight + leadWeight;

  /* ---------- 警告 ---------- */
  const maxAllowed = partData.maxSection && partData.maxSection[totalCores === 1 ? 1 : 3];
  if (maxAllowed && maxSection > maxAllowed) {
    warnings.push(`截面 ${maxSection} mm² 超出本部分按 ${totalCores} 芯给出的常用最大截面（${maxAllowed} mm²），请核对标准正文。`);
  }


  return {
    ok: true,
    part,
    partName: partData.name,
    scope: partData.scope,
    voltage: voltage,
    cores: cores,
    groups: groups,
    totalCores: totalCores,
    maxSection: maxSection,
    model: model,
    insulation: {
      type: insType,
      thickness: insT,
      minThickness: minInsT,
      label: insEntry.label,
      screened: needScreen
    },
    screen: needScreen ? {
      conductor: tCondScreen,
      insulation: tInsScreen,
      metal: tMetalScreen
    } : null,
    concentric: conc,
    lead: lead,
    armor: armored ? { type: armorType, thickness: armorT, label: armorLabel, diameterBefore: diameterA, diameterAfter: diameterX } : null,
    bedding: beddingT,
    diameterB: diameterB,
    tapeBedding: tapeBeddingT,
    extraBedding: extraBeddingT,
    reverseTape: reverseTapeT,
    multiSection: multiSection,
    diameterA: diameterA,
    diameterX: diameterX,
    outerSheathNeeded: hasOuterSheath,
    sheath: hasOuterSheath ? { thickness: sheathT, minThickness: minSheathT, armored: armored } : null,
    layCoef: k,
    coreDiameter: mainCore.coreDiameter,
    laidDiameter: laidDiameter,
    beforeSheath: beforeSheath,
    assumedOD: assumedOD,
    conductorWeight: conductorWeight,
    concentricWeight: concentricWeight,
    leadWeight: leadWeight,
    metalWeight: metalWeight,
    layers: layers,
    steps: steps,
    warnings: warnings,
    overrides: o
  };
};
