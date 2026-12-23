/* =========================================================
 * data-part3.js — GB/T 12706.3-2020
 * 额定电压 35 kV(Um=40.5 kV) 电缆
 * 电压等级：21/35、26/35
 * ========================================================= */

window.GBT = window.GBT || {};

GBT.PART3 = {
  name: "GB/T 12706.3-2020",
  scope: "额定电压 35 kV(Um=40.5 kV)",

  /* 绝缘标称厚度（XLPE） */
  insulation: {
    "XLPE": {
      "21/35": [
        { max: 630,  t: 9.0, label: "1.5 ~ 630" },
        { max: 1000, t: 9.0, label: "800 ~ 1000" }
      ],
      "26/35": [
        { max: 630,  t: 9.0, label: "1.5 ~ 630" },
        { max: 1000, t: 9.0, label: "800 ~ 1000" }
      ]
    }
  },

  /* 屏蔽假定厚度 */
  screen: {
    conductor: 0.8,
    insulation: 0.8,
    metal: 0.2
  },

  /* 铜丝屏蔽标称截面常用值 mm² */
  screenSection: [16, 25, 35, 50],

  screenRequired: function () { return true; },

  maxSection: { 1: 1000, 3: 630 }
};
