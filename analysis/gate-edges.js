/* Inspect the two transitions in the same cycle. All timing decisions are
   taken on the original samples in gate-edges-core, never on a rendered line. */
(function(root){
  'use strict';
  const { $,read,num,set,display,text,el,fmt,measure,mapping,table,action,plot }=root.DriveDesk;
  const {make,colors,ticks}=root.DrivePlot;
  const model=root.MotorGateEdges;
  const labels={positive:'两路均无效',overlap:'逻辑交叠',uncertain:'次序待定'};
  const us=x=>measure(x,'μs',6);
  function defaults(data,kind,c){
    const example=['edges','overlap'].includes(kind);
    if(example||data.operation==='edges'||c.gateH>=0&&c.gateL>=0&&data.operation!=='pwm'||
        !kind&&!data.operation&&location.hash==='#gate-edges'&&c.trigger<0&&c.write<0)set('mode','edges');
    for(const key of ['H','L']){
      set('level'+key,example?1.65:'');
      set('active'+key,'high');
    }
    set('hysteresis',example ? .2 : 0);set('skew',0);
  }
  function sync(on){
    display('edge-fields',on);
    text('config-title',on?'两路信号与判定门限':'事件列与时间参数');
    if(!on)return;
    const leg=k=>(read('active'+k)==='high'?'高有效':'低有效')+' '+(read('level'+k)||'待填')+' V';
    text('config-note','上路'+leg('H')+'　·　下路'+leg('L')+'　·　滞回 '+(read('hysteresis')||'—')+' V　·　通道时差 ±'+(read('skew')||'—')+' ns');
    text('conditions','每行是同一时刻的两路逻辑电平。按实际逻辑门限填入电压，mV 列自动换算。0 / 1 数字记录可用 0.5 区分状态。通道时差填零时仅计采样间隔，未计探头等路径的时间偏差。');
  }
  function locate(t,x){
    let a=0,b=t.length;
    while(a<b){const m=(a+b)>>>1;if(t[m]<x)a=m+1;else b=m;}
    return a;
  }
  function zoom(trace,gap,hl){
    const {t,dt,high,low,th,tl}=trace;
    const {off,on,state,value}=gap;
    const a=off.t,b=on.t;
    const pad=Math.max(5.2*dt,.34*Math.abs(a-b),off.b-off.a,on.b-on.a);
    const start=Math.min(a,b)-pad,stop=Math.max(a,b)+pad;
    const left=81,right=535,px=v=>left+(right-left)*(v-start)/(stop-start);
    const i=Math.max(0,locate(t,start)-1),j=Math.min(t.length-1,locate(t,stop)+1);
    const color=state==='overlap'?'#ff9e89':state==='positive'?'#8be8d4':'#ffdc89';
    const title=hl?'上路撤销 → 下路有效':'下路撤销 → 上路有效';
    const svg=make('svg',{viewBox:'0 0 560 266',role:'img','aria-label':title+'，间隔 '+us(value)+'，'+labels[state]});
    const line=(x,y,u,v,stroke,size=1,dash='')=>make('line',{x1:x,y1:y,x2:u,y2:v,stroke,'stroke-width':size,'stroke-dasharray':dash||'none'});
    const txt=(x,y,label,fill='#c6e0df',align='start',size=13,bold=false)=>
      make('text',{x,y,'font-size':size,'font-weight':bold?650:450,fill,'text-anchor':align},label);
    svg.append(make('rect',{width:560,height:266,fill:'#102d36',rx:10}),
      txt(18,25,title,'#f7fffd','start',16,true),
      txt(539,25,us(value)+'  ·  '+labels[state],color,'end',16,true));
    const lo=Math.min(a,b),hi=Math.max(a,b);
    svg.append(make('rect',{x:px(lo),y:46,width:Math.max(1,px(hi)-px(lo)),height:155,fill:color,opacity:.13}));
    const factor=stop-start<1?1000:1;
    for(const k of ticks((start-a)*factor,(stop-a)*factor,6)){
      const x=px(a+k/factor);
      svg.append(line(x,45,x,206,'#2c5059'),txt(x,222,fmt(k,4),'#c6dede','middle',12));
    }
    for(const [ix,vals,level,label,edge] of [[0,high,th,'上路',hl?off:on],[1,low,tl,'下路',hl?on:off]]){
      const y0=48+ix*83,base=y0+63;
      let min=level,max=level;
      for(let k=i;k<=j;k++){min=Math.min(min,vals[k]);max=Math.max(max,vals[k]);}
      const dy=Math.max(1e-15,max-min);
      const fy=v=>base-3-(v-min)/dy*56;
      const tone=colors[ix];
      svg.append(txt(17,y0+25,label,tone,'start',14,true),
        txt(17,y0+46,fmt(level,4)+' V',tone,'start',12),
        line(left,fy(level),right,fy(level),'#a0bcba',1.3,'4 5'));
      // Explicit clip and envelope keep dense captures responsive. Original
      // samples near each crossing are drawn when they are individually legible.
      const pane=make('svg',{x:left,y:y0,width:right-left,height:66,viewBox:left+' '+y0+' '+(right-left)+' 66',overflow:'hidden'});
      let path='';
      const n=j-i+1;
      function vertex(k){
        path+=(path?'L':'M')+px(t[k]).toFixed(2)+' '+fy(vals[k]).toFixed(2);
      }
      const jump=Math.max(1,Math.ceil(n/700));
      for(let m=i;m<=j;m+=jump){
        if(jump===1){vertex(m);continue;}
        let p=m,q=m;
        for(let k=m+1;k<Math.min(j+1,m+jump);k++){
          if(vals[k]<vals[p])p=k;if(vals[k]>vals[q])q=k;
        }
        vertex(Math.min(p,q));if(p!==q)vertex(Math.max(p,q));
      }
      pane.append(make('path',{d:path,stroke:tone,'stroke-width':2.15,fill:'none','stroke-linejoin':'round'}));
      if(n<85)for(let k=i;k<=j;k++)
        pane.append(make('circle',{cx:px(t[k]),cy:fy(vals[k]),r:2.35,fill:tone,stroke:'#0b2830','stroke-width':.8}));
      svg.append(pane,line(px(edge.t),43,px(edge.t),206,color,1.35,'4 3'),
        make('circle',{cx:px(edge.t),cy:fy(level),r:4.4,fill:'#102d36',stroke:'#fff','stroke-width':2}));
    }
    const barL=px(lo),barR=px(hi);
    svg.append(line(barL,39,barR,39,color,1.5),line(barL,35,barL,43,color,1.5),line(barR,35,barR,43,color,1.5));
    svg.append(txt(18,249,'间隔范围  '+fmt(gap.min,5)+' 至 '+us(gap.max),color,'start',13,true),
      txt(540,249,'相对撤销时刻 / '+(factor===1?'μs':'ns'),'#d8e7e7','end',13));
    return svg;
  }
  function inspector(r){
    const section=$('inspector'),head=el('div','','edge-heading');
    const h=el('h3'),prev=el('button','上一周期'),next=el('button','下一周期');
    let index=0;
    prev.onclick=()=>plot.jump(index-1);next.onclick=()=>plot.jump(index+1);
    head.append(h,prev,next);
    const figures=el('div','','edge-plots');
    const details=el('p','','dr-footnote');
    const note=el('p','每幅图都把本次撤销指令的门限交点设为零。圆环是门限交点，小点是原始采样值。横轴会按间隔放大，注意 ns 和 μs 的区别。','dr-footnote');
    section.append(head,figures,details,note);
    let queued=null;
    return k=>{
      index=k;
      const c=r.cycles[k];
      prev.disabled=k<=0;next.disabled=k>=r.cycles.length-1;
      h.textContent='第 '+c.cycle+' 周期的两次换向';
      details.textContent='上路起点 '+fmt(c.at,12)+' s，周期 '+us(c.period)+'。上路有效 '+us(c.highWidth)+'（'+fmt(c.duty)+'%），下路有效 '+us(c.lowWidth)+'。';
      if(queued!==null)cancelAnimationFrame(queued);
      queued=requestAnimationFrame(()=>{
        if(!figures.isConnected)return;
        figures.replaceChildren(zoom(r.trace,c.hl,true),zoom(r.trace,c.lh,false));
        queued=null;
      });
    };
  }

  function run(data,range){
    const c=mapping();
    const r=model.evaluate(data,c,{...range,high:num('levelH'),low:num('levelL'),
      band:num('hysteresis'),skewNs:num('skew'),invertH:read('activeH')==='low',invertL:read('activeL')==='low'});
    const {cycles,skipped,overlap,uncertain,minHL,minLH,period,trace,bounces}=r;
    const rows=cycles.map(item=>[item.at,item.hl.value,item.lh.value,item.duty]);
    const hl=cycles[minHL].hl,lh=cycles[minLH].lh;
    const pick=r.firstOverlap>=0?r.firstOverlap:r.alert>=0?r.alert:hl.value<=lh.value?minHL:minLH;
    const marks=[['上到下最小',minHL],['下到上最小',minLH]];
    const pending=cycles.findIndex(item=>[item.hl,item.lh].some(g=>g.state==='uncertain'));
    if(pending>=0)marks.push(['首次待定',pending]);
    let follow;
    const colour=x=>x.state!=='positive';
    const positive=cycles.length*2-overlap-uncertain;
    const intro='按两路逻辑门限配对 '+cycles.length+' 个周期。'+
      (skipped.length?'另有 '+skipped.length+' 个周期未配对，见排除表。':'')+
      (bounces?'滞回带内有 '+bounces+' 次未确认的门限回穿。':'')+
      '负间隔表示逻辑有效区交叠，不能据此判断功率管是否直通。';
    return {title:'互补 PWM 边沿间隔',finding:intro,
      entries:[
        ['上路撤销至下路有效',us(hl.value),'最小值 · 第 '+cycles[minHL].cycle+' 周期',colour(hl)],
        ['下路撤销至上路有效',us(lh.value),'最小值 · 第 '+cycles[minLH].cycle+' 周期',colour(lh)],
        ['逻辑交叠',overlap+' 次','正间隔 '+positive+' 次',!!overlap],
        ['次序待定',uncertain+' 次','采样间隔中位数 '+us(trace.dt),!!uncertain],
        ['周期中位数',us(period),'对应 '+measure(1000/period,'kHz')]
      ],
      tracks:[
        {name:'换向间隔',unit:'μs',levels:[{y:0,color:'#ff946f'}],
         lines:[{name:'上 → 下',col:1,discrete:true},{name:'下 → 上',col:2,discrete:true}]},
        {name:'有效占比',unit:'%',lines:[{name:'上路',col:3,color:colors[2],discrete:true}]}
      ],
      initial:pick,rows,marks,selected:c.gateH,chart:{spacing:period*1e-6,unit:'个周期'},
      render(){
        follow=inspector(r);
        const msg=el('p','间隔范围由两次门限交点各自的采样区间和给定的通道时差合成。范围跨过零或接触零时，边沿次序待定。'+
          (trace.skew===0?'本次未计通道时差。':'已计入 ±'+fmt(trace.skew*1000)+' ns 通道相对时差。')+
          '此处测量的是逻辑时序，不能当作电压误差折算的等效死区，也不能代替器件开关时间和互锁校核。','dr-footnote');
        $('inspector').append(msg);
        const flagged=cycles.flatMap((x,i)=>[x.hl,x.lh].map((gap,k)=>({gap,k,i})).filter(o=>colour(o.gap)));
        if(flagged.length)table('需复核的换向'+(flagged.length>40?' · 前 40 次':''),
          ['周期','方向','间隔','下界','上界','判读'],
          flagged.slice(0,40).map(({i,k,gap})=>[
            action('第 '+cycles[i].cycle+' 周期',i,true),k?'下 → 上':'上 → 下',us(gap.value),us(gap.min),us(gap.max),labels[gap.state]]));
        if(skipped.length)table('未配对周期'+(skipped.length>40?' · 前 40 个':''),
          ['周期','起始时间（s）','排除原因'],skipped.slice(0,40).map(x=>[x.cycle,fmt(x.at,12),x.reason]));
      },
      follow:i=>follow(i),
      recordAt(i){
        const item=cycles[i];
        const a=Math.max(0,item.H.on.left-5),b=Math.min(trace.n-1,item.next.off.right+5);
        const rows=data.rows.slice(trace.first+a,trace.first+b+1).map((row,j)=>[row[0],trace.high[a+j],trace.low[a+j]]);
        return {title:'第 '+item.cycle+' 周期及相邻边沿',series:{names:['pwm_h_V','pwm_l_V'],rows},
          index:item.H.off.left-a,channel:0,pair:[0,1]};
      },
      prefix:'仅使用完整脉冲，记录两端截断的脉冲不参与配对。',
      file:'motor-pwm-edges',exportData:()=>root.DriveDesk.csv(model.columns(r))
    };
  }
  root.MotorGateView={defaults,sync,run};
})(globalThis);
