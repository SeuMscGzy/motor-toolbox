/* Standard example headers for recording in the lab. Matching hints are
   conservative, local and advisory. They never rename a user's channels. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  function fromPage(){
    const panel=document.getElementById('capture-plans');
    const rows=[...panel.querySelectorAll('section[data-key]')].map(section=>{
      const {group,key,desk,terms,fields,tail}=section.dataset;
      const read=selector=>section.querySelector(selector).textContent;
      return [group,key,desk,read('h3'),terms,fields,read('[data-record]'),read('[data-check]'),tail];
    });
    return {columns:JSON.parse(panel.dataset.columns),rows};
  }
  const api=factory(local?require('./drive-core.js'):root.DriveCore,
    local?require('../../content/weave/record-plans.json'):fromPage());
  if(local)module.exports=api;else root.MotorCapturePlans=api;
})(globalThis,(core,source)=>{
  'use strict';
  const {columns,rows}=source;
  const items=rows.map(([group,key,desk,title,terms,fields,record,check,tail])=>{
    const channels=('time_s '+fields).split(' ').map(token=>{
      const name=token.replace(/^\?/,'');
      const [unit,label,role]=columns[name];
      return {name,unit,label,role,option:token.startsWith('?')};
    });
    return {group,key,desk,title,terms,record,check,tail,channels,header:channels.map(c=>c.name).join(',')};
  });
  function match(plan,names){
    const angle=core.angleSignals(names),energy=core.powerSignals(names);
    const zero=core.rawPhases(names),wind=core.windingSignals(names);
    const dead=core.deadtimeSignals(names),load=core.loadSignals(names);
    const aliases={...core.detect(names),speedRef:load.reference,loadCommand:load.load,word:core.wordColumn(names),
      rpm:angle.speed>=0?angle.speed:energy.n,refAngle:angle.reference,sensorAngle:angle.sensor,steady:angle.steady,
      a0:zero[0],b0:zero[1],c0:zero[2],branchV:wind.voltage,branchI:wind.current,
      powerV:energy.v,powerI:energy.i,torque:energy.t,pole:dead.pole?dead.voltage:-1,
      freq:dead.frequency,pos:dead.positive,neg:dead.negative};
    const parsed=names.map(core.describe);
    const used=new Set();
    return plan.channels.map(({name,role},j)=>{
      if(!j)return {state:'clock',label:'已建立时轴'};
      const exact=names.findIndex(n=>n===name);
      const k=exact>=0?exact:aliases[role];
      if(!(k>=0)||used.has(k))return {state:'unknown',label:'未匹配'};
      const hit=parsed[k],expected=core.describe(name);
      const unit=name==='rpm'?'rpm':expected.unit;
      const result={label:names[k],column:k};
      used.add(k);
      if(exact>=0)return {...result,state:'same'};
      if(unit&&(!hit.unit||unit!==hit.unit||hit.factor!==expected.factor))
        return {...result,state:'check'};
      return {...result,state:'alias'};
    });
  }
  const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_./()]/g,'');
  function search(query){
    const words=query.trim().split(/\s+/).map(norm);
    return items.filter(item=>{
      const target=norm([item.title,item.terms,item.group,item.key,item.header,
        ...item.channels.slice(1).map(c=>c.label+' '+c.unit)].join(' '));
      return words.every(word=>target.includes(word));
    });
  }
  function suggest(names,recommended){
    const score=item=>{
      const hits=match(item,names);
      let required=0,shared=0,optional=0;
      for(const [i,c] of item.channels.entries()){
        if(!i)continue;
        if(!c.option)required++;
        if(!['same','alias','check'].includes(hits[i].state))continue;
        if(c.option)optional++;else shared++;
      }
      return (recommended===item.desk?5:0)+(shared/required)*4+Math.min(3,shared)*.25+Math.min(3,optional)*.1;
    };
    return items.map(item=>({item,score:score(item)})).sort((a,b)=>b.score-a.score)[0].item;
  }
  return {items,match,search,suggest};
});
