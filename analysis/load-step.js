/* One event, one fixed-speed plateau. Keep the original time for CSV and
   show elapsed time since the actual load marker on the chart. */
(function(root){
  'use strict';
  function create({$,plot,svg,fmt,axes,pointCursor,chartWindow,describeChart,makeTable}){
    const by=k=>document.getElementById('load-'+k),core=root.MotorLoadStep;
    const extra=['signal','event','band','hold'].map(by);
    const speed=n=>Number(n.toFixed(3))+' r/min';
    const ms=n=>Number(n.toFixed(4))+' ms';
    const clock=n=>fmt(n)+' s';
    let data=null,active=false;
    const selected=()=>by('signal').value===''?-1:+by('signal').value;
    function update(){
      if(!active||!data)return;
      const menu=by('event'),old=menu.value;
      const t0=$('start').valueAsNumber,t1=$('end').valueAsNumber;
      const list=core.events(data.rows,selected()).filter(e=>e.t>t0&&e.t<t1);
      const unit=DriveCore.describe(data.names[selected()]||'').unit;
      menu.replaceChildren(...list.slice(0,256).map(e=>new Option(
        clock(e.t)+'　'+fmt(e.before)+' → '+fmt(e.after)+(unit?' '+unit:''),String(e.index))));
      if(!list.length)menu.add(new Option('未找到切换，请核对负载列与选区',''));
      else if(list.slice(0,256).some(e=>String(e.index)===old))menu.value=old;
      by('tip').textContent=list.length>256?'显示前 256 次切换。可缩小时间范围后再选。':
        '以切换前的稳速段作检查，到下次负载或转速给定变化时截止。';
    }
    for(const field of [by('signal'),$('start'),$('end')])field.addEventListener('input',update);
    function setup(record,sample,on){
      data=record;active=on;
      for(const f of extra){f.disabled=!active;f.closest('label').hidden=!active;}
      by('row').hidden=by('info').hidden=!active;
      $('results').toggleAttribute('data-load',active);
      if(!active)return;
      const fit=DriveCore.loadSignals(data.names);
      by('signal').replaceChildren(new Option('选择负载指令或标志',''),...data.names.map((n,i)=>new Option(n,String(i))));
      by('signal').value=fit.load<0?'':String(fit.load);
      if(fit.reference>=0)$('reference').value=String(fit.reference);
      if(fit.signal>=0)$('signal').value=String(fit.signal);
      by('event').replaceChildren();
      update();
    }
    function render(options){
      const z=core.inspect(data,{...options,load:selected(),edge:by('event').value===''?-1:+by('event').value,
        band:by('band').valueAsNumber,hold:by('hold').valueAsNumber});
      const ok=z.recovery!==null,rows=z.series;
      const labels={inside:'全程未越带',back:'已回到允许带内',short:'带内记录过短',outside:'末点仍在带外'};
      const note=document.createElement('span');
      note.className='measure-reading'+(ok?'':' warn');
      note.textContent='给定 '+speed(z.goal)+'，允许偏差 ±'+speed(z.band)+'。'+
        (ok?'按最后一次进入允许带的样点计时，连续保持至少 '+ms(z.hold)+'。':'当前记录不能确认回稳时间，请补录稳定段或检查给定与负载通道。');
      if(z.status==='inside')note.textContent='给定 '+speed(z.goal)+'，本次转速偏差始终不超过 ±'+speed(z.band)+'。';
      $('summary').replaceChildren(labels[z.status],note);
      const fields=[
        ['load_t0','负载切换',clock(z.t0)],['load_peak','最大偏差（带符号）',speed(z.change)],
        ['load_peak_time','峰值时刻',ms(z.peakMs)],['load_recovery','回稳时间',ok?(z.status==='inside'?'未越带':ms(z.recoveryMs)):'未确认'],
        ['load_end','末点偏差',speed(z.endError)]];
      $('metrics').replaceChildren(...fields.map(([id,key,value])=>{
        const group=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
        dt.textContent=key;dd.textContent=value;group.append(dt,dd);group.dataset.metric=id;return group;
      }));
      const indices=[z.origin,z.peak,z.recovery,rows.length-1],titles=['切换','偏差峰值','稳定入带','区间末点'];
      makeTable('相对切换时刻的读数',['位置','时间 / ms','转速 / (r/min)'],indices.map((k,i)=>
        [titles[i],k==null?'—':fmt(rows[k][1]),k==null?'—':fmt(rows[k][4])]));
      const units=z.unit?' '+z.unit:'';
      describeChart('负载 '+fmt(z.prior)+' → '+fmt(z.level)+units,
        '切换前 '+ms(z.hold)+' 内最大绝对偏差为 '+speed(z.preWorst)+'。'+
        '偏差取反馈减给定，负值表示转速数值低于给定。'+
        (z.status==='short'?'末尾只观察到 '+ms(z.dwell)+' 的带内数据。':''));
      let chosen=z.peak;
      const endT=rows.at(-1)[1];
      const zEnd=Math.max(Math.max(z.recoveryMs||0,z.peakMs)*1.55,z.hold*2);
      chartWindow(zEnd<endT*.8,'放大扰动段','显示全段',near=>{
        const last=near?rows.findIndex(r=>r[1]>=zEnd):rows.length-1;
        let max=z.band;
        for(let k=0;k<=last;k++)max=Math.max(max,Math.abs(rows[k][5]));
        const {x,y,top,bottom}=axes(rows[0][1],rows[last][1],-max*1.23,max*1.23,'距负载切换 / ms');
        const a=x(rows[0][1]),b=x(rows[last][1]);
        svg('rect',{x:a,y:y(z.band),width:b-a,height:y(-z.band)-y(z.band),fill:'#74e4c1','fill-opacity':.105});
        for(const bound of [-z.band,z.band])svg('path',{d:'M'+a+' '+y(bound)+'H'+b,'stroke-dasharray':'5 5',stroke:'#8bd7c3',fill:'none'});
        for(const [k,color] of [[z.origin,'#ffbc7d'],[z.status==='back'?z.recovery:null,'#b3baff']]){
          if(k==null||k>last)continue;
          const px=x(rows[k][1]);
          svg('path',{d:'M'+px+' '+top+'V'+bottom,'stroke-dasharray':'4 3',stroke:color,fill:'none'});
        }
        // Retain both extrema in chronological order, even in a dense capture.
        const points=[],stride=Math.max(1,Math.ceil((last+1)/1200));
        for(let j=0;j<=last;j+=stride){
          const end=Math.min(last,j+stride-1);
          let lo=j,hi=j;
          for(let k=j+1;k<=end;k++){
            if(rows[k][5]<rows[lo][5])lo=k;
            if(rows[k][5]>rows[hi][5])hi=k;
          }
          points.push(j,Math.min(hi,lo),Math.max(hi,lo),end);
        }
        svg('path',{d:[...new Set(points)].map((k,j)=>(j?'L':'M')+x(rows[k][1]).toFixed(2)+' '+y(rows[k][5]).toFixed(2)).join(''),
          stroke:'#8ce9d1','stroke-width':2.6,fill:'none','stroke-linejoin':'round'});
        svg('circle',{cx:x(z.peakMs),cy:y(z.change),r:5,fill:'#ffbe84',stroke:'#123744','stroke-width':1.8});
        if(chosen>last)chosen=z.peak;
        pointCursor(last+1,k=>({px:x(rows[k][1]),py:y(rows[k][5]),text:ms(rows[k][1])+'　偏差 '+speed(rows[k][5])}),
          chosen,indices,k=>{chosen=k;});
        return '橙线为负载切换，浅色区为允许带。'+(ok&&z.status!=='inside'?'紫线为最后入带时刻。':'');
      });
      $('results').hidden=false;$('export').disabled=false;
      return z;
    }
    return {setup,render,update};
  }
  root.MotorLoadView={create};
})(globalThis);
