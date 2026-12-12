"use strict";
(function (root) {
  const TYPES = { topic: "原理专题", experiment: "教学演示", code:"代码范例", manual:"硬件手册", faq:"故障问答" };
  const norm = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function contains(text, raw) {
    const term = norm(raw);
    if (!term) return false;
    if (/^[a-z0-9][a-z0-9 ._+-]*[a-z0-9+#]$|^[a-z]$/.test(term)) {
      return new RegExp("(?:^|[^a-z0-9])" + escapeRe(term) + "(?=$|[^a-z0-9])").test(text);
    }
    return text.includes(term);
  }
  const explicitNegation = /(?:不是|并非|排除|未出现|不涉及|并不|未观察到|确认无|(?:没有|没|无|不)(?:出现|发生)?\s*(?:(?:电流|adc|转速|电压|温度)\s*)?(?=过流|欠压|过压|平顶|削顶|振铃|振动|抖(?:动)?|尖峰|丢帧|漏采|失步|问题)|\bnot\b|\bwithout\b)/;
  function scopeInput(text) {
    // Equipment absence is an operating distinction (“没有编码器” → 无感), not an excluded symptom.
    const qualified = text.replace(/(?:没有|没装|未装|不用|不装|无)(?:位置)?编码器|\bwithout (?:an? )?encoder\b/g,"无感");
    const query = qualified.replace(/是不是|会不会|能不能/g, " ")
      .replace(/(不是[^，,。；;是]{1,18})是(?=[^，,。；;]{0,10}(?:母线|过流|过压|欠压|转速|电流|振动|振铃|平顶|尖峰))/g,"$1，而是")
      .replace(/((?:没问题|正常))(?=高速|低速|加速|减速|起动|启动|闭环)/g,"$1，");
    const clauses = query.split(/[,，;；。]|但是|但|而是|却|(?<=\s)but(?=\s)/);
    const excluded = part => /(?:和|与|跟).{1,30}无关\s*$/.test(part.trim());
    const negative=clauses.some(part=>explicitNegation.test(part)||excluded(part));
    const positive=clauses.map(part=>{
      if(excluded(part)) return part.replace(/(?:和|与|跟).{1,30}无关\s*$/, "");
      if(!explicitNegation.test(part)) return part;
      const prefix=part.split(explicitNegation)[0];
      return /(?:(?:有|出现|测到|看到|记录到|想|要|查)\s*\S|代码|源码)/.test(prefix) ? prefix : "";
    }).join(" ").trim();
    return {positive, negative, qualified};
  }
  const detectNegation = value => scopeInput(norm(value)).negative;
  const unique = arr => [...new Set(arr.filter(Boolean))];
  function scoreRoute(route, query, literal) {
    if ((route.excludeTerms || []).some(term => contains(query, term))) return null;
    const groups = route.groups || [];
    if (groups.length && !groups.every(group => group.some(term => contains(query, term)))) return null;
    const picks = unique([...(route.terms || []), ...groups.flat()])
      .filter(term => contains(query, term)).sort((a, b) => norm(b).length - norm(a).length);
    const matches = picks.filter((term, i) => !picks.slice(0, i).some(longer => contains(norm(longer), term)));
    if (!matches.length) return null;
    const longest = norm(matches[0]);
    const ascii = !/[\p{Script=Han}]/u.test(longest);
    let score = 4 + Math.min(16, longest.length * (ascii ? 1 : 2)) + Math.min(9, (matches.length - 1) * 3) + groups.length * 4;
    if (literal === longest) score += 9;
    const supporting = (route.supportingTerms || []).filter(term => contains(query, term)).length;
    score += Math.min(8, supporting * 2);
    return { route, matches, score };
  }
  const EQUIVALENTS = [
    ["fft","dft","傅里叶","频谱"], ["adc","模数转换"], ["pwm","脉宽调制"],
    ["死区","deadtime","dead time"], ["无感","sensorless","无位置传感","无传感"],
    ["抗饱和","anti windup","anti-windup","抗积分饱和"], ["过零","跨零","回卷"],
    ["低通","low pass","lowpass"], ["svpwm","空间矢量调制"], ["电驱","电动模式"],
    ["mpc","模型预测控制"], ["编码器","encoder"], ["母线","vdc"], ["旋变","resolver"]
  ];
  const OMIT = new Set(["为什么", "怎么", "如何", "还是", "请问", "有没有", "怎么办", "问题", "方法", "哪种", "需要", "这个", "什么", "一下", "想看", "motor", "the", "for", "with", "use", "how", "not"]);
  function getTokens(query, lexicon) {
    const latin = query.match(/[a-z][a-z0-9_+-]*/g) || [];
    const cn = lexicon.filter(term => /[\p{Script=Han}]/u.test(term) && term.length >= 2 && contains(query, term));
    const clauses = query.split(/[\s,，。?？、;；:：]+/).filter(s => /^[\p{Script=Han}]{2,9}$/u.test(s));
    const source = unique([...latin, ...cn, ...clauses.filter(clause => !cn.some(term => clause.includes(term)))]).filter(term => !OMIT.has(term));
    return source.map(term => ({term, aliases:EQUIVALENTS.find(group => group.includes(term)) || [term]}));
  }
  function makeSearch(data) {
    const items = data.items.map(item => {
      const title = norm(item.title), tags = (item.tags || []).map(norm);
      return {item, title, tags, info: norm([item.category, item.summary, item.searchText].join(" "))};
    });
    const lexicon = unique([
      ...items.flatMap(row => row.tags), ...EQUIVALENTS.flat(), ...data.routes.flatMap(route => [
        ...(route.terms || []), ...(route.groups || []).flat(), ...(route.supportingTerms || [])
      ].map(norm))
    ]);
    const byId = new Map(data.items.map(item => [item.id, item]));
    function search(input) {
      const literal = norm(input).slice(0, 200);
      if (!literal) return {mode:"empty", routes:[], results:[]};
      const specific = items.filter(row=>row.title===literal && row.item.id.startsWith("knowledge:"));
      if (specific.length) {
        return {mode:"references", routes:[], missing:[], results:specific.map(({item})=>
          ({item, exact:true, matches:[], hint:null, score:100}))};
      }
      const {positive,negative,qualified}=scopeInput(literal);
      const query=negative?positive:qualified;
      if (!query) return {mode:"context", routes:[], results:[]};
      const missing = (data.coverageLimits || []).filter(entry => entry.groups?.length
        ? entry.groups.every(group=>group.some(name=>contains(query,name)))
        : entry.names?.some(name=>contains(query,name)));
      const candidates = data.routes.map(route => scoreRoute(route,query,query)).filter(Boolean)
        .sort((a,b) => b.score-a.score || a.route.id.localeCompare(b.route.id));
      const routed = missing.length ? [] : candidates.filter((entry,i) => i < 3 && entry.score >= 13 && entry.score >= candidates[0].score - 8);
      const routes = negative ? [] : routed;
      const boost = new Map();
      routed.forEach((entry, ri) => entry.route.targets.forEach((target,i) => {
        const strength = Math.max(12, 63 - 13 * ri - 7 * i);
        if (strength > (boost.get(target.id)?.strength || 0)) boost.set(target.id, {strength, href:target.href});
      }));
      const tokens = getTokens(query,lexicon);
      const results = (missing.length ? unique(missing.flatMap(entry=>entry.related||[])).map(id=>byId.get(id)).filter(Boolean)
        .map(item=>({item, exact:false, matches:[], hint:null, score:0})) : items.map(row => {
        const exact = contains(row.title, query) || row.tags.includes(query);
        const matches = tokens.flatMap(({term, aliases}) => {
          let strength = 0;
          if (aliases.some(alias => contains(row.title,alias))) strength=9;
          else if (aliases.some(alias => row.tags.some(tag => contains(tag,alias)))) strength=6;
          else if (aliases.some(alias => contains(row.info,alias))) strength=2;
          return strength ? [{term,strength}] : [];
        });
        const hint = boost.get(row.item.id);
        const independent = matches.filter(m=> !matches.some(other=>other.term!==m.term && other.strength>=m.strength && other.term.includes(m.term)));
        const score= (exact ? 24 : 0) + independent.reduce((acc,x) => acc+x.strength,0) + (hint?.strength || 0);
        return {item:row.item, exact, matches:independent, hint, score};
      }).filter(entry => entry.exact || entry.hint || entry.matches.some(m => m.strength >= 6) || entry.matches.length >= 2)
        .sort((a,b) => b.score-a.score || a.item.id.localeCompare(b.item.id))).slice(0,24);
      const mode = missing.length ? "partial" : negative ? "context" : routes.length > 1 ? "clarify" : routes.length ? "route" : results.length ? "references" : "none";
      return {mode, routes, results, missing};
    }
    return {byId, search};
  }
  if (typeof module === "object" && module.exports) module.exports = {makeSearch,contains,detectNegation,norm};
  if (!root.document) return;
  const D=root.document, find=id=>D.getElementById(id);
  const form=find("request-form"), field=find("request-q"), status=find("request-status"), results=find("request-results");
  if (!form || !field || !status || !results) return;
  const rawData=root.MotorRequestData;
  if (!rawData || !Array.isArray(rawData.items) || !Array.isArray(rawData.routes)) {
    status.textContent="索引暂时无法载入，请检查网络连接后刷新页面，也可以直接浏览目录。";
    form.addEventListener("submit",e=>e.preventDefault());
    return;
  }
  const engine=makeSearch(rawData);
  let state={mode:"empty",routes:[],results:[]}, type="all", limit=8;
  const el=(tag,text,cls)=>{
    const node=D.createElement(tag);
    if (text) node.textContent=text;
    if (cls) node.className=cls;
    return node;
  };
  function isLocal(url) {
    return typeof url === "string" && /^(?:\.\/|\.\.\/)[a-z0-9/_-]+\.html(?:[?#][^\s\\]*)?$/i.test(url);
  }
  function link(title,url) {
    if (!isLocal(url)) return el("span",title);
    const a=el("a",title);
    a.href=url;
    return a;
  }
  function renderCard({item,matches,hint}) {
    const card=el("article",null,"req-card");
    card.append(el("div",TYPES[item.type]+(item.category?" / "+item.category:""),"req-meta"));
    const h=el("h3");h.append(link(item.title,hint?.href || item.href));card.append(h,el("p",item.summary));
    if (matches.length) card.append(el("p","匹配词 · "+matches.slice(0,4).map(m=>m.term).join("、"),"req-meta"));
    return card;
  }
  function render() {
    results.replaceChildren();
    const shown=state.results.filter(row=>type==="all"||type===row.item.type);
    const notes=(state.missing||[]).map(entry=>entry.note).join(" ");
    const count=shown.length?"找到 "+shown.length+" 条资料。":"";
    status.textContent=state.mode==="empty"?"可以搜「死区」「MPC」等术语。":(notes+" "+count).trim();
    if (state.mode==="empty") return;
    if (shown.length) {
      const grid=el("div",null,"req-grid");shown.slice(0,limit).forEach(row=>grid.append(renderCard(row)));results.append(grid);
      if(shown.length>limit){
        const more=el("button","继续显示资料","req-refine");more.type="button";
        more.addEventListener("click",()=>{limit+=8;render();results.querySelectorAll(".req-card")[limit-8]?.querySelector("a")?.focus();});results.append(more);
      }
    } else if (state.mode!=="empty"){
      const empty=el("div",null,"req-empty");
      empty.append(el("h3",type==="all"?"暂无匹配结果":"该类型暂无匹配"),
        el("p",type==="all"?"可尝试换一个术语，或按发生阶段和信号查找。":"切回「全部」，或换一个术语。"));
      empty.append(link("打开完整目录","./index.html#catalog"));
      results.append(empty);
    }
  }
  function run(value,focusResults=false){
    const query=String(value||"").trim().slice(0,200);
    field.value=query;limit=8;state=engine.search(query);
    render();
    if (focusResults) {
      const title=find("result-title");
      title.setAttribute("tabindex","-1");
      title.focus();
    }
  }
  form.addEventListener("submit",event=>{event.preventDefault();run(field.value,true);});
  field.addEventListener("search",()=>{if(!field.value)run("");});
  D.querySelectorAll("#request-examples button").forEach(button=>button.addEventListener("click",()=>run(button.textContent,true)));
  for (const type of ["code","manual","faq"]) {
    if (!rawData.items.some(item => item.type===type)) continue;
    const button=el("button",TYPES[type]);
    button.type="button";button.dataset.type=type;button.setAttribute("aria-pressed","false");
    D.querySelector(".request-filters")?.append(button);
  }
  D.querySelectorAll(".request-filters [data-type]").forEach(button=>button.addEventListener("click",()=>{
    type=button.dataset.type;limit=8;
    D.querySelectorAll(".request-filters [data-type]").forEach(other=>other.setAttribute("aria-pressed",String(other===button)));
    render();
  }));
  const hash=root.location.hash;
  const initial=(hash.startsWith("#q=")?new URLSearchParams(hash.slice(1)).get("q"):null)
    ||new URLSearchParams(root.location.search).get("q");
  if (initial) run(initial);
})(typeof window === "object" ? window : globalThis);
