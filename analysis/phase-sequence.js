/* Third view of the three-phase desk. Reuse the import, interval, channel
   mapping, export and report actions of the existing time-domain view. */
(function(root){
  'use strict';
  const core=root.MotorSequences;
  const el=id=>document.getElementById(id);
  const names={positive:'正序',negative:'负序',zero:'零序'};
  const colors={positive:'#70e6cf',negative:'#ffbc81',zero:'#c5adff'};
  function node(tag,text){
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    return n;
  }
  function create({$,plot,svg,fmt,makeTable}){
    let active=false,watch;
    function setMode(enabled){
      active=enabled;
      el('sequence-check').setAttribute('aria-pressed',String(enabled));
      $('results').toggleAttribute('data-sequence',enabled);
      $('form').toggleAttribute('data-sequence',enabled);
      el('phase-sequence-method').hidden=!enabled;
      for(const key of ['order','direction']){
        $(key).disabled=!enabled;
        $(key).closest('label').hidden=!enabled;
      }
    }
    function reset(){
      watch?.abort();
      watch=null;
      if(!active)return;
      plot.removeAttribute('aria-describedby');
      $('table').scrollTop=0;
      $('table').replaceChildren();
    }
    function render(data,options,unit){
      const r=core.measure(data,options);
      reset();
      watch=new AbortController();
      const on=(target,key,callback)=>target.addEventListener(key,callback,{signal:watch.signal});
      const signed=v=>v>0?'+'+fmt(v):v<0?'−'+fmt(-v):'0';
      const eff=v=>v<=r.floor?'≈0':String(Number(v.toPrecision(5)));
      const amp=v=>eff(v)+(unit?' '+unit:'');
      const freq=v=>v===0?'直流':signed(v)+' Hz';
      const describe=p=>'第 '+p.h+' 次'+names[p.key];
      const {fundamental:one,peak}=r;
      const row=(key,name,value)=>{
        const x=node('div');x.dataset.metric=key;
        x.append(node('dt',name),node('dd',value));
        return x;
      };
      $('metrics').replaceChildren(
        row('positive_rms','基波正序',amp(one.parts[0].rms)),
        row('negative_rms','基波负序',amp(one.parts[1].rms)),
        row('harmonic_peak',peak?'最大高次分量 · '+describe(peak):'最大高次分量',peak?amp(peak.rms):'≈0'),
        row('residual','三相中最大拟合残差',amp(r.residual)));
      const title=node('span',r.quiet?r.quiet.split('').join('、')+' 相缺少交流变化，请核对该路采样。':
        !one.lead?'给定频率处没有可辨的基波，请核对频率和稳态选区。':
        !one.lead.sign?'基波以零序为主，请核对各相采样与电流方向。':
        one.lead.sign!==r.direction?'基波以'+names[one.lead.key]+'为主，与所选同步轴反向。请确认转向和列序。':
        '基波以'+names[one.lead.key]+'为主。同步轴按 '+signed(r.direction*r.frequency)+' Hz 旋转。');
      title.className='measure-reading';
      $('summary').replaceChildren('谐波相序',title);
      const caption=plot.parentElement.querySelector('figcaption');
      caption.textContent='各次谐波的单相有效值'+(unit?'（'+unit+'）':'（原通道单位）')+' · 基波单列于表中';
      plot.setAttribute('role','slider');plot.setAttribute('tabindex','0');
      plot.setAttribute('viewBox','0 0 820 308');
      plot.setAttribute('aria-label','选择谐波阶次，左右键切换阶次，按住 Shift 再按左右键切换序分量');
      plot.setAttribute('aria-describedby','measure-legend');
      plot.setAttribute('aria-valuemin','1');plot.setAttribute('aria-valuemax',r.used);
      plot.replaceChildren();
      function label(x,y,text,color='#cfe1e5',anchor='start',size=17){
        const t=svg('text',{x,y,'text-anchor':anchor},text);
        t.style.fontSize=size+'px';t.style.fill=color;
        return t;
      }
      Object.keys(names).forEach((key,j)=>{
        const x=83+106*j;
        svg('rect',{x,y:13,width:17,height:12,rx:2,fill:colors[key]});
        label(x+24,26,names[key],colors[key]);
      });
      const selection=label(795,26,'','#f3fbf8','end',17);
      const left=99,right=800,top=53,bottom=257,pitch=(right-left)/(r.used-1);
      const center=h=>left+(h-1.5)*pitch;
      const bound=peak?peak.rms*1.12:1;
      const xBar=Math.min(18,pitch*.24);
      const activeWidth=Math.min(98,pitch*.98);
      const highlight=svg('rect',{x:left,y:40,width:activeWidth,height:bottom-33,rx:5,fill:'#8af1d5',opacity:.11});
      const related=svg('rect',{x:left,y:40,width:activeWidth,height:bottom-33,rx:5,
        fill:'none',stroke:'#a9c2d1','stroke-width':1.5,'stroke-dasharray':'4 5',visibility:'hidden'});
      for(let i=0;i<5;i++){
        const y=bottom-i*(bottom-top)/4;
        svg('path',{d:'M'+left+' '+y+'H'+right,class:'measure-grid'});
        if(peak||!i){
          const k=bound*i/4;
          label(left-11,y+5,k?String(Number(k.toPrecision(3))):'0','#c2d6dc','end',16);
        }
      }
      const bars=new Map();
      for(const v of r.rows.slice(1)){
        const x=center(v.h);
        if(r.used<=22||v.h%Math.ceil((r.used-1)/20)===0||v.h===r.used)
          label(x,287,String(v.h),'#d4e7e6','middle',16);
        v.parts.forEach((p,i)=>{
          if(p.rms<=r.floor)return;
          const height=p.rms*(bottom-top)/bound;
          const bar=svg('rect',{x:x+(i-1)*xBar-xBar*.43,y:bottom-height,width:xBar*.86,height,
            rx:Math.min(xBar*.12,height/2),fill:colors[p.key],'data-seq-part':p.key,'data-seq-h':p.h});
          bars.set(p,bar);
        });
      }
      if(!peak)label((left+right)/2,157,'在拟合的高次分量中未见可辨谱峰','#d5eced','middle',20);
      label(15,287,'阶次');
      makeTable('序分量有效值'+(unit?' / '+unit:' · 原通道单位'),['阶次','正序','负序','零序'],
        r.rows.map(v=>[v.h,...v.parts.map(p=>eff(p.rms))]));
      const host=$('table'),body=host.querySelector('tbody'),trs=Array.from(body.rows);
      const legend=$('legend');
      const tag=node('strong'),text=node('span');
      legend.replaceChildren(tag,text);
      const hint=el('phase-hint');
      hint.hidden=false;hint.classList.toggle('caution',r.used<r.order);
      hint.textContent=(r.used<r.order?'采样间隔只允许算到第 '+r.used+' 次。更高阶次未计算。':'')+
        (!peak&&$('phase-case').value==='--balance'&&!$('phase-case').disabled?
          '当前样例的三相幅值不同，只有基波。切换到 100 Hz 混合谐波，可对照五次与七次的旋向。':
          '点谱柱或表中数值选择分量，虚框标出同步轴上同频反转的另一阶。左右键切换阶次，按住 Shift 可在同阶切换分量。');
      const cells=new Map();
      const rowsH=trs.map((tr,i)=>{
        tr.dataset.seqOrder=i+1;
        const lead=r.rows[i].lead;
        if(lead)tr.cells[r.rows[i].parts.indexOf(lead)+1].className='seq-lead';
        r.rows[i].parts.forEach((part,j)=>{
          if(part.rms<=r.floor)return;
          const cell=tr.cells[j+1],pick=node('button',eff(part.rms));
          pick.type='button';pick.tabIndex=-1;pick.dataset.seqChoice=part.key;
          pick.setAttribute('aria-label',describe(part)+' '+amp(part.rms));
          cell.replaceChildren(pick);cells.set(part,pick);
        });
        const btn=node('button',i+1);
        btn.type='button';btn.setAttribute('aria-label','选中第 '+(i+1)+' 次');
        tr.cells[0].replaceChildren(btn);
        return btn;
      });
      let selected=0,current=null,otherCell=null;
      function reveal(idx){
        const tr=trs[idx].getBoundingClientRect(),box=host.getBoundingClientRect();
        const margin=host.querySelector('thead').getBoundingClientRect().height;
        if(idx===0)host.scrollTop=0;
        else if(tr.top<box.top+margin)host.scrollTop-=box.top+margin-tr.top+1;
        else if(tr.bottom>box.bottom)host.scrollTop+=tr.bottom-box.bottom+1;
      }
      function show(h,choice){
        const item=r.rows[h-1];
        if(!item)return;
        const p=item.parts.find(q=>q.key===choice&&q.rms>r.floor)||item.lead;
        if(selected===h&&current===p)return;
        if(current){
          cells.get(current)?.removeAttribute('aria-current');
          bars.get(current)?.removeAttribute('stroke');
        }
        otherCell?.classList.remove('seq-linked');
        selected=h;current=p;
        cells.get(p)?.setAttribute('aria-current','true');
        bars.get(p)?.setAttribute('stroke','#f1fffc');
        const other=core.counterpart(r,p);
        const pair=other?.part?.rms>r.floor?other.part:null;
        const title='第 '+h+' 次 · '+fmt(item.hz)+' Hz';
        otherCell=cells.get(pair);
        otherCell?.classList.add('seq-linked');
        selection.textContent=title+(p?' · A 相初相 '+Number(p.phase.toFixed(1))+'°':'');
        highlight.setAttribute('visibility',h===1?'hidden':'visible');
        highlight.setAttribute('x',center(h)-activeWidth/2);
        related.setAttribute('visibility',pair&&pair.h>1?'visible':'hidden');
        if(pair)related.setAttribute('x',center(pair.h)-activeWidth/2);
        rowsH.forEach((button,i)=>{
          const isCurrent=i===h-1;
          button.tabIndex=isCurrent?0:-1;
          button.setAttribute('aria-pressed',String(isCurrent));
          trs[i].classList.toggle('seq-active',isCurrent);
          trs[i].classList.toggle('seq-pair',Boolean(pair&&i===pair.h-1));
        });
        reveal(h-1);
        let main,detail;
        if(!p){
          main=title+' · 三种分量均接近零';
          detail='当前选区的拟合结果不足以判断这一阶的旋向。';
        }else if(!p.sign){
          main=describe(p)+' '+amp(p.rms);
          detail='这一项在三相中同相，不形成旋转的 αβ 分量。可核对三相电流之和、采样偏差与回流路径。';
        }else{
          main=describe(p)+' '+amp(p.rms)+'　定子 '+freq(p.statorHz)+' → 同步轴 '+freq(p.dqHz);
          if(h===1&&p.sign!==r.direction&&p===one.lead)
            detail='基波与所选同步轴反向。先核对 A、B、C 列序和实际转向，再判断高次谐波的旋向。';
          else if(!p.dqOrder)detail='这项随同步轴一起旋转，在该坐标系中为直流。';
          else if(pair)detail=describe(pair)+' '+amp(pair.rms)+'，在同步轴上为 '+freq(pair.dqHz)+
            '。只看 d 轴或 q 轴的单边幅值谱，无法区分这两项。';
          else if(other&&!other.part)detail='同频反转项需要第 '+other.h+' 次的结果。它超出了本次拟合范围，不能据此判为零。';
          else if(other)detail='同频反转的第 '+other.h+' 次'+names[other.part.key]+'接近零。';
          else detail='相同绝对频率也可能包含三相直流偏置的影响。';
        }
        tag.textContent=main;
        text.textContent=detail;
        plot.setAttribute('aria-valuenow',h);
        plot.setAttribute('aria-valuetext',main+'。'+detail);
      }
      function move(event){
        const step=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0;
        if(event.shiftKey&&step){
          event.preventDefault();
          const row=r.rows[selected-1].parts.filter(p=>p.rms>r.floor);
          if(row.length>1)show(selected,row[(row.indexOf(current)+step+row.length)%row.length].key);
          if(event.currentTarget===body)rowsH[selected-1].focus({preventScroll:true});
          return;
        }
        const h=({ArrowLeft:selected-1,ArrowDown:selected-1,ArrowRight:selected+1,ArrowUp:selected+1,
          PageUp:selected+5,PageDown:selected-5,Home:1,End:r.used})[event.key];
        if(!Number.isInteger(h))return;
        event.preventDefault();
        show(Math.max(1,Math.min(r.used,h)));
        if(event.currentTarget===body)rowsH[selected-1].focus({preventScroll:true});
      }
      on(body,'click',e=>{
        const tr=e.target.closest('tr');if(!tr)return;
        const target=e.target.closest('td')?.querySelector('[data-seq-choice]');
        show(tr.rowIndex,target?.dataset.seqChoice);
      });
      on(body,'keydown',move);
      on(plot,'keydown',move);
      on(plot,'click',e=>{
        const m=plot.getScreenCTM();if(!m)return;
        const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
        if(pt.x<left||pt.x>right||pt.y<40||pt.y>300)return;
        const bar=e.target.closest('[data-seq-h]');
        if(bar)show(Number(bar.dataset.seqH),bar.dataset.seqPart);
        else show(Math.min(r.used,2+Math.floor((pt.x-left)/pitch)));
        plot.focus({preventScroll:true});
      });
      $('results').hidden=false;
      $('export').disabled=false;
      // Select from the fitted amplitudes, never the preset or file name.
      // A reversed main sequence changes the interpretation of every dq
      // frequency. Also show the counter-rotating fundamental if it exceeds
      // all fitted higher orders. This only places the cursor, not a trip limit.
      const opposing=one.parts.find(p=>p.sign===-r.direction);
      if(one.lead&&one.lead.sign!==r.direction)show(1,one.lead.key);
      else if(opposing&&opposing.rms>Math.max(r.floor,peak?.rms||0))show(1,opposing.key);
      else show(peak?.h||1);
      return r;
    }
    return {setMode,render,reset,get active(){return active;}};
  }
  root.PhaseSequenceView={create};
})(globalThis);
