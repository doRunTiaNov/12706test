/* =========================================================
 * data-core.js — GB/T 12706-2020 通用数据
 * 数据整理自 GB/T 12706-2020 正文（附录A 假定值计算方法）
 * 及 GB/T 3956 导体标准尺寸
 * ========================================================= */

window.GBT = window.GBT || {};

/* ---------- 电压等级 ---------- */
GBT.VOLTAGES = [
  // U0/U (kV) → part, Um (kV)
  { u: "0.6/1",  part: 1, um: 1.2  },
  { u: "1.8/3",  part: 1, um: 3.6  },
  { u: "3.6/6",  part: 2, um: 7.2  },
  { u: "6/10",   part: 2, um: 12   },
  { u: "8.7/15", part: 2, um: 17.5 },
  { u: "12/20",  part: 2, um: 24   },
  { u: "18/30",  part: 2, um: 36   },
  { u: "21/35",  part: 3, um: 40.5 },
  { u: "26/35",  part: 3, um: 40.5 }
];

/* ---------- 导体：标称截面 → 导体假定直径 dL = 1.13 × √S ---------- */
GBT.CONDUCTOR = {
  1.5:  { dL: 1.4,  rdcCu: 12.1,  rdcAl: 20.0  },
  2.5:  { dL: 1.8,  rdcCu: 7.41,  rdcAl: 12.2  },
  4:    { dL: 2.3,  rdcCu: 4.61,  rdcAl: 7.56  },
  6:    { dL: 2.8,  rdcCu: 3.08,  rdcAl: 5.04  },
  10:   { dL: 3.6,  rdcCu: 1.83,  rdcAl: 3.08  },
  16:   { dL: 4.5,  rdcCu: 1.15,  rdcAl: 1.91  },
  25:   { dL: 5.6,  rdcCu: 0.727, rdcAl: 1.20  },
  35:   { dL: 6.7,  rdcCu: 0.524, rdcAl: 0.868 },
  50:   { dL: 8.0,  rdcCu: 0.387, rdcAl: 0.641 },
  70:   { dL: 9.5,  rdcCu: 0.268, rdcAl: 0.443 },
  95:   { dL: 11.0, rdcCu: 0.193, rdcAl: 0.320 },
  120:  { dL: 12.4, rdcCu: 0.153, rdcAl: 0.253 },
  150:  { dL: 13.8, rdcCu: 0.124, rdcAl: 0.206 },
  185:  { dL: 15.4, rdcCu: 0.0991,rdcAl: 0.164 },
  240:  { dL: 17.5, rdcCu: 0.0754,rdcAl: 0.125 },
  300:  { dL: 19.6, rdcCu: 0.0601,rdcAl: 0.100 },
  400:  { dL: 22.6, rdcCu: 0.0470,rdcAl: 0.0778},
  500:  { dL: 25.3, rdcCu: 0.0366,rdcAl: 0.0605},
  630:  { dL: 28.4, rdcCu: 0.0283,rdcAl: 0.0469},
  800:  { dL: 32.0, rdcCu: 0.0221,rdcAl: 0.0367},
  1000: { dL: 35.8, rdcCu: 0.0176,rdcAl: 0.0291}
};

/* ---------- 成缆系数 k（附录A） ---------- */
GBT.LAY_COEF = {
  1: 1.00,
  2: 2.00,
  3: 2.16,
  4: 2.42,
  5: 2.70,
  6: 3.00,
  7: 3.00
};

/* ---------- 内衬层（附录 A.2.4） ----------
 * D_B = D_f + 2 t_B
 * t_B = 0.4 mm（D_f ≤ 40 mm）；0.6 mm（D_f > 40 mm）
 * 适用于：a) 多芯电缆——无论有无内衬层，无论内衬层是挤包还是绕包；
 *        b) 单芯电缆——无论有挤包还是绕包的内衬层。 */
GBT.BEDDING = { dLimit: 40, tLow: 0.4, tHigh: 0.6 };
GBT.innerBedding = function (D) {
  return D > GBT.BEDDING.dLimit ? GBT.BEDDING.tHigh : GBT.BEDDING.tLow;
};

/* ---------- 外护套（13.3） ----------
 * t_s = 0.035 D_os + 1.0，修约到 0.1 mm
 * 计算值 < 1.4 mm（单芯）取 1.4 mm；< 1.8 mm（多芯）取 1.8 mm */
GBT.SHEATH_MIN = { single: 1.4, multi: 1.8 };
GBT.outerSheathRaw = function (D) {
  return 0.035 * D + 1.0;
};
GBT.outerSheath = function (D, single) {
  const t = Math.round(GBT.outerSheathRaw(D) * 10) / 10;
  return Math.max(single ? GBT.SHEATH_MIN.single : GBT.SHEATH_MIN.multi, t);
};

/* ---------- 金属带铠装电缆的附加垫层（附录 A.2.9） ----------
 * 附加垫层下的假定直径 > 29.0 mm 时，假定直径增加 1.0 mm */
GBT.EXTRA_BEDDING = { dLimit: 29.0, add: 1.0 };

/* ---------- 扎带（附录 A.1） ----------
 * 反向螺旋绕包在铠装外的扎带，不厚于 0.3 mm 时在假定值方法中忽略 */
GBT.TAPE_IGNORE = 0.3;

/* ---------- 钢带铠装（12706.1 表 10 常用范围，按铠装前假定直径） ---------- */
GBT.STEEL_TAPE = [
  { dMax: 30,  t: 0.2 },
  { dMax: 70,  t: 0.5 },
  { dMax: 999, t: 0.8 }
];

/* ---------- 钢丝铠装（12706.1 表 11，按铠装前假定直径） ---------- */
GBT.STEEL_WIRE = [
  { dMax: 10,  t: 0.8 },
  { dMax: 15,  t: 1.25 },
  { dMax: 25,  t: 1.6 },
  { dMax: 35,  t: 2.0 },
  { dMax: 60,  t: 2.5 },
  { dMax: 999, t: 3.15 }
];

/* ---------- 最薄点计算 ---------- */
GBT.minInsulation = function (nominal) {
  return Math.max(0, 0.9 * nominal - 0.1);
};
GBT.minSheathUnarmored = function (nominal) {
  return Math.max(0, 0.85 * nominal - 0.1);
};
GBT.minSheathArmored = function (nominal) {
  return Math.max(0, 0.8 * nominal - 0.2);
};

/* ---------- 同心导体（第 10 章） ---------- */
GBT.CONCENTRIC_SECTIONS = [4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300];

/* 同心导体 / 金属屏蔽使假定直径增加的数值（附录 A 表 A.3） */
GBT.SCREEN_INCREASE = [
  { s: 4,   add: 0.5 },
  { s: 6,   add: 0.5 },
  { s: 10,  add: 0.8 },
  { s: 16,  add: 1.0 },
  { s: 25,  add: 1.2 },
  { s: 35,  add: 1.4 },
  { s: 50,  add: 1.6 },
  { s: 70,  add: 2.0 },
  { s: 95,  add: 2.4 },
  { s: 120, add: 2.7 },
  { s: 150, add: 3.0 },
  { s: 185, add: 3.5 },
  { s: 240, add: 4.0 },
  { s: 300, add: 5.0 }
];

/* 标称截面积介于表 A.3 两数之间时，取较大标称值对应的增加值 */
GBT.screenIncrease = function (section) {
  var list = GBT.SCREEN_INCREASE;
  for (var i = 0; i < list.length; i++) if (section <= list[i].s) return list[i].add;
  return list[list.length - 1].add;
};

/* 未指定同心导体截面时，取不小于主芯截面一半的最小表列规格 */
GBT.defaultConcentric = function (mainSection) {
  var half = mainSection / 2;
  for (var i = 0; i < GBT.CONCENTRIC_SECTIONS.length; i++) {
    if (GBT.CONCENTRIC_SECTIONS[i] >= half) return GBT.CONCENTRIC_SECTIONS[i];
  }
  return GBT.CONCENTRIC_SECTIONS[GBT.CONCENTRIC_SECTIONS.length - 1];
};

/* 同心导体（铜）重量估算 kg/m：截面 mm² × 铜密度 8.89 g/cm³ */
GBT.concentricWeight = function (section) {
  return section * 0.00889;
};

/* ---------- 铅套（第 11 章） ---------- */
/* t_pb = 0.03 D + 0.7（D 为铅套前假定直径），修约到 0.1 mm；计算值 < 1.2 mm 时取 1.2 mm */
GBT.leadSheath = function (D) {
  var raw = 0.03 * D + 0.7;
  return { raw: raw, thickness: Math.max(1.2, Math.round(raw * 10) / 10) };
};

/* 铅套最薄点（16.6.1）：≥ 0.95 t_pb − 0.1 */
GBT.minLeadSheath = function (nominal) {
  return Math.max(0, 0.95 * nominal - 0.1);
};

/* 铅套重量估算 kg/m：按圆环体积 π(D + t)t × 铅合金密度 11.34 g/cm³ */
GBT.leadSheathWeight = function (D, t) {
  return Math.PI * (D + t) * t * 0.01134;
};

/* ---------- 隔离套（12.3） ---------- */
/* t_ss = 0.02 D + 0.6；非铅套电缆 < 1.2 取 1.2；直接挤包在铅套上 < 1.0 取 1.0 */
GBT.isolationSheath = function (D, onLead) {
  var t = Math.round((0.02 * D + 0.6) * 10) / 10;
  return Math.max(onLead ? 1.0 : 1.2, t);
};

/* ---------- 铅套电缆包带垫层（附录 A.2.8 / 12.3.4） ----------
 * D_Lb = D_Ulb + 2 t_Lb，t_Lb = 1.5 mm */
GBT.TAPE_BEDDING = 1.5;
