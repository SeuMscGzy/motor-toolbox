(function(root){
'use strict';
function calculate(m,angle,f,blank,aperture){
for(const [v,lo,hi] of [[m,0,1],[angle,0,60],[f,5,40],[blank,0,6],[aperture,0.1,4]])if(!Number.isFinite(v)||v<lo||v>hi)throw RangeError('parameter');
const T=1000/f,rad=Math.PI/180,t1=T*m*Math.sin((60-angle)*rad),t2=T*m*Math.sin(angle*rad),t0=Math.max(0,T-t1-t2);
let t=0;
const widths=[t0/4,t1/2,t2/2,t0/2,t2/2,t1/2,t0/4], merged=[];
['000','100','110','111','110','100','000'].forEach((state,i)=>{
const width=widths[i];if(width<=1e-10)return;
const last=merged[merged.length-1];if(last&&last.state===state)last.width+=width;else merged.push({state,width});
});
const seg=merged.map(({state,width})=>{
const start=t;t+=width;
const active=state==='100'||state==='110',margin=width-blank-aperture,valid=active&&margin>1e-10;
return {state,start,end:t,width,margin,valid,lo:valid?start+blank:null,hi:valid?t-aperture:null};
});
// Select the first occurrence of each independently observable active state.
const windows=['100','110'].map(state=>seg.find(q=>q.state===state)||{state,start:0,end:0,width:0,margin:-blank-aperture,valid:false,lo:null,hi:null});
return {T,t0,t1,t2,seg,windows,count:windows.filter(q=>q.valid).length};
}
if(typeof module!=='undefined'&&module.exports)module.exports=calculate;else root.sampleWindow=calculate;
})(this);
