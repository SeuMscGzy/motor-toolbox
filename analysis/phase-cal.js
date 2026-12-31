/* Offset, stability and signed-gain checks live in the same instrument as
   the operating-current phasors. Analysis is local to this tab. */
(() => {
  'use strict';
  const core=globalThis.PhaseCalibration;
  const el=id=>document.getElementById(id);
  const c=id=>el('cal-'+id);
  const io=globalThis.MotorData;
  const axes=['a','b','c'];
  const localName=unit=>unit==='counts'?'码':unit||'原单位';
  const colors=['#8fe5cc','#ffbb82','#c2bcff'];
  const synthetic=name=>/(?:^|·\s*)(?:内置)?合成样例/.test(name);
  const node=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
  function create({$,plot,svg,fmt,makeTable,download,switchMode,sendRun,sequence}){
    const heading=document.querySelector('.measurement-head p');
    const usual='选择恒速区间，比较三相电流的有效值、基波相位与相序。参考相为 A 相。';
    const caption=plot.parentElement.querySelector('figcaption');
    const rawLabel=caption.textContent;
    let active=false,auto=false,baseline=null,record=null,derived=null,pending=0;
    let fit=null,refs={},watch=null;
    const fields=[$('a'),$('b'),$('c')];
    const summary=el('phase-hint');
    function resetFit(){
      ++pending;fit=null;derived=null;
      c('output').textContent=c('run-note').textContent='';
      c('export').hidden=c('convert').hidden=c('view').hidden=true;
      c('file').value='';
      second?.show({});
      c('save').disabled=true;
      for(const tr of c('pair-table').tBodies[0].rows){
        for(const cell of Array.from(tr.cells).slice(3)){
          cell.textContent='—';cell.className='';
        }
      }
    }
    function reset(){
      watch?.abort();watch=null;
      resetFit();baseline=null;refs={};
      c('pair').hidden=true;c('pair').open=false;
      c('pair-table').tBodies[0].replaceChildren();
      summary.hidden=true;summary.textContent='';
      plot.classList.remove('cal-scope');
      plot.setAttribute('viewBox','0 0 820 300');
      plot.setAttribute('role','img');plot.setAttribute('aria-label',rawLabel);
      for(const key of ['tabindex','aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext'])plot.removeAttribute(key);
      caption.textContent=rawLabel;
    }
    $('form').addEventListener('input',e=>{
      if(active&&(fields.includes(e.target)||e.target===$('start')||e.target===$('end')))c('verified').checked=false;
    });
    function setMode(on){
      active=on===true;
      sequence.setMode(on==='sequence');
      $('results').toggleAttribute('data-zero',active);
      el('phase-balance').setAttribute('aria-pressed',String(!active&&!sequence.active));
      el('zero-check').setAttribute('aria-pressed',String(active));
      heading.textContent=sequence.active?'选择恒速区间，按三相同步电流分离各次谐波的正序、负序和零序，再核对它们在同步坐标系中的频率。':active?'选取一至三路静态读数，检查均值、噪声和首尾变化。若已记录正负参考点，可进一步校核极性和灵敏度。':usual;
      el('phase-rails').hidden=c('zero-row').hidden=!active;
      $('frequency').closest('label').hidden=active;
      $('frequency').disabled=active;
    }
    el('zero-check').onclick=()=>{if(!active)switchMode(true);};
    el('phase-balance').onclick=()=>{if(active||sequence.active)switchMode(false);};
    el('sequence-check').onclick=()=>{if(!sequence.active)switchMode('sequence');};
    function setup(data,sample,forced=null,selected=-1){
      record=data;auto=sample&&data.source==='adc_cal';
      const fallback=active||core.recognized(data.names).preferZero||data.names.length<3;
      const requested=sequence.active&&!fallback?'sequence':fallback;
      setMode(forced??(sample?(data.source==='sequence_harmonics'?'sequence':auto):requested));
      c('verified').checked=auto;
      c('format').value=auto?'u12':'none';
      c('amps').value=auto?'5':'';
      const matches=core.suggest(data.names);
      for(const [i,field] of fields.entries()){
        field.append(new Option('未选取','-1'));
        if(active)field.value=String(matches[i]);
        else if(data.names.length<3)field.value=String(i<data.names.length?i:-1);
      }
      if(active&&selected>=0&&matches.every(i=>i<0))fields[0].value=String(selected);
    }
    function hint(message,caution=false){
      summary.hidden=!message;summary.textContent=message;
      summary.classList.toggle('caution',caution);
    }
    function operatingHint(r,unitName){
      const notes=[];
      const rms=r.phases.map(p=>p.rms);
      const max=Math.max(...rms);
      if(r.negative>r.positive&&r.negative>max*1e-8)
        notes.push('A→C→B 分量较大。反向运行也可能出现这一相序，先核对旋转方向与通道顺序。');
      if(max>0&&r.sumRms<max*1e-9)
        notes.push('三相瞬时和接近数值精度。若一相由另两相重建，相和无法独立验证传感器的准确性。');
      if(r.negative>r.floor&&r.positive>r.negative&&r.zero>r.floor&&max>0){
        notes.push('基波负序为 '+fmt(r.negative)+(unitName?' '+unitName:'')+'，零序为 '+fmt(r.zero)+(unitName?' '+unitName:'')+
          '。用独立参考核对三路量程和采样时刻，再判断实际电流是否不平衡。');
      }
      if(r.negative>r.floor&&r.positive<=r.floor)notes.push('正序接近零，负序比不显示。');
      if(max>0){
        const extras=r.phases.map(p=>Math.abs(p.dc));
        const i=extras.indexOf(Math.max(...extras));
        if(extras[i]>max*1e-8&&!notes.length)
          notes.push('本段 '+'ABC'[i]+' 相均值为 '+fmt(r.phases[i].dc)+(unitName?' '+unitName:'')+'。截窗不足整周期也会改变均值，校零请另取无电流记录。');
      }
      hint(notes.join(' '));
    }
    function plotZero(data,r){
      const w=820,l=105,right=784,d=92,top=32,bottom=top+r.parts.length*d,end=bottom+52;
      const x=t=>l+(t-r.start)*(right-l)/r.dt;
      const unit=localName(r.unit);
      const yRange=Math.max(...r.parts.map(p=>Math.max(p.max-p.mean,p.mean-p.min)))||1;
      const fixed=v=>Number(v.toFixed(2));
      const draw=(x,y,text,color='#b8d5d8',align='start')=>svg('text',{x,y,color,'text-anchor':align},text);
      const line=(x,y,x2,y2,color='#38606a',dash='')=>svg('line',{x1:x,y1:y,x2,y2,stroke:color,'stroke-dasharray':dash});
      caption.textContent='各相相对本相均值的变化';
      plot.replaceChildren();plot.classList.add('cal-scope');
      plot.setAttribute('viewBox','0 0 820 '+end);
      const scale=r.dt<.002?1e6:r.dt<1?1000:1;
      const symbol=scale===1?'s':scale===1000?'ms':'μs';
      const points=[];
      const firstEnd=x(data.rows[r.first+r.q-1][0]),lastStart=x(data.rows[r.last-r.q+1][0]);
      svg('rect',{x:l,y:top-2,width:firstEnd-l,height:bottom-top,fill:'#1b4148'});
      svg('rect',{x:lastStart,y:top-2,width:right-lastStart,height:bottom-top,fill:'#1b4148'});
      for(let i=0;i<=5;++i){
        const px=l+(right-l)*i/5;
        line(px,top-2,px,bottom-2);
        draw(px,bottom+18,fmt(i*r.dt*scale/5),'#c3d8d7',i===5?'end':'middle');
      }
      draw(l,20,'首段均值','#8dddc6');
      draw(455,20,'各轨同一量程  ±'+fmt(yRange)+' '+unit,'#d9eaec','middle');
      draw(right,20,'末段均值','#8dddc6','end');
      draw((l+right)/2,bottom+43,'距选区首点 / '+symbol,'#cbe2e2','middle');
      r.parts.forEach((p,i)=>{
        const color=colors[axes.indexOf(p.phase.toLowerCase())];
        const mid=top+d*(i+.5),y=v=>mid-(v-p.mean)/yRange*32;
        line(l,mid,right,mid,'#6a9090','5 4');
        draw(14,mid-7,p.phase+' 相',color).classList.add('cal-active');
        const current=draw(14,mid+18,'0','#dbeced');
        current.setAttribute('font-family','Consolas,monospace');
        const selected=io.envelope(data.rows,p.read,r.first,r.last,680);
        const path=selected.map((k,j)=>{
          const row=data.rows[k];
          return (j?'L':'M')+fixed(x(row[0]))+' '+fixed(y(p.read(row)));
        }).join('');
        svg('path',{d:path,'stroke-width':1.7,'stroke-linejoin':'round',stroke:color,fill:'none'});
        for(const [xa,xb,v] of [[l,firstEnd,p.firstMean],[lastStart,right,p.lastMean]])
          svg('path',{d:'M'+xa+' '+y(v)+'H'+xb,stroke:'#f8fbef','stroke-width':2.2});
        if(p.firstBad!==null){
          const row=data.rows[p.firstBad];
          svg('circle',{cx:x(row[0]),cy:y(p.read(row)),r:6,fill:'#ff9761',stroke:'#881d12','stroke-width':2});
        }
        const circle=svg('circle',{cx:l,cy:mid,r:4.6,fill:color,stroke:'#173638','stroke-width':1.8});
        points.push({p,y,circle,current});
      });
      const hair=line(l,top-3,l,bottom-2,'#ffc984','4 4');
      hair.setAttribute('stroke-width','1.8');
      plot.setAttribute('role','slider');
      plot.setAttribute('aria-label','测量游标，左右方向键按原始样本移动');
      plot.setAttribute('aria-valuemin',r.first);plot.setAttribute('aria-valuemax',r.last);
      plot.tabIndex=0;
      let at;
      const move=k=>{
        k=Math.max(r.first,Math.min(r.last,k));at=k;
        const row=data.rows[k],u=x(row[0]);
        hair.setAttribute('x1',u);hair.setAttribute('x2',u);
        const txt=['第 '+(k-r.first+1)+' 点',fmt((row[0]-r.start)*scale)+' '+symbol];
        for(const {p,y,circle,current} of points){
          const raw=p.read(row);
          circle.setAttribute('cx',u);circle.setAttribute('cy',y(raw));
          current.textContent=fmt(raw);
          if(current.textContent.length>8){current.setAttribute('textLength','82');current.setAttribute('lengthAdjust','spacingAndGlyphs');}
          else current.removeAttribute('textLength');
          txt.push(p.phase+' 相 '+fmt(raw));
        }
        plot.setAttribute('aria-valuenow',k);plot.setAttribute('aria-valuetext',txt.join('，'));
        $('legend').textContent='游标 '+txt.slice(0,2).join(' · ')+'。左侧为原始读数（'+unit+'），白线是首尾两段的均值。';
      };
      watch=new AbortController();
      const listen=(s,fn)=>plot.addEventListener(s,fn,{signal:watch.signal});
      const pick=e=>{
        const matrix=plot.getScreenCTM();if(!matrix)return;
        const px=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()).x;
        move(io.nearest(data.rows,r.start+(px-l)*r.dt/(right-l),r.first,r.last));
      };
      listen('pointerdown',e=>{plot.focus({preventScroll:true});plot.setPointerCapture(e.pointerId);pick(e);});
      listen('pointermove',e=>{if(plot.hasPointerCapture(e.pointerId))pick(e);});
      listen('keydown',e=>{
        const delta=e.shiftKey?10:1;
        const next={ArrowLeft:at-delta,ArrowRight:at+delta,Home:r.first,End:r.last};
        if(Object.hasOwn(next,e.key)){e.preventDefault();move(next[e.key]);}
      });
      move(r.parts.find(p=>p.firstBad!==null)?.firstBad??r.maxPP.highAt);
    }

    function setRunNote(msg,error=false){
      c('run-note').textContent=msg;
      c('run-note').classList.toggle('is-error',error);
    }
    function preparePair(r){
      const unit=localName(r.unit);
      c('pair').hidden=!r.confirmed||r.total>0;
      if(c('pair').hidden)return;
      c('terms').textContent='逐路填入等幅负、正参考电流对应的平均读数（'+unit+'）。'
        +(auto?'样例中三路分别以 −5 A 和 +5 A 为参考。':'各路可独立测量，读数须与零电流记录使用相同单位和增益。');
      const body=c('pair-table').tBodies[0];
      body.replaceChildren();
      for(const p of r.parts){
        const tr=body.insertRow(),i='ABC'.indexOf(p.phase);
        const name=p.phase+' · '+p.name;
        tr.insertCell().textContent=name;
        const pair=refs[p.phase]={tr};
        for(const key of ['minus','plus']){
          const field=document.createElement('input');
          field.type='number';field.step='any';
          field.setAttribute('aria-label',p.phase+' 相'+(key==='minus'?'负':'正')+'参考读数（'+unit+'）');
          field.id='cal-'+key+'-'+p.phase;
          if(auto&&p.name==='raw_'+'abc'[i]){
            const slope=[91,-94,88][i];
            field.value=String([2051,2036,2043][i]+(key==='minus'?-5:5)*slope);
          }
          field.oninput=resetFit;
          tr.insertCell().append(field);pair[key]=field;
        }
        for(let j=0;j<3;j++)tr.insertCell().textContent='—';
      }
    }
    function onFit(){
      resetFit();
      const out=c('output');
      try{
        const inputs={};
        for(const [phase,pair] of Object.entries(refs))
          inputs[phase]={minus:pair.minus.valueAsNumber,plus:pair.plus.valueAsNumber};
        fit=core.gains(baseline,c('amps').valueAsNumber,inputs);
        const unit=localName(baseline.unit);
        const flipped=[],small=[];
        for(const p of fit.parts){
          const {tr}=refs[p.phase];
          tr.cells[3].textContent=fmt(p.slope)+' '+unit+'/A';
          tr.cells[4].textContent=fmt(p.residual)+' '+unit;
          tr.cells[5].textContent=fmt(p.sigmaA)+' A';
          if(p.slope<0){tr.cells[3].className='cal-reverse';flipped.push(p.phase);}
          if(p.smallSpan)small.push(p.phase);
        }
        const notice=[];
        if(flipped.length)notice.push(flipped.join('、')+' 相灵敏度为负，正向电流增大时读数下降。请核对传感器方向与参考极性。');
        if(small.length)notice.push(small.join('、')+' 相的参考跨度不大于本次零电流峰峰值，暂不用于换算。');
        notice.push('比较参考中点与实测零点，检查标定前后的漂移和两侧响应差异。');
        out.classList.toggle('is-error',!!small.length);
        out.textContent=notice.join(' ');
        c('export').hidden=false;
        c('convert').hidden=!!small.length;
        if(c('convert').hidden)return;
        const demo=synthetic($('origin').textContent);
        if(demo&&!auto){c('convert').hidden=true;return;}
        c('demo').hidden=!demo;
        c('file').closest('label').hidden=demo;
        setRunNote(demo?'可用独立的合成运行记录核对换算结果。':'选另一份使用相同通道名、单位、量程与硬件增益的原始记录，换算后只导出时间及各相电流。');
      }catch(e){
        out.textContent=e.message;out.classList.add('is-error');
      }
    }
    c('amps').oninput=resetFit;
    c('fit').onclick=onFit;
    c('export').onclick=()=>{
      if(!fit)return;
      const head=['phase','source','unit','format','n','zero','stddev','start_s','end_s','ref_A','minus','plus',
        'units_per_A','mid_minus_zero','noise_A','origin'];
      const rows=fit.parts.map(p=>[p.phase,p.name,p.unit,baseline.format,baseline.n,p.mean,p.sigma,
        baseline.start,baseline.end,fit.refAmps,p.minus,p.plus,p.slope,p.residual,p.sigmaA,synthetic($('origin').textContent)?'example':'record']);
      download([head,...rows.map(row=>row.map(v=>io.quote(v)))],'current-calibration.csv');
    };
    const second=globalThis.MotorImport.create(c('file'),2,readRun);
    async function readRun(file,configure=false){
      const ticket=++pending;
      if(!fit||c('convert').hidden)return;
      const example=synthetic($('origin').textContent);
      derived=null;c('save').disabled=true;c('view').hidden=true;
      try{
        if(example===!!file)throw Error('合成样例与外部记录请分开换算。');
        const raw=file?await second.read(file,()=>ticket===pending,configure):DriveTraces.adc('--raw');
        if(ticket!==pending)return;
        if(!raw){setRunNote('已取消。请重新选择运行记录。');return;}
        second.show(raw);
        derived=core.convert(raw,fit);
        const peaks=derived.names.map((_,i)=>{
          let peak=0;
          for(const row of derived.rows)peak=Math.max(peak,Math.abs(row[i+1]));
          return fit.parts[i].phase+' 相 '+fmt(peak)+' A';
        });
        c('save').disabled=false;c('view').hidden=!globalThis.MotorRecordTransfer;
        setRunNote((example?'合成运行记录':file.name)+' · '+raw.rows.length+' 点。电流绝对峰值为 '+peaks.join('、')+'。');
      }catch(e){
        if(ticket===pending)setRunNote(e.message,true);
      }
    }
    c('file').onchange=()=>{const file=c('file').files[0];if(file)readRun(file);c('file').value='';};
    c('demo').onclick=()=>readRun(null);
    c('save').onclick=()=>{
      if(derived)download([['time_s',...derived.names],...derived.rows],'calibrated-phase-currents.csv');
    };
    c('view').onclick=()=>{
      if(derived)sendRun(derived,synthetic($('origin').textContent)?'合成样例 · 换算电流':'运行记录 · 换算电流');
    };
    function calculate(options){
      const r=core.zero(record,{...options,confirmed:c('verified').checked,format:c('format').value});
      baseline=r;
      const q=localName(r.unit),colored=node('span','','measure-reading');
      const rail=r.parts.reduce((s,p)=>s+p.rail,0);
      const out=r.total-rail;
      if(r.total){
        colored.textContent='触及码值端点 '+rail+' 次，超出范围 '+out+' 次。请检查编码格式、放大倍数和采样量程。';
      }else if(r.confirmed){
        colored.textContent=r.parts.map(p=>p.phase+' 相 '+fmt(p.mean)).join('　')+'（'+q+'）。请保留本次记录的温度与增益条件。';
      }else{
        colored.textContent='以下为所选区间的原始读数。确认各路实际电流为零后，才可把均值作为测量偏置。';
      }
      $('summary').replaceChildren(r.confirmed?'零电流读数':'静态读数',colored);
      const tag=(p,k)=>{
        const tied=r.parts.filter(o=>Math.abs(Math.abs(o[k])-Math.abs(p[k]))<=Math.max(1e-12,Math.abs(p[k])*1e-9));
        const same=tied.every(t=>Math.abs(t[k]-p[k])<1e-9);
        const name=tied.length===r.parts.length&&tied.length>1?'各相':tied.map(t=>t.phase).join('、');
        return name+' · '+(same?fmt(p[k]):'±'+fmt(Math.abs(p[k])))+' '+q;
      };
      const measures=[
        ['样本数',r.n+' 点'],['最大标准差',tag(r.maxSigma,'sigma')],['最大首尾变化',tag(r.maxDrift,'drift')],
        ['最大峰峰值',tag(r.maxPP,'pp')],['端点与超界',r.limits?r.total+' 次':'未检查']
      ];
      $('metrics').replaceChildren(...measures.map(([title,value])=>{
        const item=node('div');item.append(node('dt',title),node('dd',value));return item;
      }));
      makeTable('逐相统计 · '+q,['通道','均值','标准差','首尾变化','最小 / 最大'],r.parts.map(p=>[
        p.phase+' · '+p.name,fmt(p.mean),fmt(p.sigma),fmt(p.drift),fmt(p.min)+' / '+fmt(p.max)
      ]));
      const rows=$('table').querySelectorAll('tbody tr');
      r.parts.forEach((p,i)=>{if(p.rail+p.outside)rows[i].classList.add('cal-warn');});
      const info=r.parts.filter(p=>p.firstBad!==null).map(p=>p.phase+' 相最早在 '+
        fmt(record.rows[p.firstBad][0])+' s 触及或越过范围。').join(' ');
      const canFit=r.confirmed&&!r.total;
      const mapped=record.meta?.signals?.some((s,i)=>r.parts.some(p=>p.channel===i)&&(s.gain!==1||s.offset!==0));
      hint(info||(mapped?'记录已在导入时换算，双向标定须使用未附加比例或偏置的原始值。':
        '首尾各取 '+r.q+' 点。标准差按 n−1 计算，首尾变化取末段均值减首段均值。'+
        (canFit&&!r.limits?'本次未检查码值端点。':'')),!!info||mapped);
      plotZero(record,r);
      if(!mapped)preparePair(r);
      const table=[['phase','source','unit','n','start_s','end_s','mean','sample_std','peak_to_peak',
        'min','max','first_mean','last_mean','drift','rail_hits','out_of_range','format','zero_confirmed','origin']];
      for(const p of r.parts)table.push([p.phase,io.quote(p.name),r.unit,r.n,r.start,r.end,p.mean,p.sigma,p.pp,p.min,p.max,
        p.firstMean,p.lastMean,p.drift,r.limits?p.rail:'',r.limits?p.outside:'',r.format,Number(r.confirmed),synthetic($('origin').textContent)?'example':'record']);
      $('results').hidden=false;$('export').disabled=false;
      return {start:r.start,end:r.end,rows:table};
    }
    return {reset,setup,calculate,operatingHint,get active(){return active;}};
  }
  globalThis.PhaseCalUI={create};
})();
