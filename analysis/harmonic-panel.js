/* Panel linked to the raw FFT window. No implicit frequency assumption on imported data. */
(function(root){
  'use strict';
  const math=root.MotorHarmonics;
  if(!math)return;
  const $=s=>document.getElementById('rs-h-'+s);
  const fmt=(x,n=5)=>x===0?'0':(Math.abs(x)<.0001||Math.abs(x)>=1e6)?x.toExponential(3):String(Number(x.toPrecision(n)));
  const pct=x=>x>0&&x<1e-7?'<0.00001%':fmt(x*100,5)+'%';
  const svg=(tag,attrs,text)=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    if(text!==undefined)el.textContent=text;
    return el;
  };
  function create(locate){
    if(!$('form'))return null;
    let state=null,summary=null,pick=0;
    const note=(text,error=false)=>{
      $('note').textContent=text;$('note').classList.toggle('error',error);
    };
    function clear(msg='设置已更改，重新计算可更新谐波表。'){
      summary=null;$('readout').hidden=true;$('export').disabled=true;
      $('rows').replaceChildren();note(msg);
    }
    function switchMode(){
      const bySpeed=$('mode').value==='pmsm';
      $('shaft').hidden=!bySpeed;$('direct').hidden=bySpeed;
    }
    function select(index){
      if(!summary)return;
      pick=index;
      const v=summary.items[index];
      const text='第 '+v.order+' 次 · '+fmt(v.hz,7)+' Hz';
      $('order').textContent=text;
      $('detail').textContent='峰值 '+fmt(v.peak)+state.unit+'，'+(v.phase===null?'相位不稳定':'初相 '+fmt(v.phase,4)+'°（余弦基准）');
      const chart=$('plot');
      const peak=Math.max(v.peak,summary.acRms*1e-10);
      const w=393,cx=18,base=94;
      const map=y=>base-59*y/peak;
      const elems=[];
      const label=(x,y,t,anchor='start',color='#cce0df')=>svg('text',{x,y,fill:color,'font-size':13,'text-anchor':anchor},t);
      for(const scale of [-1,0,1]){
        const y=map(peak*scale);
        elems.push(svg('path',{d:'M'+cx+' '+y+'h'+w,stroke:scale===0?'#719296':'#36565c','stroke-dasharray':scale?'3 4':'none'}));
      }
      const steps=Math.max(240,32*v.order);
      let path='';
      for(let j=0;j<=steps;++j){
        const a=2*Math.PI*v.order*j/steps;
        const value=v.re*Math.cos(a)+v.im*Math.sin(a);
        path+=(j?'L':'M')+(cx+w*j/steps).toFixed(2)+' '+map(value).toFixed(2);
      }
      const visible=v.peak>summary.acRms*1e-8;
      if(visible)elems.push(svg('path',{d:path,stroke:'#78e9d1','stroke-width':1.8,fill:'none','stroke-linejoin':'round'}));
      else elems.push(label(215,84,'幅值接近零','middle'));
      elems.push(label(cx,19,'拟合分量 · 独立纵轴'),label(cx+w,19,'±'+fmt(peak,4)+state.unit,'end','#ffce93'),
        label(cx,178,'0'),label(215,178,'一个基波周期','middle'),label(cx+w,178,fmt(1000/summary.frequency,5)+' ms','end'));
      chart.replaceChildren(...elems);
      chart.setAttribute('aria-label',text+'。'+(visible?'一个基波周期内完成 '+v.order+' 次振荡。':'拟合幅值接近零。'));
      for(const b of $('rows').querySelectorAll('button'))b.setAttribute('aria-pressed',String(Number(b.dataset.i)===index));
      const line=state.frame.bins[v.bin];
      $('relation').textContent='最近 FFT 频点 k = '+v.bin+'，频率 '+fmt(line.frequency,7)+' Hz，单边峰值 '+fmt(line.amplitude,5)+state.unit+'。';
    }
    function show(){
      const s=summary,unit=state.unit||'';
      const largest=s.items.slice(1).reduce((a,b)=>a.peak>=b.peak?a:b);
      const visible=largest.peak>s.acRms*1e-8;
      const lowBase=largest.peak>s.base;
      const source=s.used===s.requested?'':'仅计入第 '+s.used+' 次及以下，高次达到采样上限。';
      note('拟合 '+fmt(s.periods,6)+' 个基波周期。'+source+
        (lowBase?'有分量强于基波，核对基波频率与输入信号。':'')+
        (s.residualRms>s.base/Math.SQRT2?'残差大于基波有效值，请核对工况和基波。':''));
      const entries=[
        ['基波频率',fmt(s.frequency,7)+' Hz'],
        ['基波有效值',fmt(s.base/Math.SQRT2)+unit],
        ['THD · 2–'+s.used+' 次',pct(s.thd)],
        ['最强高次分量',visible?'第 '+largest.order+' 次 · '+pct(largest.relative):'接近零'],
        ['残差有效值',(s.residualRms<s.acRms*1e-10?'≈ 0':fmt(s.residualRms,4))+unit]
      ];
      $('results').replaceChildren(...entries.map(([key,value])=>{
        const detail=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=key;dd.textContent=value;detail.append(dt,dd);return detail;
      }));
      const tr=document.createDocumentFragment();
      s.items.forEach((item,index)=>{
        const row=document.createElement('tr');
        const cell=row.insertCell(),b=document.createElement('button');b.type='button';b.dataset.i=String(index);
        b.textContent=index?'第 '+item.order+' 次':'基波';
        b.addEventListener('click',()=>select(index));
        cell.append(b);
        row.addEventListener('click',e=>{if(e.target!==b)select(index);});
        for(const value of [item.hz,item.rms,item.peak]){
          const c=row.insertCell();c.textContent=(c.cellIndex>1 && value<s.base*1e-10)?'≈ 0':fmt(value,6);c.title=String(value);
        }
        const ratio=row.insertCell();
        ratio.textContent=pct(item.relative);
        if(index&&visible)ratio.style.setProperty('--fraction',(100*item.peak/largest.peak).toFixed(3)+'%');
        tr.append(row);
      });
      $('rows').replaceChildren(tr);
      $('readout').hidden=false;$('export').disabled=false;
      $('rows').closest('.hf-table').scrollTop=0;
      select(visible?largest.order-1:0);
    }
    function fit(){
      if(!state)return;
      clear('');
      try{
        const base=$('mode').value==='frequency'?$('base').valueAsNumber:
          math.fromShaft($('rpm').valueAsNumber,$('pairs').valueAsNumber);
        summary=math.fit(state.frame,base,$('count').valueAsNumber);
        show();
      }catch(e){clear('');note(e.message,true);}
    }
    $('form').addEventListener('submit',e=>{e.preventDefault();fit();});
    $('form').addEventListener('input',()=>{switchMode();clear();});
    $('peak').onclick=()=>{
      if(!state)return;
      clear('');
      try{
        $('base').value=String(Number(math.estimate(state.frame).toPrecision(7)));
        note('已按最大非直流谱峰估计频率。若峰值来自开关或其他谐波，请改填实际基波。');
      }catch(e){note(e.message,true);}
    };
    $('locate').onclick=()=>{
      if(!summary)return;
      locate(summary.items[pick].hz);
    };
    $('export').onclick=()=>{
      if(!summary)return;
      const s=summary;
      const table=[['channel','start_s','samples','sample_rate_Hz','nominal_Hz','highest_order','thd_pct','residual_rms',
        'order','frequency_Hz','rms','peak','percent_of_fundamental','phase_deg_cosine','nearest_bin','bin_Hz','bin_peak','window','subtract_mean']];
      for(const v of s.items){
        const b=state.frame.bins[v.bin];
        table.push([state.name,state.origin,state.frame.n,state.frame.fs,s.frequency,s.used,100*s.thd,s.residualRms,
          v.order,v.hz,v.rms,v.peak,v.relative*100,v.phase??'',v.bin,b.frequency,b.amplitude,state.window,Number(state.dc)]);
      }
      const csv=table.map(row=>row.map(v=>MotorData.quote(v)).join(',')).join('\r\n')+'\r\n';
      const href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
      const a=document.createElement('a');a.href=href;a.download='motor-harmonics.csv';
      a.click();setTimeout(()=>URL.revokeObjectURL(href),5000);
    };
    return {
      confirmed(){return summary?{frequency:summary.frequency,order:summary.requested}:null;},
      reset(frequency=null,highest=null){
        if(highest!==null)$('count').value=String(highest);
        state=null;clear('');
        $('mode').value='frequency';$('base').value=frequency===null?'':frequency;
        $('rpm').value='';$('pairs').value='';switchMode();
      },
      window(current,auto=false){
        state=current;
        clear(current?'确认基波与最高阶次后计算。':'');
        if(current&&auto&&$('base').value)fit();
      }
    };
  }
  root.MotorHarmonicPanel={create};
})(globalThis);
