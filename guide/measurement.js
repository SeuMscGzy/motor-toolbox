/* Enhance the published derivation without changing its anchors or the lesson player. */
(()=>{
  'use strict';
  const host=document.querySelector('#measurement');
  const slug=document.querySelector('[data-topic-demo]')?.dataset.lesson;
  const api=window.MotorMeasurements;
  if(!host||!api?.definitions[slug]||host.querySelector('.measurement-sheet'))return;
  const el=(tag,cls='',text='')=>{
    const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
  };
  const fmt=(n,dec=3)=>{
    const v=n.toFixed(dec);
    if(+v===0&&n!==0)return n.toExponential(2).replace('e-',' × 10^−').replace('e+',' × 10^');
    return v;
  };
  // Ignore binary roundoff only in presentation of a result intended to be zero.
  const display=(n,dec)=>fmt(Math.abs(n)<1e-13?0:n,dec);
  const sheet=el('details','measurement-sheet');
  sheet.id='measurement-example';
  const isBridge=slug==='deadtime';
  sheet.open=isBridge;
  const summary=el('summary');
  summary.append(el('span','',isBridge?'用读数试算等效时间':api.definitions[slug].name),
    el('small','',isBridge?'四种测算方法':'代入读数'));
  const inside=el('div','ms-body'),intro=el('div','ms-intro'),grid=el('div','ms-inputs');
  const output=el('div','ms-output'),hint=el('div','ms-note'),graphic=el('div','ms-plot');
  const reset=el('button','ms-reset','恢复例值');
  reset.type='button';
  output.setAttribute('aria-live','polite');
  output.setAttribute('aria-atomic','true');
  graphic.setAttribute('aria-hidden','true');
  const actions=el('div','ms-footer');
  actions.append(hint,reset);
  let controls=[],method=slug,ideal=false;
  if(isBridge){
    const choose=el('select','ms-method');
    choose.setAttribute('aria-label','选择死区测算方法或工况');
    for(const [key,name] of [
      ['deadtime','正负电流配对 · 含延迟和压降'],
      ['ideal','正负电流配对 · 动画理想值'],
      ['deadtime-edge','开关边沿 · 脉宽净损失'],
      ['deadtime-frequency','两档频率 · 分离时间和压降'],
      ['deadtime-log','静止稳态日志 · 由指令线电压估算']]){
      choose.add(new Option(name,key));
    }
    inside.append(choose);
    choose.addEventListener('change',()=>{
      ideal=choose.value==='ideal';method=ideal?slug:choose.value;mount();
    });
  }
  inside.append(intro,grid,graphic,output,actions);
  sheet.append(summary,inside);host.append(sheet);
  function plot(p){
    graphic.hidden=!p||p.invalid;
    graphic.replaceChildren();
    if(graphic.hidden)return;
    if(p.type==='edge'){
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 660 154');
      const x=t=>125+t*500/Math.max(29,p.fall+2);
      // Each trace uses the same time axis. Only finite, range-checked numbers enter the SVG.
      let traces='';
      for(const [label,y,t0,t1,color] of [
        ['原指令',35,0,25,'#687e7b'],['插入死区',76,p.command,25,'#b2661b'],
        ['极点电压',117,p.rise,p.fall,'#006e61']]){
        traces+='<text x="3" y="'+y+'">'+label+'</text><path d="M99 '+(y+4)+' H'+x(t0)+' v-20 H'+x(t1)+' v20 H645" fill="none" stroke="'+color+'" stroke-width="2.5"/>';
      }
      svg.innerHTML='<g fill="#284c44" font-size="15"><path d="M125 6 V130 M'+x(25)+' 6 V130" stroke="#85aca1" stroke-dasharray="4 4"/>'+
        '<rect x="125" y="101" width="'+(x(p.rise)-125)+'" height="20" fill="#ffddc2"/>'+
        '<rect x="'+x(25)+'" y="101" width="'+(x(p.fall)-x(25))+'" height="20" fill="#9ce1d4"/>'+
        traces+'<text x="99" y="148">前沿 '+display(p.rise,2)+' µs</text>'+
        '<text x="644" y="148" text-anchor="end">后沿 '+display(p.fall,2)+' µs</text></g>';
      graphic.append(el('div','ms-midpoint','虚线为 0 和 25 µs。橙色为前沿损失，绿色为后沿补回。'),svg);
      return;
    }
    const max=Math.max(Math.abs(p.up-p.target),Math.abs(p.un-p.target),1e-6);
    const title=el('div','ms-midpoint','相对理想均值 '+display(p.target)+' V 的偏差');
    graphic.append(title);
    for(const [label,n] of [['正电流',p.up-p.target],['负电流',p.un-p.target]]){
      const row=el('div','ms-delta'),rail=el('div','ms-rail'),bar=el('i',n<0?'ms-neg':'ms-pos');
      const w=Math.abs(n)/max*47;
      bar.style.width=w+'%';bar.style.left=(n<0?50-w:50)+'%';
      rail.append(bar);
      row.append(el('span','',label),rail,el('b','',(n>0?'+':'')+display(n)+' V'));
      graphic.append(row);
    }
  }
  function calculate(){
    output.replaceChildren();plot(null);
    try{
      const data=api.evaluate(method,controls.map(x=>x.tagName==='SELECT'?+x.value:x.valueAsNumber));
      sheet.removeAttribute('data-error');
      for(const [label,n,unit,prec] of data.rows){
        const cell=el('div','ms-cell');
        const val=el('strong','',display(n,prec));
        if(unit)val.append(el('span','',unit));
        cell.append(el('span','',label),val);output.append(cell);
      }
      plot(data.chart);
      hint.textContent=data.note;
      sheet.toggleAttribute('data-warning',Boolean(data.chart?.invalid||data.chart?.odd<0));
    }catch(e){
      sheet.setAttribute('data-error','');
      sheet.removeAttribute('data-warning');
      output.append(el('span','ms-error',e.message));
      hint.textContent='修改读数后会自动重新计算。';
    }
  }
  function mount(){
    const d=api.definitions[method];
    grid.replaceChildren();
    intro.textContent=(ideal?'动画取 50% 指令、2 µs 死区，不计器件延迟与压降。':'')+d.tip;
    const fields=ideal?d.fields.map((f,i)=>i<2?[f[0],f[1],[22.08,25.92][i]]:f):d.fields;
    controls=fields.map(([name,unit,val,choices])=>{
      const lab=el('label'),inp=el(choices?'select':'input');
      if(choices)choices.forEach((s,i)=>inp.add(new Option(s,i)));
      else{inp.type='number';inp.step='any';inp.autocomplete='off';}
      inp.value=val;
      const cap=el('span','ms-name',name);
      if(unit)cap.append(el('small','',unit));
      lab.append(cap,inp);grid.append(lab);
      return inp;
    });
    calculate();
  }
  grid.addEventListener('input',calculate);
  grid.addEventListener('change',calculate);
  reset.addEventListener('click',mount);
  mount();
})();
