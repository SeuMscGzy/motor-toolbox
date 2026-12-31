(function(root){
  'use strict';
  const { $,read,num,set,field,display,text,el,fmt,colors,time,measure,mapping,table,action,startSingle,plot }=root.DriveDesk;
  const model=root.MotorTiming;
  const {make,ticks}=root.DrivePlot;
  function example(kind){
    if(kind==='edges'||kind==='overlap')return DriveTraces.logicPwm('--'+kind);
    return DriveTraces.pwm(kind==='center'?'--center':'--csv');}
  function defaults(data,kind,c){
    const sample=c.edge>=0&&c.trigger>=0&&c.nextEdge>=0,write=c.write>=0&&c.target>=0;
    set('mode',write&&!sample?'update':sample&&!write?'sample':'both');
    set('settling',kind?0.8:'');set('guard',kind?0.3:'');
    set('jitter',kind?0.1:0);set('tick',kind?50:0);
    for(const key of ['latency','setup','tolerance'])set(key,0);
    set('duration','');
    root.MotorGateView.defaults(data,kind,c);
  }
  function sync(){
    const s=read('mode')!=='update',w=read('mode')!=='sample',cols=mapping();
    const edges=read('mode')==='edges';
    display('sample-fields',s&&!edges);display('update-fields',w&&!edges);
    root.MotorGateView.sync(edges);
    if(edges)return;
    $('duration').disabled=cols.hold>=0;
    const description=[];
    if(s)description.push('建立 '+(read('settling')||'—')+' μs','后沿预留 '+(read('guard')||'—')+' μs',
      '触发不确定度 ±'+(read('jitter')||'—')+' μs');
    if(w)description.push(cols.loaded<0?'未选实测装载列':'已选实测装载列');
    text('config-note',description.join('  ·  '));
    text('conditions','每一行对应一个 PWM 周期。事件时刻都从本周期起点计时，跨周期请展开。带 ns、ms 或 s 单位的列自动换算到 μs，未标注时按 μs 读取。');
  }
  const us=v=>measure(v,'μs',6);
  function lanePlot(title,items,lines){
    const fig=el('figure','','dr-time-zoom'),caption=el('figcaption',title);
    const svg=make('svg',{role:'img','aria-label':title,viewBox:'0 0 524 176'});
    fig.append(caption,svg);
    const left=94,right=495,top=12,bottom=132,events=items.flatMap(i=>[i.a,i.b]).concat(lines.map(i=>i.at));
    let lo=Math.min(...events),hi=Math.max(...events);
    const extra=hi===lo?1:(hi-lo)*.085;
    lo-=extra;hi+=extra;
    const x=v=>left+(v-lo)/(hi-lo)*(right-left);
    const add=(tag,attr,txt)=>svg.append(make(tag,attr,txt));
    const label=(pos,y,s,anchor='start',color='#d6e8e9')=>add('text',{x:pos,y,'text-anchor':anchor,fill:color,'font-size':13},s);
    const line=(xx,y,yy,stroke,dash='none')=>add('path',{d:'M'+xx+' '+y+'V'+yy,stroke,'stroke-dasharray':dash,'stroke-width':1});
    for(const t of ticks(lo,hi,5)){
      line(x(t),top,bottom,'#335560');
      label(x(t),bottom+17,fmt(t,6),'middle','#bbd4d6');
    }
    label(right,170,'本周期起点后的时间 / μs','end');
    const dy=(bottom-top)/items.length;
    items.forEach((i,j)=>{
      const y=top+(j+.5)*dy;
      label(13,y+4,i.label);
      add('path',{d:'M'+left+' '+y+'H'+right,stroke:'#375760','stroke-width':1});
      if(i.b<i.a){
        label((left+right)/2,y+5,'无可用区间','middle','#ffc096');
      }else{
        add('rect',{x:x(i.a),y:y-6,width:Math.max(2,x(i.b)-x(i.a)),height:12,rx:3,fill:i.color,opacity:.88});
        for(const point of i.at??[]){
          if(point!==null)add('circle',{cx:x(point),cy:y,r:5.6,fill:'#fff4c3',stroke:'#08202b','stroke-width':1.4});
        }
      }
    });
    for(const e of lines){
      line(x(e.at),top-6,bottom,e.color,'4 4');
      add('path',{d:'M'+x(e.at)+' '+top+'l-5 -8h10z',fill:e.color});
    }
    return fig;
  }
  function cycleView(r){
    const container=$('inspector');
    const heading=el('h3'),grid=el('div','','dr-time-grid');
    container.append(heading,grid);
    function note(figure,description,value){
      figure.append(el('p',description),el('p',value,'dr-action-note'));
      grid.append(figure);
    }
    return index=>{
      const x=model.inspect(r,index);
      heading.textContent='第 '+(r.range.first+index+1)+' 个周期　·　记录时刻 '+time(x.time_s);
      grid.replaceChildren();
      if(r.sample){
        const w=x.window;
        const chart=lanePlot('采集区间与开关沿',[
          {label:'两开关沿',a:x.edge_us,b:x.next_edge_us,color:'#81aac8'},
          {label:'允许采集',a:w.opening,b:w.closing,color:colors[0]},
          {label:'实际采集',a:w.start,b:x.hold_us,color:w.margin<0?'#ff996e':colors[2]},
          {label:'可选触发',a:w.a,b:w.b,at:[w.suggested],color:'#7fb5a5'}
        ],[{at:x.trigger_us,color:'#ffcb90'}]);
        const result=w.suggested===null?(w.width<0?'采集时长超过可用时间，无可行的触发时刻。':'区间里没有完整的计数拍，请核对计数分辨率。'):
          '可在 '+us(w.a)+' 至 '+us(w.b)+' 触发。圆点为参考时刻 '+us(w.suggested)+(w.count===null?'。':'，相对周期起点第 '+w.count+' 拍。');
        note(chart,'虚线标出当前触发 '+us(x.trigger_us)+'。前侧余量 '+us(w.head)+'，后侧余量 '+us(w.tail)+'。',result);
      }
      if(r.write){
        const first=x.eoc_us??x.write_us;
        const items=[
          {label:r.write.compute?'转换后处理':'写入',a:first,b:x.write_us,at:[x.write_us],color:'#99b6ff'},
          {label:'写入预留',a:x.deadline_us,b:x.target_us,at:[x.deadline_us],color:colors[1]}
        ];
        if(r.observed)items.push({label:'实测装载',a:Math.min(x.loaded_us,x.target_us),b:Math.max(x.loaded_us,x.target_us),
          at:[x.loaded_us],color:x.late_load||x.early_load?'#ff956c':colors[0]});
        const chart=lanePlot('写入与装载',items,[{at:x.target_us,color:colors[0]}]);
        const observed=r.observed?'实测装载 '+us(x.loaded_us)+'，相对目标 '+(x.load_delta_us>0?'+':'')+us(x.load_delta_us)+'。'+
          (x.load_before_write?'装载早于写入，先核对记录行与对应的更新事件。':''):'缺少实测装载时刻。只能判断写入余量，不能确认实际生效时刻。';
        note(chart,'虚线为目标装载 '+us(x.target_us)+'。写入 '+us(x.write_us)+'，余量 '+us(x.write_margin_us)+'。',observed);
      }
    };
  }
  function details(r){
    const options=[];
    const {rows,map:m}=r.series;
    const add=(label,key,condition)=>options.push({label,key,condition});
    if(r.observed){
      add('装载早于写入','load_before_write',v=>v>0);
      add('装载晚于目标','late_load',v=>v>0);
      add('装载早于目标','early_load',v=>v>0);
    }
    if(r.write)add('写入无正余量','write_margin_us',v=>v<=0);
    if(r.sample){
      add('触发点无解','infeasible',v=>v>0);
      add('采集越界','sample_margin_us',v=>v<0);
      add('采集恰好压线','sample_margin_us',v=>v===0);
    }
    const picks=[];
    for(let i=0;i<rows.length;i++){
      const reasons=options.filter(o=>o.condition(rows[i][m[o.key]]));
      if(reasons.length)picks.push(i);
    }
    if(!picks.length)return;
    const root=$('table');
    const nav=el('div','','dr-pager');
    const label=el('span'),prev=el('button','上一页'),next=el('button','下一页'),wrap=el('div');
    nav.append(label,prev,next);root.append(nav,wrap);
    let offset=0;
    const render=()=>{
      wrap.replaceChildren();
      const n=Math.min(picks.length,offset+8);
      label.textContent='需核对的周期　'+(offset+1)+'–'+n+' / '+picks.length;
      prev.disabled=offset===0;next.disabled=n===picks.length;
      table('', ['周期','时刻','检查项',...(r.sample?['采集余量 / μs']:[]),...(r.write?['写入余量 / μs']:[]),
        ...(r.observed?['装载偏差 / μs']:[])],
        picks.slice(offset,n).map(i=>{
          const x=rows[i];
          const go=action('第 '+(i+r.range.first+1)+' 拍',i);
          go.addEventListener('click',()=>$('inspector').scrollIntoView({block:'center'}));
          return [go,time(x[0]),options.filter(o=>o.condition(x[m[o.key]])).map(o=>o.label).join('、'),
            ...(r.sample?[fmt(x[m.sample_margin_us])]:[]),...(r.write?[fmt(x[m.write_margin_us])]:[]),
            ...(r.observed?[fmt(x[m.load_delta_us])]:[])];
        }),wrap);
    };
    prev.onclick=()=>{offset=Math.max(0,offset-8);render();};
    next.onclick=()=>{if(offset+8<picks.length)offset+=8;render();};render();
  }
  function run(data,range) {
    const c=mapping();
    if(read('mode')==='edges')return root.MotorGateView.run(data,range);
    const r=model.evaluate(data,c,{...range,mode:read('mode'),settling:num('settling'),guard:num('guard'),
      duration:num('duration'),jitter:num('jitter'),latency:num('latency'),tickNs:num('tick'),
      setup:num('setup'),tolerance:num('tolerance')});
    const {series,sample:s,write:w,observed:o}=r;
    const {map:m,rows}=series;
    const entries=[],marks=[],tracks=[],parts=[];
    const levels=[{y:0,color:'#ffad76'}];
    if(s){
      parts.push('采集区间越界 '+s.violations.total+' 个周期。'+(s.infeasible.total?'其中 '+s.infeasible.total+' 个周期找不到可行的触发点。':'所有周期均有可行触发点。'));
      entries.push(['最小采集余量',us(s.margin.min),'恰好压线 '+s.atEdge.total+' 次',s.margin.min<=0],
        ['采集越界',s.violations.total+' / '+rows.length,'最小窗口宽度 '+us(s.window.min),s.violations.total>0]);
      marks.push(['采集余量最小',s.margin.minAt]);
      tracks.push({name:'采集余量',unit:'μs',levels,lines:[{name:'前后较小值',col:m.sample_margin_us}]});
    }
    if(w){
      parts.push('写入余量不大于零的有 '+w.risk.total+' 个周期。');
      entries.push(['最小写入余量',us(w.margin.min),'无正余量 '+w.risk.total+' 次',w.margin.min<=0]);
      if(w.compute)entries.push(['转换完成至写入 P95',us(w.compute.p95),'最长 '+us(w.compute.max)]);
      marks.push(['写入余量最小',w.margin.minAt]);
      tracks.push({name:'写入余量',unit:'μs',levels,lines:[{name:'截止减写入',col:m.write_margin_us,color:colors[2]}]});
      if(!o)parts.push('没有实测装载时刻，无法判断哪一拍实际生效。');
    }
    if(o){
      entries.push(['实测装载延后',o.late.total+' 次','提前 '+o.early.total+' 次',o.late.total+o.early.total>0]);
      parts.push('按实测装载时刻，有 '+o.late.total+' 次延后、'+o.early.total+' 次提前。');
      if(o.mismatch.total)parts.push('其中 '+o.mismatch.total+' 次装载早于对应写入，请先核对事件关联。');
      if(o.late.total)marks.push(['首次装载延后',o.late.items[0].first]);
      tracks.push({name:'装载偏差',unit:'μs',lines:[{name:'实际减目标',col:m.load_delta_us,color:colors[1]}]});
    }
    let follow;
    return {title:'周期时序核对',finding:parts.join(''),entries,tracks,rows,series,marks,
      signal:s?'sample_margin_us':'write_margin_us',
      columns:['sample_margin_us','headroom_us','tailroom_us','window_us','infeasible',
        'compute_us','write_margin_us','load_delta_us','late_load','early_load','load_before_write'],
      initial:s?s.margin.minAt:w.margin.minAt,selected:s?c.trigger:c.write,
      render(){follow=cycleView(r);details(r);},
      follow:k=>follow(k),file:'motor-pwm-timing',
      exportData:()=>{
        const list=[['time_s',...series.names,...(s?['suggested_trigger_us','relative_ticks']:[])]];
        rows.forEach((row,k)=>{
          if(!s){list.push(row);return;}
          const x=model.inspect(r,k).window;
          list.push([...row,x.suggested??'',x.count??'']);
        });
        return DriveDesk.csv(list);
      }};
  }
  if(location.hash==='#gate-edges')set('sample','edges');
  startSingle({example,defaults,sync,run});
  window.addEventListener('hashchange',()=>{
    if(location.hash!=='#gate-edges'||read('mode')==='edges')return;
    if(read('sample')){
      set('sample','edges');$('sample').dispatchEvent(new Event('change',{bubbles:true}));
    }else{
      set('mode','edges');$('mode').dispatchEvent(new Event('input',{bubbles:true}));
    }
  });
})(globalThis);
