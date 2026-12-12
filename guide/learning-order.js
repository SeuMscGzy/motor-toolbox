(function(){
  'use strict';
  const section=document.querySelector('#position-order');
  if(!section)return;
  const speed=section.querySelector('#position-order-speed');
  const pairs=section.querySelector('#position-order-pairs');
  if(!speed || !pairs) return;
  function put(key,value){
    section.querySelector('#position-order-'+key).textContent=value;
  }
  function render(){
    const rpm=Number(speed.value), p=Number(pairs.value);
    const fm=rpm/60, fe=fm*p, eAngle=22.5*p;
    put('shaft',fm.toFixed(1)+' Hz');
    put('electric',fe.toFixed(1)+' Hz');
    put('angle',eAngle.toFixed(1)+'° 电角');
    put('m6',(6*fm).toFixed(1)+' Hz');
    put('e6',(6*fe).toFixed(1)+' Hz');
    put('m-equivalent',String(6*p)+'× 机械阶');
  }
  speed.addEventListener('change',render);
  pairs.addEventListener('change',render);
  render();
  section.querySelector('.learn-mini-inputs').hidden=false;
})();
