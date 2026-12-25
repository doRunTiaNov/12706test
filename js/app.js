/* =========================================================
 * app.js — 界面渲染与交互
 * ========================================================= */

(function () {
  "use strict";

  const G = window.GBT;
  const state = {
    parsed: null,
    overrides: {}
  };

  /* ---------------- 工具 ---------------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const fmt = (v, n) => (v == null || isNaN(v)) ? "—" : Number(v).toFixed(n == null ? 2 : n);

  /* ---------------- Tab 切换 ---------------- */
  $$(".tab").forEach(btn => {
    btn.addEventListener("click", () => {
      $$(".tab").forEach(b => b.classList.toggle("active", b === btn));
      $$(".panel").forEach(p => p.classList.toggle("active", p.id === "panel-" + btn.dataset.tab));
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  /* ---------------- 计算 ---------------- */
  const input = $("#specInput");
  const resultBox = $("#result");

  function run(inputStr, overrides, opts) {
    state.overrides = overrides || state.overrides || {};
    const parsed = G.parseSpec(inputStr);
    input.classList.toggle("error", !parsed.ok);
    if (!parsed.ok) {
      state.parsed = null;
      resultBox.innerHTML = `<div class="card"><div class="error-box"><b>无法计算</b>${parsed.error}</div></div>`;
      return;
    }
    state.parsed = parsed;
    const res = G.calc(parsed, state.overrides);
    if (!res.ok) {
      resultBox.innerHTML = `<div class="card"><div class="error-box"><b>无法计算</b>${res.error}</div></div>`;
      return;
    }
    resultBox.innerHTML = renderResult(res);
    bindAdvanced(res);
    if (!opts || !opts.noScroll) {
      resultBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  $("#calcBtn").addEventListener("click", () => {
    state.overrides = {};
    input.classList.remove("error");
    run(input.value, {});
  });

  input.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("#calcBtn").click();
    }
  });

  $$(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      input.value = chip.dataset.spec;
      state.overrides = {};
      input.classList.remove("error");
      run(input.value, {});
    });
  });

  /* ---------------- 结果渲染 ---------------- */
  function modelText(m) {
    const parts = [];
    if (m.prefixes.length) parts.push(m.prefixes.map(p => p.desc).join("、"));
    const insMap = { XLPE: "交联聚乙烯（XLPE）绝缘", PVC: "聚氯乙烯（PVC）绝缘", PE: "聚乙烯（PE）绝缘" };
    const shMap = { PVC: "聚氯乙烯护套", PE: "聚乙烯护套", LEAD: "铅套" };
    parts.push(insMap[m.insulation] || "绝缘");
    parts.push(m.conductor === "Al" ? "铝导体" : "铜导体");
    if (m.concentric) {
      parts.push(`同心导体${m.concentricSection != null ? `（${m.concentricSection} mm²）` : ""}`);
    }
    if (m.sheath) parts.push(shMap[m.sheath] || "护套");
    if (m.armor) {
      const a = m.armor === "钢带" ? "双钢带铠装" : `钢丝铠装（${m.armorCode ? m.armorCode[0] : "3"}）`;
      parts.push(a);
      if (m.outerSheath) parts.push((m.outerSheath === "PE" ? "聚乙烯" : "聚氯乙烯") + "外护套");
    }
    return parts.join(" · ");
  }

  function coresText(cores) {
    return cores.map(c => `${c.count}×${c.section}`).join(" + ");
  }

  function renderResult(res) {
    const m = res.model;
    const v = res.voltage;
    const ordGroups = res.groups.slice().sort((a, b) => b.section - a.section);
    const mainG = ordGroups[0];
    const subG = ordGroups.slice(1);

    /* --- 头部 --- */
    const head = `
      <div class="card">
        <div class="result-head">
          <div>
            <div class="result-spec">${escapeHtml(state.parsed ? state.parsed.raw : "")}
              <span style="font-weight:400;color:var(--muted);font-size:14px">　${coresText(res.cores)} mm²　${v.u} kV</span>
            </div>
            <div class="result-desc">${modelText(m)}</div>
            <div class="badges-row">
              <span class="info-badge">额定电压 U₀/U = ${v.u} kV</span>
              <span class="info-badge">最高电压 Um = ${v.um} kV</span>
              <span class="info-badge">芯数 ${res.totalCores}</span>
              ${m.armor ? `<span class="info-badge">${m.armor === "钢带" ? "双钢带铠装" : "钢丝铠装"}</span>` : `<span class="info-badge">无铠装</span>`}
              ${res.insulation.screened ? `<span class="info-badge">金属屏蔽</span>` : ``}
              ${res.concentric ? `<span class="info-badge">同心导体 ${res.concentric.section} mm²</span>` : ``}
              ${res.lead ? `<span class="info-badge">铅套</span>` : ``}
            </div>
          </div>
          <div class="part-tag">${res.partName}</div>
        </div>
      </div>`;

    /* --- 参数卡片 --- */
    const params = `
      <div class="card">
        <h2>关键参数</h2>
        <div class="param-grid">
          <div class="param-item"><span class="param-k">导体假定直径 dL（主芯）</span><span class="param-v">${fmt(mainG.dL, 1)} <small>mm</small></span></div>
          ${subG.map(g => `<div class="param-item"><span class="param-k">导体假定直径 dL（副芯 ${g.count}×${g.section}）</span><span class="param-v">${fmt(g.dL, 1)} <small>mm</small></span></div>`).join("")}
          <div class="param-item"><span class="param-k">绝缘标称厚度（主芯）</span><span class="param-v">${fmt(res.insulation.thickness,1)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">绝缘最薄点</span><span class="param-v">${fmt(res.insulation.minThickness,2)} <small>mm</small></span></div>
          ${subG.map(g => `<div class="param-item"><span class="param-k">绝缘标称厚度（副芯 ${g.count}×${g.section}）</span><span class="param-v">${fmt(g.insT,1)} <small>mm</small></span></div>`).join("")}
          <div class="param-item"><span class="param-k">绝缘线芯假定直径 ${res.multiSection ? "D_c1" : "D_c"}</span><span class="param-v">${fmt(res.coreDiameter,2)} <small>mm</small></span></div>
          ${subG.map(g => `<div class="param-item"><span class="param-k">副绝缘线芯假定直径 ${g.coreTag}</span><span class="param-v">${fmt(g.coreDiameter,2)} <small>mm</small></span></div>`).join("")}
          ${res.concentric ? `<div class="param-item"><span class="param-k">同心导体标称截面</span><span class="param-v">${res.concentric.section} <small>mm²</small></span></div>
          <div class="param-item"><span class="param-k">同心导体直径增加值</span><span class="param-v">+${fmt(res.concentric.increase,1)} <small>mm</small></span></div>` : ""}
          <div class="param-item"><span class="param-k">缆芯假定直径 D_f</span><span class="param-v">${fmt(res.laidDiameter,1)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">内衬层厚度 t_B</span><span class="param-v">${fmt(res.bedding,1)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">内衬层假定直径 D_B</span><span class="param-v">${fmt(res.diameterB,1)} <small>mm</small></span></div>
          ${res.extraBedding ? `<div class="param-item"><span class="param-k">附加垫层直径增加</span><span class="param-v">+${fmt(res.extraBedding,1)} <small>mm</small></span></div>` : ""}
          ${res.tapeBedding ? `<div class="param-item"><span class="param-k">包带垫层厚度 t_Lb</span><span class="param-v">${fmt(res.tapeBedding,1)} <small>mm</small></span></div>` : ""}
          ${res.lead ? `<div class="param-item"><span class="param-k">铅套标称厚度 t_pb</span><span class="param-v">${fmt(res.lead.thickness,1)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">铅套最薄点</span><span class="param-v">${fmt(res.lead.minThickness,2)} <small>mm</small></span></div>` : ""}
          ${res.armor ? `<div class="param-item"><span class="param-k">铠装前假定直径 D_A</span><span class="param-v">${fmt(res.diameterA,2)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">铠装后假定直径 D_x</span><span class="param-v">${fmt(res.diameterX,2)} <small>mm</small></span></div>` : ""}
          ${res.sheath ? `<div class="param-item"><span class="param-k">护套前假定直径 D_os</span><span class="param-v">${fmt(res.beforeSheath,2)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">外护套标称厚度 t_s</span><span class="param-v">${fmt(res.sheath.thickness,1)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">护套最薄点</span><span class="param-v">${fmt(res.sheath.minThickness,2)} <small>mm</small></span></div>` : ""}
          <div class="param-item"><span class="param-k">电缆假定外径 Dₑ</span><span class="param-v" style="color:var(--teal)">${fmt(res.assumedOD,1)} <small>mm</small></span></div>
          <div class="param-item"><span class="param-k">导体重量估算</span><span class="param-v">${fmt(res.conductorWeight,3)} <small>kg/m</small></span></div>
          ${res.concentric ? `<div class="param-item"><span class="param-k">同心导体铜重</span><span class="param-v">${fmt(res.concentricWeight,3)} <small>kg/m</small></span></div>` : ""}
          ${res.lead ? `<div class="param-item"><span class="param-k">铅套重量估算</span><span class="param-v">${fmt(res.leadWeight,3)} <small>kg/m</small></span></div>` : ""}
          <div class="param-item"><span class="param-k">金属重量合计</span><span class="param-v">${fmt(res.metalWeight,3)} <small>kg/m</small></span></div>
        </div>

        ${(res.screen || (res.armor && res.armor.type === "钢丝")) ? renderAdvanced(res) : ""}
      </div>`;

    /* --- 计算步骤表 --- */
    const stepRows = res.steps.map((s, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>${s.name}</td>
        <td class="mono">${escapeHtml(s.expr || "—")}</td>
        <td class="num mono">${escapeHtml(s.formula)}</td>
        <td class="num"><b>${fmt(s.value, 2)}</b></td>
        <td>${escapeHtml(s.note || "")}</td>
      </tr>`).join("");

    const steps = `
      <div class="card">
        <div class="card-head">
          <h2>假定值计算过程（GB/T 12706-2020 附录 A）</h2>
          <span class="muted">单位：mm</span>
        </div>
        <div class="layers-wrap">
          <table class="tbl layers-table steps-table">
            <thead>
              <tr><th>#</th><th>项目</th><th>计算公式（符号）</th><th>数值代入</th><th>数值 (mm)</th><th>备注</th></tr>
            </thead>
            <tbody>${stepRows}</tbody>
          </table>
        </div>
        ${res.warnings.length ? `<div class="note-warn">${res.warnings.map(w => "⚠ " + escapeHtml(w)).join("<br>")}</div>` : ""}
        <div class="note-info">
          <b>计算依据：</b>${res.partName}（${res.scope}）附录 A 假定值计算方法。<br>
          绝缘、护套、铠装等厚度按标准表格查取；屏蔽层假定厚度与反向螺旋扎带厚度为可调参数（见上方“高级参数”）。
        </div>
      </div>`;

    /* --- 结构层序 --- */
    const layerRows = res.layers.map((l, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td>${escapeHtml(l.name)}</td>
        <td class="num">${l.thickness == null ? "—" : fmt(l.thickness, 2)}</td>
        <td class="num"><b>${fmt(l.diameter, 2)}</b></td>
        <td>${escapeHtml(l.note || "")}</td>
      </tr>`).join("");

    const layersCard = `
      <div class="card">
        <div class="card-head">
          <h2>结构层序（由内到外）</h2>
          <span class="muted">单位：mm</span>
        </div>
        <div class="layers-wrap">
          <table class="tbl layers-table">
            <thead><tr><th>#</th><th>结构层</th><th>标称厚度</th><th>该层后假定直径</th><th>备注</th></tr></thead>
            <tbody>${layerRows}</tbody>
          </table>
        </div>
      </div>`;

    /* --- 汇总表 --- */
    const summary = `
      <div class="card">
        <div class="card-head"><h2>结果汇总</h2></div>
        <div class="layers-wrap">
          <table class="tbl summary-table">
            <tbody>
              <tr><td>型号</td><td><b>${escapeHtml(res.model.raw || "")}</b></td></tr>
              <tr><td>适用标准</td><td>${res.partName}</td></tr>
              <tr><td>规格</td><td>${coresText(res.cores)} mm² · ${v.u} kV</td></tr>
              <tr><td>导体材料</td><td>${m.conductor === "Al" ? "铝" : "铜"}（${m.conductor === "Al" ? "L" : "无 L"}）</td></tr>
              <tr><td>绝缘</td><td>${res.insulation.type === "XLPE" ? "交联聚乙烯（XLPE）" : res.insulation.type === "PVC" ? "聚氯乙烯（PVC）" : "聚乙烯（PE）"}，标称 ${fmt(res.insulation.thickness, 1)} mm，最薄点 ≥ ${fmt(res.insulation.minThickness, 2)} mm</td></tr>
              ${res.screen ? `<tr><td>屏蔽</td><td>导体屏蔽 ${fmt(res.screen.conductor, 1)} mm / 绝缘屏蔽 ${fmt(res.screen.insulation, 1)} mm / 金属屏蔽 ${fmt(res.screen.metal, 1)} mm（假定厚度）</td></tr>` : ""}
              <tr><td>绝缘线芯</td><td>${res.multiSection
                ? ordGroups.map(g => `${g.coreTag}（${g.count}×${g.section} mm²，绝缘 ${fmt(g.insT, 1)} mm）= ${fmt(g.coreDiameter, 2)} mm`).join("；") + "；不等截面缆芯按芯数加权"
                : `${fmt(res.coreDiameter, 2)} mm`}</td></tr>
              <tr><td>成缆</td><td>${res.totalCores === 1 ? "单芯" : `${res.totalCores} 芯，成缆系数 k = ${res.layCoef}，缆芯假定直径 D_f = ${fmt(res.laidDiameter, 2)} mm`}</td></tr>
              ${res.concentric ? `<tr><td>同心导体</td><td>标称 ${res.concentric.section} mm²（铜），${res.concentric.single ? "包覆在绝缘上" : "包覆在内衬层外"}；表 A.3 直径增加值 +${fmt(res.concentric.increase, 1)} mm；铜重 ≈ ${fmt(res.concentricWeight, 3)} kg/m</td></tr>` : ""}
              ${res.lead ? `<tr><td>铅套</td><td>标称厚度 ${fmt(res.lead.thickness, 1)} mm（t_pb = 0.03D + 0.7，修约 0.1，且 ≥ 1.2），铅套前假定直径 ${fmt(res.lead.beforeDiameter, 1)} mm，最薄点 ≥ 0.95t − 0.1 = ${fmt(res.lead.minThickness, 2)} mm，铅重 ≈ ${fmt(res.leadWeight, 3)} kg/m</td></tr>` : ""}
              ${res.armor ? `<tr><td>铠装</td><td>${escapeHtml(res.armor.label)}；铠装前假定直径 D_A = ${fmt(res.diameterA, 2)} mm，铠装后假定直径 D_x = ${fmt(res.diameterX, 2)} mm</td></tr>` : `<tr><td>铠装</td><td>无</td></tr>`}
              <tr><td>内衬层</td><td>t_B = ${fmt(res.bedding, 1)} mm（D_f ${res.laidDiameter > G.BEDDING.dLimit ? "> 40" : "≤ 40"}），D_B = D_f + 2t_B = ${fmt(res.diameterB, 1)} mm</td></tr>
              ${res.tapeBedding ? `<tr><td>包带垫层</td><td>t_Lb = ${fmt(res.tapeBedding, 1)} mm（铅套电缆，A.2.8 / 12.3.4）</td></tr>` : ""}
              ${res.extraBedding ? `<tr><td>附加垫层</td><td>附加垫层下假定直径 > 29.0 mm，假定直径 +${fmt(res.extraBedding, 1)} mm（表 A.4）</td></tr>` : ""}
              ${res.sheath ? `<tr><td>外护套</td><td>t_s = 0.035 × ${fmt(res.beforeSheath, 1)} + 1.0 = ${fmt(G.outerSheathRaw(res.beforeSheath), 2)} → 修约 ${fmt(res.sheath.thickness, 1)} mm（${res.sheath.armored ? "有铠装，最薄点 ≥ 0.8t−0.2" : "无铠装，最薄点 ≥ 0.85t−0.1"} = ${fmt(res.sheath.minThickness, 2)} mm）</td></tr>` : `<tr><td>外护套</td><td>无</td></tr>`}
              <tr><td>金属重量（估算）</td><td>导体 ${fmt(res.conductorWeight, 3)}${res.concentric ? ` + 同心导体 ${fmt(res.concentricWeight, 3)}` : ""}${res.lead ? ` + 铅套 ${fmt(res.leadWeight, 3)}` : ""} = <b>${fmt(res.metalWeight, 3)}</b> kg/m</td></tr>
              <tr class="highlight"><td>电缆假定外径 Dₑ</td><td class="big">≈ ${fmt(res.assumedOD, 1)} mm</td></tr>
            </tbody>
          </table>
        </div>
        <div class="note-warn" style="background:#f8fafc;border-color:var(--line);color:var(--muted)">
          假定外径为按附录 A 假定值方法推算的参考值，用于结构设计、材料估算与工艺预估；实际外径受成缆节距、屏蔽结构、填充及挤包工艺影响，可能与假定值有差异。
        </div>
      </div>`;

    return head + params + steps + layersCard + summary;
  }

  /* ---------------- 高级参数 ---------------- */
  function renderAdvanced(res) {
    const s = res.screen;
    const wire = res.armor && res.armor.type === "钢丝";
    if (!s && !wire) return "";
    const fields = [];
    if (s) {
      fields.push(`<label>导体屏蔽厚度 (mm)
            <input type="number" step="0.1" min="0" data-adv="screenConductor" value="${s.conductor}">
          </label>`);
      fields.push(`<label>绝缘屏蔽厚度 (mm)
            <input type="number" step="0.1" min="0" data-adv="screenInsulation" value="${s.insulation}">
          </label>`);
      fields.push(`<label>金属屏蔽厚度 (mm)
            <input type="number" step="0.1" min="0" data-adv="screenMetal" value="${s.metal}">
          </label>`);
    }
    if (wire) {
      fields.push(`<label>反向螺旋扎带厚度 (mm)
            <input type="number" step="0.1" min="0" data-adv="reverseTape" value="${fmt(res.reverseTape, 1)}" title="≤ 0.3 mm 不计入（A.2.10）">
          </label>`);
    }
    fields.push(`<button type="button" class="btn-reset" id="advReset">恢复默认</button>`);
    return `
      <div class="advanced">
        <div class="advanced-head">高级参数（屏蔽假定厚度 / 反向扎带厚度，可调整）</div>
        <div class="advanced-grid">
          ${fields.join("\n          ")}
        </div>
      </div>`;
  }

  function bindAdvanced(res) {
    const box = resultBox.querySelector(".advanced");
    if (!box) return;
    box.querySelectorAll("input[data-adv]").forEach(inp => {
      inp.addEventListener("change", () => {
        const v = parseFloat(inp.value);
        if (isNaN(v) || v < 0) {
          inp.value = inp.dataset.adv === "screenConductor" ? res.screen.conductor
                    : inp.dataset.adv === "screenInsulation" ? res.screen.insulation
                    : res.screen.metal;
          return;
        }
        const adv = {};
        box.querySelectorAll("input[data-adv]").forEach(i => {
          const n = parseFloat(i.value);
          adv[i.dataset.adv] = isNaN(n) ? 0 : Math.max(0, n);
        });
        const key = inp.dataset.adv;
        state.overrides = adv;
        run(state.parsed ? state.parsed.raw : input.value, adv, { noScroll: true });
        // 重绘后把焦点还回同一输入框，便于连续调整多个屏蔽厚度
        const again = resultBox.querySelector(`input[data-adv="${key}"]`);
        if (again) { again.focus(); again.select(); }
      });
    });
    const reset = box.querySelector("#advReset");
    if (reset) reset.addEventListener("click", () => {
      state.overrides = {};
      run(state.parsed ? state.parsed.raw : input.value, {}, { noScroll: true });
    });
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------------- 标准数据表 ---------------- */
  const sectionList = Object.keys(G.CONDUCTOR).map(Number).sort((a, b) => a - b);

  function insGrid(partData) {
    const cols = [];
    Object.keys(partData.insulation).forEach(type => {
      Object.keys(partData.insulation[type]).forEach(u => {
        cols.push({ type, u, table: partData.insulation[type][u] });
      });
    });
    const head = `<tr><th>导体标称截面 (mm²)</th>${cols.map(c => `<th>${c.u} kV<br><span style="font-weight:400;opacity:.85">${c.type === "XLPE" ? "XLPE" : "PVC"}</span></th>`).join("")}</tr>`;
    const rows = sectionList.map(s => {
      const cells = cols.map(c => {
        const e = G.lookupInsulation(c.table, s);
        return `<td class="num">${e ? fmt(e.t, 1) : "—"}</td>`;
      }).join("");
      return `<tr><td class="num"><b>${s}</b></td>${cells}</tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="tbl"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
      <p class="muted">注：标称厚度单位 mm；表格按导体标称截面区间给出，同一区间内取值相同。</p>`;
  }

  function conductorTable() {
    const rows = sectionList.map(s => {
      const c = G.CONDUCTOR[s];
      return `<tr><td class="num"><b>${s}</b></td><td class="num">${fmt(c.dL, 1)}</td><td class="num">${c.rdcCu}</td><td class="num">${c.rdcAl}</td></tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>标称截面 (mm²)</th><th>导体假定直径 dL (mm)</th><th>铜导体 20℃ 直流电阻 (Ω/km)</th><th>铝导体 20℃ 直流电阻 (Ω/km)</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="muted">dL = 1.13 × √S（附录 A 假定值）；直流电阻为 GB/T 3956 中第 2 种绞合导体最大值参考。</p>`;
  }

  function armorTables() {
    const tape = G.STEEL_TAPE.map(r => `<tr><td class="num">≤ ${r.dMax === 999 ? "—" : r.dMax}</td><td class="num">${fmt(r.t, 2)}</td></tr>`).join("");
    const wire = G.STEEL_WIRE.map(r => `<tr><td class="num">≤ ${r.dMax === 999 ? "—" : r.dMax}</td><td class="num">${fmt(r.t, 2)}</td></tr>`).join("");
    return `
      <div class="acc-grid">
        <div class="acc-card">
          <h4>双钢带铠装 钢带标称厚度</h4>
          <div class="table-wrap"><table class="tbl" style="min-width:0">
            <thead><tr><th>铠装前假定直径 (mm)</th><th>钢带厚度 (mm)</th></tr></thead>
            <tbody>${tape}</tbody></table></div>
        </div>
        <div class="acc-card">
          <h4>钢丝铠装 钢丝标称直径</h4>
          <div class="table-wrap"><table class="tbl" style="min-width:0">
            <thead><tr><th>铠装前假定直径 (mm)</th><th>钢丝直径 (mm)</th></tr></thead>
            <tbody>${wire}</tbody></table></div>
        </div>
      </div>
      <p class="muted">钢带、钢丝厚度按铠装前假定直径查表；铠装后直径按双钢带 2 层、钢丝 1 层估算。</p>`;
  }

  function layCoefTable() {
    const rows = Object.keys(G.LAY_COEF).map(k => `<tr><td class="num">${k}</td><td class="num">${fmt(G.LAY_COEF[k], 2)}</td></tr>`).join("");
    return `<div class="table-wrap"><table class="tbl" style="min-width:0">
      <thead><tr><th>芯数</th><th>成缆系数 k</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function formulaTable() {
    return `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>项目</th><th>计算式</th><th>说明</th></tr></thead>
      <tbody>
        <tr><td>导体假定直径</td><td class="num">dL = 1.13 × √S</td><td>S 为导体标称截面 mm²</td></tr>
        <tr><td>绝缘线芯假定直径</td><td class="num">D_c = dL + 2t<sub>导体屏蔽</sub> + 2t<sub>绝缘</sub> + 2t<sub>绝缘屏蔽</sub> + 2t<sub>金属屏蔽</sub></td><td>无屏蔽电缆仅计绝缘厚度；不等截面时副芯按自身截面查 t<sub>绝缘</sub>，分别得 D_c1、D_c2…</td></tr>
        <tr><td>缆芯假定直径</td><td class="num">等截面：D_f = k × D_c<br>不等截面：D_f = k × Σ(n<sub>i</sub> · D<sub>ci</sub>) / N</td><td>k 为成缆系数，按总芯数取值（单芯 k = 1）；N = Σn<sub>i</sub>，n<sub>i</sub> 为第 i 种截面的芯数</td></tr>
        <tr><td>内衬层（A.2.4）</td><td class="num">D_B = D_f + 2 t_B；t_B = 0.4（D_f ≤ 40），0.6（D_f > 40）</td><td>多芯电缆无论有无内衬层（挤包或绕包）、单芯电缆无论挤包还是绕包均计入</td></tr>
        <tr><td>包带垫层（A.2.8）</td><td class="num">D_Lb = D_Ulb + 2 t_Lb；t_Lb = 1.5</td><td>铅套电缆在铠装 / 外护套下施加，12.3.4</td></tr>
        <tr><td>附加垫层（A.2.9）</td><td class="num">附加垫层下假定直径 &gt; 29.0 时，直径 +1.0</td><td>金属带铠装电缆，加在内衬层外（表 A.4）</td></tr>
        <tr><td>铠装（A.2.10）</td><td class="num">双钢带：D_x = D_A + 4 t_A<br>金属丝：D_x = D_A + 2 t_A + 2 t_w</td><td>t_A 按 D_A 查表；t_w 为反向螺旋扎带厚度，＞0.3 mm 时才计入</td></tr>
        <tr><td>外护套厚度（13.3）</td><td class="num">t_s = 0.035 D_os + 1.0，修约 0.1<br>＜1.4（单芯）取 1.4；＜1.8（多芯）取 1.8</td><td>D_os 为挤包护套前电缆的假定直径</td></tr>
        <tr><td>电缆假定外径</td><td class="num">Dₑ = D_os + 2 t_s</td><td>D_os 为挤包护套前假定直径</td></tr>
        <tr><td>绝缘最薄点</td><td class="num">≥ 0.9 t − 0.1</td><td>t 为绝缘标称厚度</td></tr>
        <tr><td>护套最薄点</td><td class="num">无铠装 ≥ 0.85 t − 0.1；有铠装 ≥ 0.8 t − 0.2</td><td>t 为护套标称厚度</td></tr>
        <tr><td>同心导体 / 金属屏蔽直径增加值</td><td class="num">查表 A.3（按标称截面）</td><td>单芯同心导体计入 Dᵢ；多芯同心导体包覆在内衬层外</td></tr>
        <tr><td>铅套标称厚度</td><td class="num">t_pb = 0.03 D + 0.7，修约 0.1，且 ≥ 1.2</td><td>D 为铅套前假定直径（第 11 章）</td></tr>
        <tr><td>铅套最薄点</td><td class="num">≥ 0.95 t_pb − 0.1</td><td>t_pb 为铅套标称厚度</td></tr>
      </tbody></table></div>`;
  }

  function screenIncreaseTable() {
    const rows = G.SCREEN_INCREASE.map(r => `<tr><td class="num">${r.s}</td><td class="num">${fmt(r.add, 1)}</td></tr>`).join("");
    return `<div class="table-wrap"><table class="tbl" style="min-width:0">
      <thead><tr><th>同心导体 / 金属屏蔽标称截面 (mm²)</th><th>假定直径增加值 (mm)</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="muted">表 A.3：标称截面介于两数之间时取较大档；未指定同心导体截面时按主芯截面一半取表列规格。</p>`;
  }

  function leadSheathTable() {
    const rows = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(D => {
      const ls = G.leadSheath(D);
      return `<tr><td class="num">${D}</td><td class="num">${fmt(ls.raw, 2)}</td><td class="num"><b>${fmt(ls.thickness, 1)}</b></td><td class="num">${fmt(G.minLeadSheath(ls.thickness), 2)}</td></tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="tbl" style="min-width:0">
      <thead><tr><th>铅套前假定直径 D (mm)</th><th>0.03D+0.7</th><th>标称厚度 t_pb (mm)</th><th>最薄点 0.95t−0.1 (mm)</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="muted">标称厚度修约到 0.1 mm，计算值小于 1.2 mm 时取 1.2 mm（第 11 章）。</p>`;
  }

  function renderDataTables(partKey) {
    const box = $("#dataTables");
    if (partKey === "common") {
      box.innerHTML = `
        <div class="data-block">
          <h3>导体尺寸与假定直径 <span class="tag">GB/T 3956 / 附录 A</span></h3>
          ${conductorTable()}
        </div>
        <div class="data-block">
          <h3>成缆系数 k <span class="tag">附录 A</span></h3>
          ${layCoefTable()}
        </div>
        <div class="data-block">
          <h3>假定值计算公式汇总 <span class="tag">附录 A</span></h3>
          ${formulaTable()}
        </div>
        <div class="data-block">
          <h3>铠装厚度 <span class="tag">12706.1 表 10 / 表 11</span></h3>
          ${armorTables()}
        </div>
        <div class="data-block">
          <h3>同心导体 / 金属屏蔽直径增加值 <span class="tag">附录 A 表 A.3</span></h3>
          ${screenIncreaseTable()}
        </div>
        <div class="data-block">
          <h3>铅套标称厚度 <span class="tag">12706.1 第 11 章</span></h3>
          ${leadSheathTable()}
        </div>`;
      return;
    }

    const pd = G["PART" + partKey];
    const extra = partKey === "1"
      ? `<div class="data-block"><h3>铠装厚度 <span class="tag">表 10 / 表 11</span></h3>${armorTables()}</div>`
      : `<div class="data-block"><h3>屏蔽假定厚度（可调参数） <span class="tag">${pd.name}</span></h3>
          <div class="table-wrap"><table class="tbl" style="min-width:0">
            <thead><tr><th>屏蔽层</th><th>假定厚度 (mm)</th><th>说明</th></tr></thead>
            <tbody>
              <tr><td>导体屏蔽</td><td class="num">${fmt(pd.screen.conductor, 1)}</td><td>挤包半导电层</td></tr>
              <tr><td>绝缘屏蔽</td><td class="num">${fmt(pd.screen.insulation, 1)}</td><td>可剥离 / 不可剥离半导电层</td></tr>
              <tr><td>金属屏蔽</td><td class="num">${fmt(pd.screen.metal, 1)}</td><td>铜带或铜丝屏蔽</td></tr>
            </tbody></table></div>
          <p class="muted">金属屏蔽标称截面积常用值：${(pd.screenSection || []).join("、")} mm²。</p>
        </div>`;

    box.innerHTML = `
      <div class="data-block">
        <h3>绝缘标称厚度 <span class="tag">${pd.name}</span></h3>
        ${insGrid(pd)}
      </div>
      ${extra}
      <div class="data-block">
        <h3>假定值计算公式 <span class="tag">附录 A</span></h3>
        ${formulaTable()}
      </div>
      <div class="data-block">
        <h3>导体尺寸与假定直径 <span class="tag">GB/T 3956</span></h3>
        ${conductorTable()}
      </div>
      <div class="data-block">
        <h3>同心导体 / 金属屏蔽直径增加值 <span class="tag">附录 A 表 A.3</span></h3>
        ${screenIncreaseTable()}
      </div>
      <div class="data-block">
        <h3>铅套标称厚度 <span class="tag">12706.1 第 11 章</span></h3>
        ${leadSheathTable()}
      </div>`;
  }

  $$("#dataSubtabs .subtab").forEach(btn => {
    btn.addEventListener("click", () => {
      $$("#dataSubtabs .subtab").forEach(b => b.classList.toggle("active", b === btn));
      renderDataTables(btn.dataset.part);
    });
  });

  /* ---------------- 12706.4 附件 ---------------- */
  function renderAcc() {
    const p = G.PART4;
    const list = (items) => `<ul>${items.map(i => `<li><b>${escapeHtml(i.name)}</b>：${escapeHtml(i.desc)}</li>`).join("")}</ul>`;
    $("#accContent").innerHTML = `
      <p><b>适用范围：</b>${escapeHtml(p.scope)}</p>
      <p class="muted">适用电压等级：${p.voltages.join("、")} kV</p>

      <h3>附件种类</h3>
      <div class="acc-grid">
        ${p.accessoryTypes.map(t => `<div class="acc-card"><span class="acc-num">${escapeHtml(t.key)}</span><p>${escapeHtml(t.desc)}</p></div>`).join("")}
      </div>

      <h3>试验项目</h3>
      <div class="acc-grid">
        <div class="acc-card">
          <h4>例行试验（每件产品）</h4>
          ${list(p.routine)}
        </div>
        <div class="acc-card">
          <h4>抽样试验</h4>
          ${list(p.sample)}
        </div>
      </div>

      <h3>型式试验 / 预鉴定试验主要项目</h3>
      <div class="acc-grid">
        ${p.type.map(t => `<div class="acc-card"><h4>${escapeHtml(t.name)}</h4><p>${escapeHtml(t.desc)}</p></div>`).join("")}
      </div>

      <div class="note-warn">
        ${p.notes.map(n => "• " + escapeHtml(n)).join("<br>")}
      </div>`;
  }

  /* ---------------- 初始化 ---------------- */
  renderDataTables("1");
  renderAcc();

  // 默认示例
  input.value = "YJV 0.6/1 3×25+1×16";
  run(input.value, {}, { noScroll: true });
})();
