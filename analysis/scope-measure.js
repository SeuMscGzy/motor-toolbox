/* Sample-domain measurements. The display envelope never enters these calculations. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.MotorScope=api;
})(globalThis, function(){
  'use strict';
  const size=128;
  function check(rows,column) {
    if(!rows.length || !Number.isInteger(column) || column<1 || column>=rows[0].length)
      throw Error('请先选择有效通道。');
  }

  // 128-sample blocks bound work during a drag. Avoid subtracting two large
  // accumulated totals to recover a short interval at the end of a long file.
  function create(rows,column) {
    check(rows,column);
    const blocks=[];
    function scan(first,last){
      let min=Infinity,max=-Infinity,minAt=-1,maxAt=-1,sum=0,squared=0;
      for(let k=first;k<=last;++k){
        const v=rows[k][column];
        if(v<min){min=v;minAt=k;}
        if(v>max){max=v;maxAt=k;}
        sum+=v;
        squared+=v*v;
      }
      return {min,max,minAt,maxAt,sum,squared};
    }
    for(let i=0;i<rows.length;i+=size)blocks.push(scan(i,Math.min(i+size-1,rows.length-1)));
    function range(a,b) {
      const first=Math.min(a,b),last=Math.max(a,b);
      if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>=rows.length)
        throw Error('游标不在记录范围内。');
      let min=Infinity,max=-Infinity,minAt=-1,maxAt=-1,sum=0,squared=0;
      let k=first;
      while(k<=last){
        const aligned=k%size===0 && k+size-1<=last;
        const stop=Math.min(last,k+size-k%size-1);
        const block=aligned ? blocks[k/size] : scan(k,stop);
        if(block.min<min){min=block.min;minAt=block.minAt;}
        if(block.max>max){max=block.max;maxAt=block.maxAt;}
        sum+=block.sum;
        squared+=block.squared;
        k=stop+1;
      }
      const n=last-first+1;
      return {min,max,minAt,maxAt,n,mean:sum/n,rms:Math.sqrt(squared/n),peakToPeak:max-min,
              delta:rows[b][column]-rows[a][column],dt:rows[b][0]-rows[a][0]};
    }
    return {range};
  }

  function events(rows,column,rule,threshold=0,hold=1){
    check(rows,column);
    if(['max','min','jump'].includes(rule)){
      const scan=create(rows,column).range(0,rows.length-1);
      if(rule==='max')return [scan.maxAt];
      if(rule==='min')return [scan.minAt];
      let at=0,delta=0;
      for(let k=1;k<rows.length;++k){
        const value=Math.abs(rows[k][column]-rows[k-1][column]);
        if(value>delta){at=k;delta=value;}
      }
      return delta>0?[at]:[];
    }
    const bit=rule==='bit-set'||rule==='bit-clear';
    if(bit&&(!Number.isInteger(threshold)||threshold<0||threshold>31))throw Error('故障位从第 0 位开始，最大为第 31 位。');
    if((!bit&&!['rise','fall'].includes(rule)) || !Number.isFinite(threshold) ||
       !Number.isInteger(hold)||hold<1||hold>=rows.length)
      throw Error('请核对阈值和持续点数。');
    function test(v){
      if(!bit)return rule==='rise'?v>=threshold:v<=threshold;
      if(!Number.isInteger(v)||v<0||v>4294967295)throw Error('按位查找需要 0 至 4294967295 的整数故障字。');
      return ((v>>>threshold)&1)===(rule==='bit-set'?1:0);
    }
    let previous=test(rows[0][column]),entered=-1;
    const found=[];
    for(let k=1;k<rows.length;++k){
      const inside=test(rows[k][column]);
      if(!previous && inside)entered=k;
      if(!inside)entered=-1;
      if(entered>=0 && k-entered+1===hold)found.push(entered);
      previous=inside;
    }
    return found;
  }

  function interval(rows,at,before,after){
    if(!Number.isInteger(at)||at<0||at>=rows.length ||
       !Number.isFinite(before)||!Number.isFinite(after)||before<0||after<0||!(before+after>0))
      throw Error('请填写非负的前后时长，不能同时为零。');
    const l=rows[at][0]-before, r=rows[at][0]+after;
    const tolerance=8*Number.EPSILON*Math.max(1e-12,Math.abs(l),Math.abs(r),Math.abs(rows[at][0]));
    let low=0,high=at;
    while(low<high){
      const mid=(low+high)>>>1;
      if(rows[mid][0]<l-tolerance)low=mid+1;else high=mid;
    }
    const first=low;
    low=at;high=rows.length-1;
    while(low<high){
      const mid=(low+high+1)>>>1;
      if(rows[mid][0]>r+tolerance)high=mid-1;else low=mid;
    }
    if(low===first)throw Error('区间只有一个采样点，请增大前后时长。');
    return {first,last:low,clipped:l<rows[0][0]-tolerance||r>rows.at(-1)[0]+tolerance};
  }
  return {create,events,interval};
});
