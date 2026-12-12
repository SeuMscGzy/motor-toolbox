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
  const trace=(s,row,col,label)=>{
    const y=98+45*row;
    return '<text x="161" y="'+(y-7)+'">'+label+' · '+s.mag.toFixed(2)+' V · '+(s.angle??r.angle).toFixed(2)+'°</text>'+
    s.duties.map((d,j)=>{const x=163+77*j,y0=y+11;const atRail=Math.min(Math.abs(d-guard),Math.abs(d-(1-guard)))<1e-9;return (atRail?'<rect x="'+(x-3)+'" y="'+(y0-6)+'" width="71" height="12" rx="3" fill="#ffe7ac" stroke="#b67c22"/>':'')+'<path d="M'+x+' '+y0+'h65" stroke="#d1dedc" stroke-width="7"/><path d="M'+x+' '+y0+'h'+(65*d)+'" stroke="'+col+'" stroke-width="7"/><text x="'+x+'" y="'+(y0+17)+'">'+['A','B','C'][j]+' '+pct(d)+'</text>';}).join('');
  };
  const vpoint=(mag,angle=r.angle)=>{
    const rad=angle*Math.PI/180;
    return [70+mag*1.7*Math.cos(rad),143-mag*1.7*Math.sin(rad)];
  };
  const [rx,ry]=vpoint(r.request), [cx,cy]=vpoint(r.circle.mag), [dx,dy]=vpoint(r.directional.mag), [hx,hy]=vpoint(r.clip.mag,r.clip.angle);
  svg.innerHTML='<title>电压请求、三种限幅结果和三相占空比</title>'+
  '<path d="M18 143H137M70 169V91" stroke="#84939a"/><text x="127" y="157">α</text><text x="76" y="100">β</text>'+
  '<path d="M70 143L'+rx+' '+ry+'" stroke="#495667" stroke-width="2" stroke-dasharray="4 2"/>'+
  '<circle cx="'+rx+'" cy="'+ry+'" r="3" fill="#495667"/><circle cx="'+dx+'" cy="'+dy+'" r="5.5" stroke="#92531a" fill="none" stroke-width="2"/><circle cx="'+cx+'" cy="'+cy+'" r="3.5" fill="#17675e"/>'+
  '<path d="M'+hx+' '+(hy-4)+'l4 4 -4 4 -4 -4Z" fill="#93295b" stroke="white" stroke-width=".8"/>' +
  '<text x="20" y="182">灰点：请求</text><text x="20" y="200" fill="#17675e">青点：圆限幅</text><text x="20" y="218" fill="#92531a">橙圈：按相差缩放</text><text x="20" y="236" fill="#93295b">紫菱：逐相钳位</text>'+
  '<text x="20" y="32">角度 '+r.angle+'° ｜ 请求相间跨度 '+r.span.toFixed(2)+' V ｜ 上限 '+r.spanMax.toFixed(2)+' V</text>'+
  trace(r.circle,0,'#17675e','圆限幅')+trace(r.directional,1,'#92531a','按相差缩放')+trace(r.clip,2,'#93295b','逐相钳位');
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
  output.textContent='请求 '+r.angle+'°；圆限幅后相间极值差 '+r.circle.span.toFixed(2)+' V，AB 线电压均值 '+r.circle.ab.toFixed(2)+' V；按相差缩放后相间极值差 '+r.directional.span.toFixed(2)+' V，AB 线电压均值 '+r.directional.ab.toFixed(2)+' V。逐相钳位重构：'+r.clip.mag.toFixed(2)+' V，'+r.clip.angle.toFixed(2)+'°。';
}
slider.addEventListener('input',render);
host.querySelectorAll('button[data-margin-angle]').forEach(b=>b.addEventListener('click',()=>{slider.value=b.dataset.marginAngle;render();}));
render();
})(globalThis);
