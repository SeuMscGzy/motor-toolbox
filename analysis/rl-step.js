/* An offline two-point estimate, anchored to the stored voltage and current.
   The in-chart cursor always selects a recorded row. The three buttons report
   interpolated crossings and position the cursor on their nearest sample. */
(function(root){
  'use strict';
  function create({$,plot,svg,fmt,makeTable,axes,chartWindow,pointCursor,label,describeChart,switchMode,send}){
    const get=s=>document.getElementById('rl-'+s);
    const tabs=[document.getElementById('closed-step'),get('step'),document.getElementById('load-step')];
    const modes=[false,true,'load'];
    const intro=document.querySelector('.measurement-head p'),caption=plot.parentElement.querySelector('figcaption');
    const normal=[intro.textContent,caption.textContent];
    const labels=[$('reference'),$('signal'),$('start')].map(field=>field.closest('label').firstChild);
    const captions=labels.map(s=>s.nodeValue);
    const display=v=>v===0?'0':Number(v.toPrecision(5)).toString();
    const ms=t=>display(t*1000)+' ms';
    const abs=t=>Math.abs(t)<1e-14?'0':display(t);
    const originTexts=[...document.querySelectorAll('.measurement-help > p')];
    // Retain general CSV import help in both modes.
    let active=location.hash==='#rl-step',loadMode=location.hash==='#load-step',isDemo=false,direction='--step';
    function sync(){
      tabs.forEach((tab,i)=>tab.setAttribute('aria-pressed',String(modes[i]===(loadMode?'load':active))));
      intro.textContent=loadMode?'保持转速给定不变，按独立负载指令或投切标志定位。比较加载与卸载后的最大偏差、回稳时间。':active?'选取转子静止时的一次支路电压阶跃，保留变化前后的稳定段。由两端压差、电流差和响应时间估算支路参数。':normal[0];
      labels.forEach((node,i)=>node.nodeValue=loadMode?['机械转速给定','机械转速反馈','起始时间（s）'][i]:active?['支路端电压（V）','支路电流（A）','起始时间（s）'][i]:captions[i]);
      for(const el of [get('zone'),get('limit')]){
        el.disabled=!active;
        el.closest('label').hidden=!active;
      }
      get('known').disabled=!active;
      get('known').closest('.rl-check').hidden=!active;
      get('direction').hidden=!isDemo;
      get('direction').textContent=direction==='--fall'?'换成上升样例':'换成下降样例';
      for(const el of [$('band'),$('hold')]){
        el.closest('label').hidden=active||loadMode;
        el.disabled=active||loadMode;
      }
      document.getElementById('step-info').hidden=active||loadMode;
      if(active||loadMode)$('steps').hidden=true;
      const title=loadMode?'转速偏差 / (r/min)':active?'支路电流与一阶模型':normal[1];
      caption.textContent=title;
      plot.setAttribute('aria-label',title);
      $('results').toggleAttribute('data-rl',active);
      get('info').hidden=!active;
      originTexts.forEach((p,i)=>{if(i!==1)p.hidden=active||loadMode;});
    }
    function choose(next){
      if((loadMode?'load':active)===next)return;
      loadMode=next==='load';
      active=next===true;
      switchMode(next,isDemo);
    }
    tabs.forEach((tab,i)=>tab.addEventListener('click',()=>choose(modes[i])));
    get('direction').addEventListener('click',()=>{
      direction=direction==='--step'?'--fall':'--step';
      switchMode(true,true);
    });
    for(const el of [$('reference'),$('signal')]){
      el.addEventListener('input',()=>{if(active)get('known').checked=false;});
    }
    window.addEventListener('hashchange',()=>{
      const at=tabs.findIndex(t=>location.hash==='#'+t.id);if(at>=0)choose(modes[at]);
    });
    function setup(record,sample,forced=null){
      isDemo=sample;
      const match=DriveCore.windingSignals(record.names),speed=DriveCore.loadSignals(record.names);
      if(forced!==null){active=forced===true;loadMode=forced==='load';}
      else if(speed.found&&DriveCore.loadEvents(record.rows,speed.load).length){active=false;loadMode=true;}
      else if(match.found){active=true;loadMode=false;}
      else if(!sample){
        if(!record.names.some(name=>DriveCore.describe(name).unit==='V')&&
          record.names.every(name=>DriveCore.describe(name).unit))active=false;
        if(record.names.length<3||!record.names.some(s=>/负载|加载|load|^tl[_\[(]/i.test(s)))loadMode=false;
      }
      get('known').checked=sample&&active;
      if(active){
        if(match.voltage>=0)$('reference').value=String(match.voltage);
        if(match.current>=0)$('signal').value=String(match.current);
      }
      sync();
    }
    function draw(z){
      let residual=false,selectAt;
      const rows=z.rows;
      const markerNames=['10%','63.2%','90%'],accent=['#7be4d2','#ffc68d','#7be4d2'];
      const relative=t=>1000*(t-z.tEdge);
      const closest=t=>MotorData.nearest(rows,t);
      const a=Math.min(z.edge-1,closest(Math.min(z.t0,z.tEdge)-.6*z.tau));
      const b=Math.max(z.crossings[2].k,closest(Math.max(z.t0,z.tEdge)+4*z.tau));
      const canZoom=b-a<(rows.length-1)*.92;
      let selected=closest(z.crossings[1].t);
      const refresh=chartWindow(canZoom,'放大响应段','显示全段',zoomed=>{
        const first=zoomed?a:0,last=zoomed?b:rows.length-1;
        let lo=Infinity,hi=-Infinity;
        for(let j=first;j<=last;j++){
          const r=rows[j];
          lo=Math.min(lo,r[2],r[3]);hi=Math.max(hi,r[2],r[3]);
        }
        const margin=Math.max((hi-lo)*.17,Math.abs(z.di)*.08);
        const bound=Math.max(1e-12,1000*z.residual.absPeak)*1.25;
        const {x,y,top,bottom}=axes(relative(rows[first][0]),relative(rows[last][0]),residual?-bound:lo-margin,
          residual?bound:hi+margin,'相对电压跳变的时间 / ms');
        const X=t=>x(relative(t));
        const Y=r=>y(residual?r[4]*1000:r[2]);
        for(const region of [z.before,z.after]){
          const left=X(Math.max(region.from,rows[first][0])),right=X(Math.min(region.to,rows[last][0]));
          if(right>left)svg('rect',{x:left,width:right-left,y:top,height:bottom-top,fill:'#57c6b0','fill-opacity':.15});
        }
        const edge=X(z.tEdge);
        svg('path',{d:'M'+edge+' '+top+'V'+bottom,stroke:'#ffcb98','stroke-width':1.5,'stroke-dasharray':'5 4'});
        if(residual)svg('path',{d:'M83 '+y(0)+'H790',stroke:'#a0bcc0','stroke-width':1.25});
        function trace(key,scale,color,dash=''){
          const path=MotorData.envelope(rows,key,first,last,860).map(j=>
            X(rows[j][0]).toFixed(2)+' '+y(rows[j][key]*scale).toFixed(2)).join('L');
          svg('path',{d:'M'+path,stroke:color,'stroke-width':dash?2.4:3,fill:'none','stroke-dasharray':dash||'none',
            'stroke-linejoin':'round','stroke-linecap':'round','data-trace':key});
        }
        if(residual)trace(4,1000,'#85e6d4');
        else {
          trace(2,1,'#76ddcb');
          trace(3,1,'#ffe3ad','5 8');
        }
        const packed=X(z.crossings[2].t)-X(z.crossings[0].t)<150;
        z.crossings.forEach(({t,level},j)=>{
          const px=X(t),py=residual?y(0):y(level);
          svg('path',{d:'M'+px+' '+top+'V'+bottom,stroke:accent[j],'stroke-opacity':.42,'stroke-dasharray':'3 5'});
          svg('circle',{cx:px,cy:py,r:5,fill:'#183c45',stroke:accent[j],'stroke-width':2.4,'data-crossing':j});
          if(!packed||!residual){
            const align=px>720?'end':'start',dx=align==='end'?-10:10;
            const signed=z.di>0?1:-1;
            const ly=residual?py-21:Math.max(31,Math.min(232,py+signed*(j===0?-16:22)));
            label(px+dx,ly,accent[j],markerNames[j],align);
          }
        });
        const unit=residual?'mA':'A';
        const title=residual?'实测减模型 / mA':'支路电流与一阶模型 / A';
        caption.textContent=title;
        plot.setAttribute('aria-label',title);
        if(selected<first||selected>last)selected=closest(z.crossings[1].t);
        const point=k=>{
          const r=rows[k+first];
          return {px:X(r[0]),py:Y(r),text:ms(r[0])+'　'+display(residual?r[4]*1000:r[2])+' '+unit+
            (residual?'':'　模型 '+display(r[3])+' A')};
        };
        const move=pointCursor(last-first+1,point,selected-first,null,j=>{selected=first+j;});
        selectAt=k=>{selected=Math.max(first,Math.min(last,k));move(selected-first);};
        return residual?'实测电流减模型电流，竖线对应三次穿越。':'实线为实测，虚线为模型。'+(zoomed?'':'两端底色为取值窗口。');
      });
      const alt=document.createElement('button');
      alt.type='button';alt.className='chart-window';alt.id='rl-residual';
      alt.textContent='查看残差';alt.setAttribute('aria-pressed','false');
      alt.setAttribute('aria-controls',plot.id);
      alt.onclick=()=>{
        residual=!residual;
        alt.textContent=residual?'返回电流':'查看残差';alt.setAttribute('aria-pressed',String(residual));
        refresh();
      };
      $('legend').append(alt);
      const jumps=document.createElement('div');jumps.id='rl-cross';
      z.crossings.forEach((c,j)=>{
        const btn=document.createElement('button'),desc=document.createElement('small');
        btn.type='button';desc.textContent=markerNames[j]+' · '+display(c.level)+' A';
        btn.append(desc,ms(c.t));
        btn.title='定位至最接近该穿越时刻的实测样点';
        btn.onclick=()=>selectAt(closest(c.t));
        jumps.append(btn);
      });
      $('table').append(jumps);
    }
    function render(data,options){
      if(!get('known').checked)throw Error('请先确认转子静止、支路接线与极性。电流闭环给定的跳变请用「闭环响应」。');
      const z=MotorRLStep.fit(data,{voltage:options.reference,current:options.signal},
        {start:options.start,end:options.end,zone:get('zone').valueAsNumber,tolerance:get('limit').valueAsNumber});
      const s=document.createElement('span');
      s.className='measure-reading'+(z.warning?' warn':'');
      s.textContent=z.warning?(z.delayed?'电流模型起点与电压边沿错开，先检查通道对时和滤波延迟。':
        '复核点或全段残差偏大，请核对接线、稳态窗口和一阶模型是否适用。'):
        '电压变化 '+display(z.du)+' V，电流变化 '+display(z.di)+' A。估计值对应这段记录的接线与工作点。';
      $('summary').replaceChildren(z.warning?'支路估值待复核':'支路参数估计',s);
      const values=[
        ['R_ohm','支路电阻 R',display(z.resistance)+' Ω'],
        ['L_H','支路电感 L',display(1000*z.inductance)+' mH'],
        ['tau_s','时间常数 τ',ms(z.tau)],
        ['rise_s','10% 至 90%',ms(z.crossings[2].t-z.crossings[0].t)],
        ['peak_error_pct','最大残差 / 阶跃量',abs(z.peakPct)+' %'],
      ];
      $('metrics').replaceChildren(...values.map(([key,title,value])=>{
        const item=document.createElement('div'),term=document.createElement('dt'),def=document.createElement('dd');
        term.textContent=title;def.textContent=value;item.append(term,def);item.dataset.metric=key;return item;
      }));
      makeTable('平台均值与电流穿越时刻',['区间 / ms','电压 / V','电流 / A'],
        [z.before,z.after].map(w=>[display(1000*w.from)+' – '+display(1000*w.to),display(w.u),display(w.i)]));
      draw(z);
      const err=z.t63error*1e6;
      const delta=Math.abs(err)<z.crossings[1].dt*1e6?'与模型预测相差不到一个采样间隔（'+display(1e6*z.crossings[1].dt)+' μs）':'比模型预测'+(err>0?'晚 ':'早 ')+display(Math.abs(err))+' μs';
      describeChart('用 63.2% 位置复核','实测穿越比电压跳变晚 '+ms(z.measured63)+'，'+delta+'。残差峰值出现在 '+ms(z.rows[z.residual.absAt][0])+'。');
      const go=document.createElement('button');go.type='button';go.id='rl-probe';
      go.textContent='在波形中核对最大残差 →';
      go.onclick=()=>send(z);
      $('table').append(go);
      $('results').hidden=false;$('export').disabled=false;
      return z;
    }
    return {get active(){return active;},get loadMode(){return loadMode;},get direction(){return direction;},setup,render};
  }
  root.MotorRLDesk={create};
})(globalThis);
