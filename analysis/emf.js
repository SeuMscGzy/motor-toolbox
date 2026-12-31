/* Open-circuit winding data share the same shaft/record selector as
   order tracking. Carry the actual sample and time limits across tabs. */
(function(root){
  'use strict';
  const get=k=>document.getElementById('emf-'+k);
  const core=root.MotorEmf;
  function create({$,fmt,plot,svg,axes,chartWindow,pointCursor,makeTable,describeChart,select}){
    const heading=document.querySelector('.measurement-head p');
    const headingTitle=document.querySelector('.measurement-head h1'),oldTitle=headingTitle.textContent;
    const label=$('signal').closest('label').firstChild,oldLabel=label.nodeValue;
    const windowLabel=$('window').closest('label');
    const confirm=get('confirmed'),pairs=get('poles'),selector=$('emf-case');
    const notes=[...document.querySelectorAll('.measurement-help > p')];
    let active=false,example=false;
    function show(){
      selector.hidden=selector.disabled=!(active&&example);
      $('sample').textContent=selector.hidden?'载入合成样例':'重置样例';
    }
    function mode(state){
      active=state;
      headingTitle.textContent=active?'永磁磁链辨识':oldTitle;
      label.nodeValue=active?'开路线电压':oldLabel;
      $('window').disabled=windowLabel.hidden=active;
      get('params').hidden=pairs.disabled=confirm.disabled=!active;
      get('help').hidden=!active;
      for(const [i,row]of notes.entries())if(i!==1)row.hidden=active;
      $('results').toggleAttribute('data-emf',active);
      if(active)heading.textContent='用同一时段的机械转速和开路线电压，提取线电压基波，估算永磁同步电机的每相磁链。请先核对绕组接法与极对数。';
      show();
    }
    function setup(record,synthetic){
      example=synthetic;
      show();
      const known=synthetic&&record.source==='identify'&&record.mode.startsWith('--emf');
      confirm.checked=!!known;
      pairs.value=known?'4':'';
      if(known)selector.value=record.mode;
    }
    selector.addEventListener('change',()=>{if(!selector.disabled)select(selector.value);});
    for(const el of [$('signal'),$('shaft'),$('kind')]){
      el.addEventListener('input',()=>{confirm.checked=false;});
    }
    function render(data,options){
      if(!confirm.checked)confirm.focus();
      const z=core.inspect(data,{...options,poles:pairs.valueAsNumber,confirmed:confirm.checked});
      const pretty=(n,digits=5)=>n===null?'—':n===0?'0':String(+n.toPrecision(digits));
      const note=document.createElement('span');
      note.className='measure-reading'+(z.warnings.length?' warn':'');
      const observed=z.measured===null?'':'电压每机械圈约 '+pretty(z.measured,4)+' 个周期。';
      note.textContent=observed+(z.warnings.length?z.warnings.join('。')+'。':
        '只取线电压的基波。转矩常数按峰值电流计算，适用于直轴电流为零的工况。');
      $('summary').replaceChildren(z.warnings.length?'请复核测量条件':'磁链估算',note);
      const metrics=[
        ['speed','机械转速',pretty(z.speed,6)+' r/min'],['frequency','电气频率',pretty(z.frequency)+' Hz'],
        ['rms','线电压基波有效值',pretty(z.lineRms)+' V'],['flux','每相永磁磁链',pretty(z.flux)+' Wb'],
        ['kt','转矩常数',pretty(z.kt)+' N·m/A']];
      $('metrics').replaceChildren(...metrics.map(([id,key,value])=>{
        const group=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=key;dd.textContent=value;group.append(dt,dd);group.dataset.metric='emf_'+id;return group;
      }));
      makeTable('线电压与相电压',['量','读数'],[
        ['线电压基波峰值',pretty(z.linePeak)+' V'],['相电压基波峰值',pretty(z.phasePeak)+' V'],
        ['线电压峰值常数',pretty(z.ke)+' V/krpm'],['直流分量',pretty(z.dc)+' V'],
        ['谐波畸变率（2–7 次）',pretty(z.thd,4)+' %']]);
      const spread=z.spread<.001?'小于 0.001%':'最大为 '+pretty(z.spread,3)+'%';
      describeChart('同一转速下的换算',
        '分段转速相对均速的偏差'+spread+'。相电压峰值 '+pretty(z.phasePeak)+' V 除以电角速度幅值 '+
        pretty(tau*z.frequency)+' rad/s，得到 '+pretty(z.flux)+' Wb。');
      const rest=z.values.map((v,i)=>v-z.fundamental[i]-z.dc);
      const toggle=document.createElement('button');
      toggle.id='emf-difference';toggle.type='button';toggle.className='chart-window';
      toggle.setAttribute('aria-controls',plot.id);
      let reduced=false;
      let chosen=z.cycles.findIndex(t=>t>=.2);
      if(chosen<0)chosen=0;
      function line(values,first,last,x,y,color,width,dash){
        // Preserve spikes as well as their temporal order.
        const step=Math.max(1,Math.ceil((last-first+1)/1150));
        let path='',prev=-1;
        for(let i=first;i<=last;i+=step){
          const end=Math.min(i+step-1,last);
          let low=i,high=i;
          for(let j=i+1;j<=end;j++){
            if(values[j]<values[low])low=j;
            if(values[j]>values[high])high=j;
          }
          for(const j of [i,Math.min(low,high),Math.max(low,high),end]){
            if(j===prev)continue;
            path+=(j===first?'M':'L')+x(z.cycles[j]).toFixed(2)+' '+y(values[j]).toFixed(2);
            prev=j;
          }
        }
        svg('path',{d:path,fill:'none',stroke:color,'stroke-width':width,'stroke-dasharray':dash,'stroke-linejoin':'round'});
      }
      const redraw=chartWindow(z.cycles.at(-1)>2.4,'查看整段','仅看两周期',whole=>{
        toggle.setAttribute('aria-pressed',String(reduced));
        toggle.textContent=reduced?'对照基波':'扣除基波';
        const shown=reduced?rest:z.values;
        plot.parentElement.querySelector('figcaption').textContent=reduced?'剩余电压 / V':'线电压 / V';
        plot.setAttribute('aria-label',reduced?'扣除直流和基波后的电压，单位伏':'开路线电压与基波，单位伏');
        // By default, draw two local electrical cycles so the residual is visible.
        let first=0,last=z.n-1;
        if(!whole&&z.cycles.at(-1)>2.4){
          const a=Math.min(Math.max(0,z.cycles[chosen]-1),z.cycles.at(-1)-2);
          first=z.cycles.findIndex(t=>t>=a);
          last=z.cycles.findLastIndex(t=>t<=a+2);
        }
        let max=reduced?z.linePeak*.001:z.linePeak;
        for(let k=first;k<=last;k++)max=Math.max(max,Math.abs(shown[k]));
        const {x,y}=axes(z.cycles[first],z.cycles[last],-1.16*max,1.16*max,'距选区起点 / 电周期');
        line(shown,first,last,x,y,'#82e7d2',2.5,'none');
        if(!reduced)line(z.fundamental,first,last,x,y,'#ffbd7f',2.25,'6 4');
        pointCursor(last-first+1,k=>{
          const j=k+first;
          return {px:x(z.cycles[j]),py:y(shown[j]),text:fmt(z.rows[j][0])+' s　'+pretty(shown[j])+' V'+
            (reduced?'':'　基波 '+pretty(z.fundamental[j])+' V')};
        },chosen-first,null,k=>{chosen=k+first;});
        return reduced?'已扣除直流与基波，保留谐波和噪声。':'青线为线电压，橙色虚线为基波。读数取整个选区。';
      });
      toggle.onclick=()=>{reduced=!reduced;redraw();};
      $('legend').insertBefore(toggle,$('legend').querySelector('button'));
      $('results').hidden=false;$('export').disabled=false;
      return z;
    }
    const tau=Math.PI*2;
    return {setup,mode,render,get active(){return active;}};
  }
  root.MotorEmfView={create};
})(globalThis);
