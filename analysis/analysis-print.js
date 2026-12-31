/* Assemble the current plot and the measurement conditions entirely in this tab.
   No file name is added. Use text nodes and canvas drawing, never user HTML. */
(()=>{
  'use strict';
  const $=s=>document.querySelector(s);
  const all=s=>Array.from(document.querySelectorAll(s));
  const get=id=>document.getElementById(id);
  const clean=s=>String(s??'').trim().replace(/\s+/gu,' ');
  const text=sel=>clean($(sel)?.innerText||$(sel)?.textContent);
  const value=id=>get(id)?.value||'';
  const option=id=>clean(get(id)?.selectedOptions[0]?.textContent);
  const exists=e=>!!e&&e.getClientRects().length>0;
  const visible=sel=>exists($(sel));
  const join=items=>items.filter(Boolean).join('    ·    ');
  const desk=document.body.dataset.drive, tool=document.body.dataset.measurement;
  const scope=get('scope-plot');
  const kind=desk||tool||(scope?'scope':'fft');
  const reference=get(desk?'dr-export':tool?'measure-export':scope?'save':'rs-export');
  if(!reference||!get('main'))return;
  const title=text('main h1')||'运行记录';
  const fallback='请先计算结果，再保存分析图。';
  const metricList=selector=>all(selector+' > div').map(row=>Array.from(row.children)
    .map(n=>clean(n.innerText||n.textContent)).slice(0,2)).filter(row=>row.length===2);
  const selected=(prefix,keys)=>keys.map(n=>option(prefix+n)).filter(s=>s&&s!=='未选取').join('、');
  function driveConditions(){
    const cond=[];
    if(desk==='run-compare'){
      cond.push(join([option('dr-mode'),option('dr-align'),
        visible('#dr-nth')?'第 '+value('dr-nth')+' 次事件':'',
        visible('#dr-hold')?'持续 '+value('dr-hold')+' 点':'']));
      for(const key of ['A','B']){
        const prefix='dr-'+key+'-';
        cond.push(key+'　'+join([selected(prefix,visible('#'+prefix+'ref')?['ref','fb']:['fb']),
          visible('#'+prefix+'event')?'触发列 '+option(prefix+'event')+'，阈值 '+value(prefix+'threshold'):'']));
      }
    }else{
      cond.push(join([option('dr-mode'),text('#dr-config-note')]));
      if(desk==='sweep-response'&&value('dr-mode')==='table'){
        cond.push(text('#dr-info'));
      }else if(desk==='sweep-response'){
        cond.push(join([selected('dr-',['ref','fb',...(value('dr-mode')==='tones'?['tone']:[]),'limited']),
          '筛选值 '+value('dr-limit')+'%']));
      }else if(desk==='current-loop'){
        if(value('dr-mode')==='angle'){
          cond.push(join(['转速 '+option('dr-fit-speed'),'参考 '+option('dr-fit-reference')+'（'+option('dr-fit-ref-unit')+'）',
            '待测 '+option('dr-fit-sensor')+'（'+option('dr-fit-meas-unit')+'）',
            value('dr-fit-steady')!=='-1'?'稳速标志 '+option('dr-fit-steady'):'']));
        }else if(value('dr-mode')==='abc'){
          const list=['ia','ib'];
          if(!get('dr-reconstruct').checked)list.push('ic');
          list.push('angle','id','iq');
          cond.push(join([selected('dr-abc-',list),value('dr-angle-kind')==='mechanical'?'极对数 '+value('dr-poles'):'']));
        }else{
          cond.push(join([selected('dr-',['iqRef','iq','idRef','id','ud','uq','bus','limited']),
            !get('dr-source').disabled?option('dr-source')+'，关注阈值 '+value('dr-warning')+'%':'']));
        }
      }else if(desk==='pwm-timing'&&value('dr-mode')==='edges'){
        cond.push(join(['上路 '+option('dr-gateH'),'下路 '+option('dr-gateL')]));
      }else{
        const checks=[];
        if(value('dr-mode')!=='update')checks.push('起采延迟 '+value('dr-latency')+' μs',
          '计数步长 '+value('dr-tick')+' ns',value('dr-hold')==='-1'?'采集时长 '+value('dr-duration')+' μs':'');
        if(value('dr-mode')!=='sample')checks.push('写入预留 '+value('dr-setup')+' μs',
          value('dr-loaded')!=='-1'?'装载容差 ±'+value('dr-tolerance')+' μs':'');
        cond.push(join(checks));
      }
    }
    return cond;
  }
  function snapshot(useSheet=false){
    if(!useSheet&&reference.disabled)throw Error(fallback);
    const spec={name:title,subtitle:'',conditions:[],figures:[],readout:'',metrics:[],foot:[]};
    const origins=all('.csv-origin').map(n=>clean(n.textContent)).filter(Boolean);
    const synthetic=origins.filter(s=>/(?:^|·\s*)(?:内置)?合成样例/.test(s));
    spec.origin=synthetic.length?(origins.length===synthetic.length?'合成样例':'含合成样例'):'导入记录';
    if(useSheet==='energy'){
      if(!visible('#pw-out #pw-plot svg'))throw Error(fallback);
      spec.name='直流端功率与能量';
      spec.conditions=[text('#pw-span'),text('#pw-info')];
      spec.metrics=metricList('#pw-values');
      spec.figures=[$('#pw-plot svg')];
      spec.readout=join(['图中时段 '+text('#pw-plot [data-window-span]'),'游标 '+text('#pw-plot output')]);
      spec.foot=[text('#pw-summary'),text('#pw-warning')];
      spec.footer='能量在标明的整个积分区间内计算，曲线缩放不截断积分。正功率表示取电。';
    }else if(useSheet){
      if(!visible('#dt-frequency-view[data-sheet] svg'))throw Error(fallback);
      spec.origin=get('dt-frequency-view').dataset.sheet==='example'?'合成样例':'导入汇总表';
      spec.name='等效死区 · 多频汇总';
      spec.conditions=[join([text('#dt-domain'),'母线 '+value('dt-bus')+' V','上管指令 '+value('dt-duty')+'%'])];
      spec.metrics=metricList('#dt-values');
      spec.figures=[$('#dt-frequency-view svg')];
      spec.foot=[text('#dt-summary'),text('#dt-warning'),text('#dt-frequency-view .dt-method')];
      spec.footer='按各档载波频率的正、负向电压均值计算，未使用时域记录。';
    }else if(desk){
      if(!visible('#dr-results'))throw Error(fallback);
      spec.name=text('#dr-title')||title;
      spec.subtitle=text('#dr-finding');
      spec.conditions=driveConditions();
      spec.metrics=metricList('#dr-metrics');
      spec.figures=[$('.dr-plot-svg')];
      spec.readout=join(['游标 '+text('#dr-plot output'),'视窗 '+text('[data-window-span]')]);
      if(desk==='run-compare'){
        spec.foot.push(text('#dr-pair-time'),(value('dr-mode')==='tracking'?'给定以虚线表示。':'')+'两次记录各用自己的采样时刻，指标取共同区间。');
      }else if(desk==='sweep-response'){
        spec.readout=join(['频点 '+text('#dr-plot output'),text('[data-window-span]')]);
        if(visible('#dr-overlay-reading')){
          spec.origin=spec.origin==='合成样例'?'合成样例与导入表':'导入记录与对照表';
          spec.foot.push('主记录 A 为实线，对照 B 为虚线。指标和交点取自 A。'+text('#dr-overlay-reading'));
        }
        spec.foot.push(text('#dr-inspector .dr-footnote'),'相位为反馈减给定，单位为度。闭环曲线无法直接给出开环相位裕度。');
      }else if(desk==='current-loop'&&value('dr-mode')==='angle'){
        spec.readout=text('#dr-inspector .fit-sample');
        spec.foot.push(text('#dr-inspector .dr-footnote'),'青色为正转，橙色为反转。固定角差取参考电角减待测电角，时延为正表示待测角滞后。');
      }else if(desk==='pwm-timing'&&value('dr-mode')==='edges'){
        spec.edgePanels=true;
        spec.figures.push(...all('.edge-plots > svg'));
        if(spec.figures.length!==3)throw Error(fallback);
        spec.foot.push(text('#dr-inspector h3')+' · '+text('#dr-inspector .dr-footnote'),
          '两图以撤销逻辑信号的门限交点为零。界限仅含采样区间和输入的相对时差。不可据此判定功率管直通、调整互锁或换算电压误差。');
      }else if(desk==='pwm-timing'){
        spec.foot.push(text('#dr-inspector h3'),...all('.dr-time-zoom .dr-action-note').map(el=>clean(el.textContent)));
      }else{
        spec.foot.push(value('dr-mode')==='abc'?'α 轴与 A 相同向，采用幅值不变变换。':'跟踪误差取给定减反馈，均方根误差按时间加权。');
      }
    }else if(tool){
      if(!visible('#measure-results'))throw Error(fallback);
      const description=get('measure-summary');
      spec.subtitle=Array.from(description.childNodes,node=>clean(node.textContent)).filter(Boolean).join('　');
      spec.conditions=[text('#measure-status')];
      const cols=tool==='phase'?['a','b','c']:tool==='step'?['reference','signal']:['signal','shaft','kind'];
      const rl=tool==='step'&&get('measure-results').hasAttribute('data-rl');
      if(rl)spec.name='绕组辨识 · 支路 R、L';
      const load=tool==='step'&&get('measure-results').hasAttribute('data-load');
      if(load){
        spec.name='负载扰动 · 转速偏差与回稳时间';
        spec.conditions.push(join([option('load-signal'),option('load-event'),
          visible('#measure-load-case')?option('measure-load-case'):'']));
        const valid=all('#measure-events tbody tr').filter(row=>!row.querySelector('button:disabled'));
        if(valid.length>1&&valid.length<=4){
          spec.foot.push('同一选区 · 切换时刻 / s　负载　峰值偏差 / (r/min)　回稳时间 / ms　状态',
            ...valid.map(row=>join([0,1,3,5,7].map(i=>clean(row.cells[i].textContent)))));
        }
        spec.foot.push('负载切换样点为时间零点。转速偏差等于反馈减给定。',text('#measure-table .record-context p'));
      }
      const zero=tool==='phase'&&get('measure-results').hasAttribute('data-zero');
      if(zero)spec.name='电流采样 · '+(get('cal-verified').checked?'零点与噪声':'静态统计');
      const config=zero?join([option('cal-format'),get('cal-verified').checked?'已确认零电流':'未确认零电流']):tool==='phase'?'基波 '+(value('measure-frequency')?value('measure-frequency')+' Hz':'未指定'):
        tool==='order'&&visible('#emf-params')?'星形开路 · 极对数 '+value('emf-poles'):
        load?'允许偏差 ±'+value('load-band')+' r/min · 保持 '+value('load-hold')+' ms':rl?'稳态窗口各 '+value('rl-zone')+'% · 波动限值 '+value('rl-limit')+'%':tool==='step'?'调节带 ±'+value('measure-band')+'% · 最短保持 '+value('measure-hold')+' ms':option('measure-window');
      spec.conditions.push(join([selected('measure-',cols),config]));
      spec.metrics=metricList('#measure-metrics');
      spec.figures=[get('measure-plot')];
      spec.readout=zero?text('#measure-legend'):text('#measure-legend').split(/请|拖动|将指针|放大|显示全/)[0];
      if(rl){
        spec.readout=join([text('.measurement-chart figcaption'),text('#measure-legend span')]);
        spec.foot.push('平台均值（区间 ms、电压 V、电流 A）　'+
          all('#measure-table tbody tr').map(row=>join(Array.from(row.cells).map(c=>clean(c.textContent)))).join('　／　'),
          join(all('#rl-cross button').map(btn=>clean(btn.firstChild.textContent)+'　'+clean(btn.lastChild.textContent))),
          text('#measure-table .record-context p'),'已确认静止且电压、电流取自同一支路。读数为该接线、转子位置和电流附近的等效值。');
      }
      if(tool==='step'&&!load&&!rl){
        if(visible('#measure-step-case'))spec.conditions.push('合成工况　'+option('measure-step-case'));
        if(visible('#measure-flag')&&value('measure-flag')!=='-1')
          spec.conditions.push('限幅标志　'+option('measure-flag')+'　·　橙条为标志置位的区间');
        spec.foot.push(join(all('#measure-table .record-crossings div').map(row=>join(Array.from(row.children).map(c=>clean(c.textContent))))),
          ...all('#measure-table .record-context p, #measure-table .crossing-note').map(c=>clean(c.textContent)));
      }
      if(tool==='phase'&&visible('#measure-phase-case'))spec.conditions.push('合成工况　'+option('measure-phase-case'));
      if(tool==='phase'&&get('measure-results').hasAttribute('data-sequence')){
        spec.name='三相电流 · 谐波相序与旋向';
        spec.conditions.push(join(['同步轴 '+option('measure-direction'),'拟合至第 '+all('#measure-table tbody tr').length+' 次']));
        spec.readout=join([text('#measure-legend strong'),text('#measure-legend span')]);
        spec.foot.push(text('#measure-table caption')+'　'+join(all('#measure-table thead th').map(cell=>clean(cell.textContent))),
          ...all('#measure-table tbody tr:is(:first-child,.seq-active,.seq-pair)').map(row=>join(Array.from(row.cells).map(cell=>clean(cell.textContent)))),
          '柱长为单相有效值。定子系以 ABC 为正序，转到同步系后，频率正负表示相对于同步轴的旋向。');
      }else if(tool==='phase'){
        spec.foot.push('各相读数　'+join(all('#measure-table thead th').map(cell=>clean(cell.textContent))),...all('#measure-table tbody tr').slice(0,3).map(row=>join(Array.from(row.cells).map(cell=>clean(cell.textContent)))));
        if(visible('#phase-hint'))spec.foot.push(text('#phase-hint'));
      }
      else if(tool==='order'&&visible('#emf-params')){
        spec.name='开路反电动势 · 永磁磁链辨识';
        spec.readout=join([text('.measurement-chart figcaption'),text('#measure-legend span')]);
        spec.foot.push(...all('#measure-table tbody tr').map(row=>join(Array.from(row.cells).map(c=>clean(c.textContent)))),
          text('#measure-table .record-context p'),'三相基波对称。线电压常数按峰值计算，转矩常数按直轴电流为零时的交轴峰值电流计算。');
      }
      else if(tool==='order'&&visible('#order-frame')){
        spec.name='转速阶次谱 · 分段阶次图';
        spec.conditions.push(join(['最高请求阶次 '+value('order-max'),value('order-hz')?'参考频率 '+value('order-hz')+' Hz':'']));
        spec.readout=join([text('#order-where'),text('#order-point'),text('#order-window')]);
        spec.foot.push(text('#order-guide'),text('#order-hint'),'颜色表示相对全图最大峰值的分贝数。每行一窗，左侧为中心累计圈数，右侧为平均转速幅值。');
      }
      else if(tool==='order')spec.foot.push('主要峰值（机械阶次、峰值、转速折算频率）',
        ...all('#measure-table tbody tr').slice(0,3).map(row=>join(Array.from(row.cells).map(cell=>clean(cell.textContent)))));
    }else if(scope){
      const active=all('#channels input:checked').map(c=>{
        const row=c.closest('label');
        return [clean(row.textContent),row.querySelector('i').style.backgroundColor];
      });
      if(!active.length)throw Error('请先选择需要保存的波形通道。');
      spec.conditions=[join([text('#split-axis[aria-pressed=true]')||'叠加',active.length+' 个通道',
        visible('#pair-delta')&&text('#pair-delta').includes('Δt')?text('#pair-delta'):''])];
      spec.legend=active;
      spec.figures=[scope];
      const whose=visible('#pair-delta')?(get('move-a').getAttribute('aria-pressed')==='true'?'A':'B'):'';
      spec.readout=join([text('#reading>span:first-child'),whose?'活动游标 '+whose:'',
        ...all('#reading .scope-value').map(e=>clean(e.textContent))]);
      if(visible('#word-panel')&&visible('#word-output')){
        spec.name='故障时序与波形';
        spec.conditions.push(join([option('word-channel'),option('word-mode'),text('#word-origin')]));
        spec.foot.push(text('#word-summary'));
        if(visible('#word-bank'))spec.foot.push(text('#word-bank span'));
        if(visible('#word-list button[aria-pressed=true]')){
          const selected=$('#word-list button[aria-pressed=true]');
          spec.foot.push('选中变化　'+selected.title);
        }
      }else if(visible('#dt-values>div')&&visible('#dt-command-view')){
        spec.name='死区补偿 · 请求与装载核对';
        spec.conditions.push(join([text('#dt-domain'),'过零带 ±'+value('dt-band')+' A',
          '分辨限 '+value('dt-tolerance')+' 个百分点']),
          join(['判向 '+option('dt-sense'),'补偿前 '+option('dt-base'),'请求 '+option('dt-request'),'装载 '+option('dt-written')]));
        spec.metrics=metricList('#dt-values');
        spec.foot.push(text('#dt-summary'),text('#dt-warning'),
          join(all('#dt-command-view thead th').map(c=>clean(c.textContent))),
          ...all('#dt-command-view tbody tr').map(row=>join(Array.from(row.cells).map(c=>clean(c.textContent)))),
          text('#dt-command-view .dt-method'),'仅核对软件占空比，不能据此推断门极互锁时间。');
      }else if(visible('#dt-values>div')&&!visible('#dt-table-info')){
        spec.name=value('dt-mode')==='means'?'等效死区 · 多频复核':'等效死区 · 周期积分';
        spec.conditions.push(join([option('dt-mode'),text('#dt-domain'),
          value('dt-bus')+' V',value('dt-mode')==='trace'?value('dt-period')+' µs':'',value('dt-duty')+'%']));
        spec.metrics=metricList('#dt-values');
        spec.foot.push(text('#dt-summary'),text('#dt-warning'),text('#dt-frequency-view .dt-method'));
        if(visible('#dt-frequency-view svg')){
          spec.figures.push($('#dt-frequency-view svg'));
          spec.stack=true;
          spec.captions=['原始记录与当前游标','端点拟合与独立频点复核'];
        }else if(value('dt-mode')==='trace'){
          spec.conditions.push(join(['电压 '+option('dt-voltage'),'电流 '+option('dt-current'),
            '零区 ±'+value('dt-zero')+' A','幅值容差 '+value('dt-match')+'%','周期偏移 '+value('dt-offset')+' µs']));
          spec.foot.push('等效时间用于量化电压误差，不能直接作为上下管的互锁设置。');
        }
      }
      if(visible('#metrics tr')){
        spec.foot.push(text('#scope-stat-title'));
        for(const row of all('#metrics tr'))spec.foot.push(join(Array.from(row.cells).map(cell=>clean(cell.textContent))));
      }
    }else{
      if(!visible('#rs-result'))throw Error(fallback);
      spec.conditions=[join([option('rs-channel'),text('#rs-start-label'),option('rs-size'),option('rs-window'),
        get('rs-dc').checked?'已去均值':'保留直流',option('rs-scale')])];
      spec.metrics=metricList('#rs-badges');
      spec.figures=[get('rs-time'),get('rs-fft')];
      spec.captions=['时域窗口','单边幅值谱'];
      spec.readout='频点游标　'+text('#rs-bin-read');
      if(visible('#rs-h-readout')){
        spec.foot.push(join(metricList('#rs-h-results').map(([k,v])=>k+' '+v)));
        if(visible('#rs-h-order'))spec.foot.push(join([text('#rs-h-order'),text('#rs-h-detail')]));
      }else if(visible('#rs-peaks'))spec.foot.push('局部峰值　'+text('#rs-peaks'));
    }
    if(!spec.figures.every(exists))throw Error(fallback);
    return spec;
  }

  const paper='#ffffff',ink='#102f37',muted='#3f5f63',accent='#006c5c',trace='#102c35';
  const fonts='"Microsoft YaHei UI","Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  const font=(size,bold=false)=>(bold?'600 ':'400 ')+size+'px '+fonts;
  // Keep only drawing attributes. The output is a flattened PNG without scripts,
  // embedded CSV data, external stylesheets, machine paths or network requests.
  async function figure(source){
    if(source instanceof HTMLCanvasElement){
      const surface=document.createElement('canvas');
      surface.width=source.width;surface.height=source.height;
      surface.getContext('2d').drawImage(source,0,0);
      return {surface,w:source.clientWidth,h:source.clientHeight};
    }
    const svg=source.cloneNode(true),box=source.viewBox.baseVal;
    const original=source.querySelectorAll('*'),elements=svg.querySelectorAll('*');
    const properties=['stroke','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin',
      'stroke-opacity','fill','fill-opacity','opacity','visibility','font-size','font-weight','font-family',
      'text-anchor','dominant-baseline','letter-spacing','paint-order'];
    for(let i=0;i<elements.length;i++){
      const dest=elements[i],node=original[i],style=getComputedStyle(node);
      if(style.display==='none'||/^(?:script|a|image|foreignObject|style)$/i.test(node.localName)){dest.remove();continue;}
      for(const attr of Array.from(dest.attributes)){
        if(attr.name==='href'&&/^#scope-trace-\d+$/.test(attr.value))continue;
        if(/^(?:on|style|href|class|tabindex|data-)/i.test(attr.name))dest.removeAttribute(attr.name);
      }
      // A path instantiated via <use> inherits the colour of each instance.
      if(node.closest('defs'))continue;
      for(const prop of properties){
        if(/font-|text-anchor|dominant-baseline|letter-spacing/.test(prop)&&!['text','tspan'].includes(node.localName))continue;
        const v=style.getPropertyValue(prop);
        if(v&&!/url\(/.test(v))dest.style.setProperty(prop,v);
      }
    }
    for(const a of Array.from(svg.attributes))if(a.name!=='viewBox')svg.removeAttribute(a.name);
    const density=2.5;
    svg.setAttribute('width',Math.ceil(box.width*density));
    svg.setAttribute('height',Math.ceil(box.height*density));
    const xml=new XMLSerializer().serializeToString(svg);
    const uri=URL.createObjectURL(new Blob([xml],{type:'image/svg+xml;charset=utf-8'}));
    try{
      const surface=new Image();
      surface.src=uri;
      await surface.decode();
      return {surface,w:box.width,h:box.height};
    }finally{URL.revokeObjectURL(uri);}
  }

  const W=1220,P=48,inside=W-2*P;
  function paint(canvas,spec,note){
    const ctx=canvas.getContext('2d');
    const instructions=[];
    let y=0;
    const fill=(x,top,width,height,color)=>{
      instructions.push(()=>{ctx.fillStyle=color;ctx.fillRect(x,top,width,height);});
    };
    function label(s,x,baseline,size,weight=400,color=ink,align='left',max=inside) {
      instructions.push(()=>{
        ctx.font=font(size,weight>=600);ctx.fillStyle=color;ctx.textAlign=align;
        ctx.fillText(s,x,baseline,max);
      });
    }
    function paragraph(s,size,color=muted,bold=false,padding=0){
      if(!s)return;
      ctx.font=font(size,bold);
      // Split long channel names as well as Chinese prose.
      let line='';
      const lines=[];
      for(const word of s.match(/[A-Za-z0-9.+−°_%/⁻¹μ]+|./gu)||[]){
        for(const piece of ctx.measureText(word).width>inside?Array.from(word):[word]){
          if(line&&ctx.measureText(line+piece).width>inside){
            const closing=/^[，。；：、？！）】》”％]/u.test(piece);
            const last=closing?line.match(/(?:[A-Za-z0-9.+−°_%/⁻¹μ]+|.)$/u)?.[0]:null;
            if(last&&last.length<line.length){
              lines.push(line.slice(0,-last.length).trimEnd());line=last;
            }else{lines.push(line.trimEnd());line='';}
          }
          line+=(line?piece:piece.trimStart());
        }
      }
      if(line)lines.push(line.trimEnd());
      y+=padding;
      for(const line of lines){label(line,P,y+size,size,bold?600:400,color);y+=Math.ceil(size*1.55);}
    }
    fill(0,0,W,7,accent);
    label('电机百宝箱     /     调试记录',P,48,18,600,accent);
    label(spec.origin,W-P,48,18,600,/合成/.test(spec.origin)?'#a04b14':accent,'right');
    y=65;
    paragraph(spec.name,31,ink,true);
    paragraph(note,20,ink,false,5);
    for(const line of spec.conditions)paragraph(line,17,muted,false,3);
    paragraph(spec.subtitle,18,ink,false,8);
    if(spec.metrics.length){
      y+=19;
      const ab=spec.metrics;
      const step=inside/ab.length;
      fill(P,y,inside,94,'#eaf5f1');
      ab.forEach(([s,v],i)=>{
        const x=P+step*i;
        if(i)fill(x,y+17,1,60,'#c4dcd5');
        label(s,x+16,y+32,16,400,muted,'left',step-26);
        label(v,x+16,y+68,24,600,ink,'left',step-26);
      });
      y+=94;
    }
    y+=22;
    const bodyWidth=spec.stack?inside:inside/spec.images.length;
    const caption=spec.captions?40:0;
    const legend=spec.legend||[];
    const cols=Math.min(4,legend.length);
    const legendHeight=cols?Math.ceil(legend.length/cols)*34+12:0;
    const frameWidth=i=>spec.edgePanels?(i===0?inside:inside/2):bodyWidth;
    const heights=spec.images.map(({w,h},i)=>(frameWidth(i)-20)*h/w);
    const height=spec.edgePanels?heights[0]+18+Math.max(...heights.slice(1)):spec.stack?heights.reduce((total,h)=>total+h,0)+(heights.length-1)*(caption+18):Math.max(...heights);
    fill(P,y,inside,height+caption+legendHeight+21,trace);
    if(legendHeight){
      legend.forEach(([name,color],k)=>{
        const step=inside/cols,x=P+16+(k%cols)*step,top=y+26+34*Math.floor(k/cols);
        fill(x,top-2,24,4,color);
        const short=name.length>27?name.slice(0,16)+'…'+name.slice(-8):name;
        label(short,x+33,top+6,17,600,color,'left',step-54);
      });
      y+=legendHeight;
    }
    spec.images.forEach(({surface},i)=>{
      const x=spec.edgePanels?P+(i===2?inside/2:0):spec.stack?P:P+i*bodyWidth;
      const shift=spec.edgePanels?(i===0?0:heights[0]+18):spec.stack?heights.slice(0,i).reduce((total,h)=>total+h+caption+18,0):0;
      const top=y+shift+caption+8;
      if(caption)label(spec.captions[i],x+19,y+shift+30,17,600,'#d7f0eb');
      instructions.push(()=>ctx.drawImage(surface,x+10,top,frameWidth(i)-20,heights[i]));
    });
    y+=height+caption+37;
    paragraph(spec.readout,17,ink,true);
    for(const line of spec.foot)paragraph(line,17,muted,false,3);
    y+=25;
    fill(P,y,inside,1,'#c9dcd6');y+=10;
    paragraph(spec.footer,15,muted);
    const H=Math.ceil(y)+31;
    const scale=Math.min(2,8500/H,Math.sqrt(18000000/(W*H)));
    canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
    ctx.setTransform(scale,0,0,scale,0,0);ctx.fillStyle=paper;ctx.fillRect(0,0,W,H);
    for(const f of instructions)f();
  }

  const open=document.createElement('button');
  open.id='save-analysis';open.type='button';open.textContent='保存分析图';
  open.setAttribute('aria-haspopup','dialog');
  reference.before(open);
  const sync=()=>{open.disabled=reference.disabled;};
  const observer=new MutationObserver(sync);
  observer.observe(reference,{attributes:true,attributeFilter:['disabled']});sync();

  const dialog=document.createElement('dialog');
  dialog.className='report-dialog';
  dialog.setAttribute('aria-labelledby','report-title');
  dialog.innerHTML='<header class="report-head"><h2 id="report-title">保存分析图</h2>'+
    '<button type="button" data-dismiss aria-label="关闭预览">×</button></header>'+
    '<div class="report-options"><label>工况备注<input maxlength="120" autocomplete="off" placeholder="选填，可记录试验编号、负载与参数版本"></label>'+
    '<button id="report-confirm" type="button">下载 PNG</button></div>'+
    '<p role="status"></p><div class="report-sheet"><canvas aria-label="调试记录预览"></canvas></div>';
  document.body.append(dialog);
  const sheet=dialog.querySelector('canvas'),note=dialog.querySelector('input'),msg=dialog.querySelector('[role=status]');
  const save=get('report-confirm');
  let report=null,pending=0,version=0;
  function refresh(){
    pending=0;
    if(!report||!dialog.open)return;
    paint(sheet,report,clean(note.value));
    msg.textContent=sheet.width+' × '+sheet.height+' 像素。图中含通道名和读数。仅在本机生成，不附带原文件。';
  }
  function warn(e){
    msg.textContent=e.message||'暂时无法生成图片，请重试。';
    save.disabled=true;
  }
  note.addEventListener('input',()=>{
    if(!pending)pending=requestAnimationFrame(refresh);
  });
  open.onclick=()=>preview(false);
  if(get('pw-print'))get('pw-print').onclick=()=>preview('energy');
  if(get('dt-save-sheet'))get('dt-save-sheet').onclick=()=>preview(true);
  async function preview(useSheet){
    const ticket=++version;
    save.disabled=true;
    note.value='';msg.textContent='准备预览…';sheet.hidden=true;
    dialog.showModal();
    try{
      const spec=snapshot(useSheet);
      const images=await Promise.all(spec.figures.map(figure));
      if(ticket!==version)return;
      const footer=desk||tool?'曲线显示当前视窗，统计值取计算时选定的时间区间。':
        scope?'波形与游标按当前视窗绘制。读数单位沿用输入通道。':'频率以 Hz 表示。频谱峰值与谐波拟合的有效值采用不同口径。';
      report={...spec,images,footer:spec.footer||footer};
      refresh();
      save.disabled=false;sheet.hidden=false;
      sheet.parentElement.scrollTop=0;
    }catch(e){if(ticket===version)warn(e);}
  }
  dialog.querySelector('[data-dismiss]').onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  };
  dialog.addEventListener('close',()=>{
    version++;report=null;note.value='';sheet.width=sheet.height=1;
    cancelAnimationFrame(pending);pending=0;
  });
  save.onclick=()=>{
    if(!report)return;
    const ticket=version;
    try{
      cancelAnimationFrame(pending);refresh();
      save.disabled=true;
      sheet.toBlob(blob=>{
        if(version!==ticket)return;
        if(!blob){warn(Error('未能写入图片，请缩小视窗重试。'));return;}
        const url=URL.createObjectURL(blob);
        const a=document.createElement('a');
        a.href=url;a.download='motor-'+(report.name==='直流端功率与能量'?'energy':kind)+'-report.png';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),12000);
        save.disabled=false;dialog.close();
      },'image/png');
    }catch(e){warn(e);}
  };
})();
