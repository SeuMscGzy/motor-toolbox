(function(root){
'use strict';
const bus=48, request=28, guard=0.04, spanMax=(1-2*guard)*bus;
function evaluate(angle){
  if(!Number.isFinite(angle))throw new RangeError('angle in degrees required');
  const rad=angle*Math.PI/180;
  const phase=[0,-2*Math.PI/3,2*Math.PI/3].map(phi=>request*Math.cos(rad+phi));
  const span=Math.max(...phase)-Math.min(...phase);
  const make=k=>{
    const v=phase.map(x=>k*x), hi=Math.max(...v), lo=Math.min(...v);
    const duties=v.map(x=>0.5+(x-(hi+lo)*0.5)/bus);
    return {v,span:hi-lo,k,mag:k*request,duties,ab:bus*(duties[0]-duties[1])};
  };
  const raw=make(1), clamped=raw.duties.map(d=>Math.min(1-guard,Math.max(guard,d)));
  const [a,b,c]=clamped;
  const alpha=bus*(2*a-b-c)/3, beta=bus*(b-c)/Math.sqrt(3);
  const clip={duties:clamped,angle:Math.atan2(beta,alpha)*180/Math.PI,mag:Math.hypot(alpha,beta)};
  return {angle,phase,span,spanMax,request,bus,guard,raw,clip,circle:make(Math.min(1,spanMax/(Math.sqrt(3)*request))),directional:make(Math.min(1,spanMax/span))};
}
if(typeof module==='object'&&module.exports){module.exports={evaluate};return;}
const host=root.document.querySelector('[data-svpwm-margin]');
if(!host)return;
const [slider,svg,output]=['input','svg','output'].map(s=>host.querySelector(s));
const pct=x=>(100*x).toFixed(2)+'%';
function render(){
  const r=evaluate(+slider.value);
  host.querySelectorAll('[data-margin-angle]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.marginAngle)===r.angle)));
  const delta=r.clip.angle-r.angle;
  const diff=Math.abs(delta)<0.00001?0:delta;
  const showDelta=(diff>0?'+':'')+diff.toFixed(2)+'°';
  // The sides of the reduced hexagon are set by the permitted pole-voltage span.
  // Preserve equal scales on the stationary axes; the bottom ruler magnifies direction only.
  const origin=[37,255], scale=8.2;
  const point=(mag,angle=r.angle)=>{
    const rad=angle*Math.PI/180;
    return [origin[0]+scale*mag*Math.cos(rad),origin[1]-scale*mag*Math.sin(rad)];
  };
  const pxy=p=>p.map(x=>x.toFixed(3)).join(' ');
  const path=(mag,to)=>Array.from({length:to+1},(_,a)=>pxy(point(mag,a))).join(' L');
  const rr=spanMax*2/3,zero=pxy(origin),p0=pxy(point(rr,0)),p60=pxy(point(rr,60));
  const [rx,ry]=point(r.request),[cx,cy]=point(r.circle.mag),[dx,dy]=point(r.directional.mag),[hx,hy]=point(r.clip.mag,r.clip.angle);
  const trace=(s,row,col,label)=>{
    const y=56+72*row;
    return `<g data-rail-row="${row}" transform="translate(348,${y})">
      <rect x="0" y="-17" width="4" height="53" rx="2" fill="${col}"/>
      <text x="15" y="0" class="svm-row" style="fill:${col}">${label} · ${s.mag.toFixed(2)} V · ${(s.angle??r.angle).toFixed(2)}°</text>` +
      s.duties.map((d,j)=>{
        const x=16+184*j, w=162, edge=Math.min(Math.abs(d-guard),Math.abs(d-(1-guard)))<1e-9;
        const a=w*guard,b=w*(1-guard);
        return `<g transform="translate(${x},23)">
          ${edge?'<rect x="-4" y="-4" width="170" height="18" rx="4" fill="#ffe7ac" stroke="#b67c22" stroke-width="1.4"/>':''}
          <rect width="${w}" height="10" rx="2" fill="#d8e5e4"/>
          <rect width="${w*d}" height="10" rx="2" fill="${col}"/>
          <path d="M${a} -2v14 M${b} -2v14" stroke="#647e84" stroke-width="1.3"/>
          <text x="161" y="-4" text-anchor="end" class="svm-duties">${'ABC'[j]} ${pct(d)}</text>
        </g>`;
      }).join('')+'</g>';
  };
  const ex=746+diff*136;
  svg.innerHTML=`<title>第一扇区的可用电压范围、三种限幅结果和三相占空比</title>
    <g aria-hidden="true">
    <rect x="2" y="3" width="318" height="313" rx="10" fill="#f2f7f6"/>
    <text x="19" y="28" class="svm-row">第一扇区　θ = ${r.angle}°</text>
    <path d="M${zero}L${p60}L${p0}Z" stroke="#a9bcb8" stroke-width="1.2" fill="#e2eeeb"/>
    <path d="M${p60}L${p0}" stroke="#92531a" stroke-width="2.2"/>
    <path d="M${path(r.circle.mag,60)}" stroke="#17675e" stroke-width="2.4" fill="none"/>
    <path d="M${path(r.request,60)}" stroke="#718391" stroke-width="1.4" fill="none" stroke-dasharray="3 4"/>
    <path d="M20 255H306M37 269V45" stroke="#73868c" stroke-width="1.35"/>
    <text x="46" y="58">β / V</text><text x="268" y="277">α / V</text>
    <path d="M${zero}L${rx} ${ry}" stroke="#415563" stroke-width="2.2" stroke-dasharray="6 4"/>
    <path d="M${zero}L${hx} ${hy}" stroke="#93295b" stroke-width="1.7" fill="none"/>
    <circle cx="37" cy="255" r="3" fill="#314a56"/>
    <circle cx="${rx}" cy="${ry}" r="4.5" fill="#415563" stroke="white"/>
    <circle cx="${cx}" cy="${cy}" r="5" fill="#17675e" stroke="white"/>
    <circle cx="${dx}" cy="${dy}" r="8.2" stroke="#92531a" stroke-width="2" fill="none"/>
    <path d="M${hx} ${hy-5.1}l5.1 5.1 -5.1 5.1 -5.1 -5.1Z" fill="#93295b" stroke="white"/>
    <text x="16" y="303" class="svm-duties" style="fill:#17675e">圆弧　圆限幅</text>
    <text x="156" y="303" class="svm-duties" style="fill:#89521a">直线　相间电压上限</text>
    <text x="348" y="23" class="svm-duties">请求跨度 ${r.span.toFixed(2)} V　   允许 ${spanMax.toFixed(2)} V</text>
    <text x="905" y="23" text-anchor="end" class="svm-duties">占空比　4% – 96%</text>
    ${trace(r.circle,0,'#17675e','圆限幅')}
    ${trace(r.directional,1,'#92531a','按相差缩放')}
    ${trace(r.clip,2,'#93295b','逐相钳位')}
    <rect x="345" y="252" width="578" height="64" fill="#fbf3f6" rx="8"/>
    <text x="362" y="290" class="svm-row" style="fill:#912a57">钳位角度误差　${showDelta}</text>
    <path d="M610 276H882M610 272v8M746 270v12M882 272v8" stroke="#8d777f" stroke-width="1.4"/>
    <path d="M746 276H${ex}" stroke="#93295b" stroke-width="3.5"/>
    <path data-svm-error="${diff.toFixed(4)}" d="M${ex} 269l7 7 -7 7 -7 -7Z" fill="#93295b" stroke="#fff" stroke-width="1.3"/>
    <g text-anchor="middle"><text x="610" y="302">−1°</text><text x="746" y="302">0°</text><text x="882" y="302">+1°</text></g>
    </g>`;
  const plain=host.querySelector('.svm-readable');
  if(plain){
    const rows=[['圆限幅',r.circle],['按相差缩放',r.directional],['逐相钳位',r.clip]];
    plain.replaceChildren(...rows.map(([title,row])=>{
      const li=document.createElement('li');
      const name=document.createElement('b');name.textContent=title+' · '+row.mag.toFixed(2)+' V / '+(row.angle??r.angle).toFixed(2)+'°';
      const duties=document.createElement('span');duties.textContent=row.duties.map((d,i)=>'ABC'[i]+' '+pct(d)).join('　');
      li.append(name,duties);return li;
    }));
    plain.hidden=false;
  }
  output.textContent='请求 '+r.angle+'° 时，圆限幅后的相间跨度为 '+r.circle.span.toFixed(2)+' V，AB 平均线电压为 '+r.circle.ab.toFixed(2)+' V。按相差缩放时，两项分别为 '+r.directional.span.toFixed(2)+' V 和 '+r.directional.ab.toFixed(2)+' V。逐相钳位得到 '+r.clip.mag.toFixed(2)+' V，'+r.clip.angle.toFixed(2)+'°。';
}
slider.addEventListener('input',render);
host.querySelectorAll('button[data-margin-angle]').forEach(b=>b.addEventListener('click',()=>{slider.value=b.dataset.marginAngle;render();}));
render();
})(globalThis);
