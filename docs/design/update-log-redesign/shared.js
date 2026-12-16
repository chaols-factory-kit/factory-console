const $=s=>document.querySelector(s),K={feature:'功能',bug:'修錯',copy:'文案'},EV={png:'有截圖',webm:'有錄影',none:'沒有證據'};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const url=p=>p.split('/').map(encodeURIComponent).join('/'),vid=p=>p.endsWith('.webm');
const pad=n=>String(n).padStart(2,'0'),key=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const day=d=>`${d.getMonth()+1} 月 ${d.getDate()} 日（${'日一二三四五六'[d.getDay()]}）`;
const thumb=p=>vid(p)?`<video muted preload="none" data-v="${url(p)}"></video>`:`<img loading="lazy" alt="" src="${url(p)}">`;
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.preload='metadata';e.target.src=e.target.dataset.v+'#t=1';io.unobserve(e.target)}}),{rootMargin:'100px'});
const watch=r=>r.querySelectorAll('video[data-v]').forEach(v=>io.observe(v));
document.body.insertAdjacentHTML('beforeend',`<dialog id="dlg" aria-label="證據"><div class="lb"><div class="lh"><b id="lt"></b><span id="lc"></span><button id="close">關閉</button></div>
<div class="st"><button id="prev" aria-label="上一個">‹</button><div class="view" id="view"></div><button id="next" aria-label="下一個">›</button><div class="foot"><div class="tools"><div class="vc" id="vc" hidden><button id="pl">暫停</button><input type="range" id="sk" min="0" max="1" step="0.001" value="0" aria-label="播放位置"><span id="tm"></span></div><button id="zo" aria-label="縮小">–</button><button id="zv" aria-label="回到原本大小">100%</button><button id="zi" aria-label="放大">＋</button></div><div class="cap" id="cap"></div></div></div><div class="side" id="side"></div></div></dialog>`);
document.addEventListener('click',e=>{const d=e.target.closest('button')?.dataset;if(d?.o){const[n,x]=d.o.split(',').map(Number);open_(n,x)}else if(d?.g!==undefined)go(+d.g)});
let cur,at;function open_(n,x){cur=ITEMS.find(i=>i.n===n);$('#lt').textContent=cur.t;const sec=(v,l)=>{const a=cur.m.map((m,x)=>[m,x]).filter(([m])=>vid(m[0])===v);return a.length?`<h3>${l} ${a.length}</h3>`+a.map(([m,x])=>`<button class="sb" data-g="${x}" aria-label="${esc(m[1])}"><span class="m ${v?'play':''}">${thumb(m[0])}</span><span>${esc(m[1])}</span></button>`).join(''):''};
 $('#side').innerHTML=sec(false,'截圖')+sec(true,'錄影');$('#dlg').showModal();watch($('#side'));go(x)}
function go(x){if(x<0||x>=cur.m.length)return;at=x;const[p,c]=cur.m[x];show(p,c);$('#cap').textContent=c;$('#lc').textContent=`${x+1}／${cur.m.length}`;$('#prev').disabled=!x;$('#next').disabled=x===cur.m.length-1;
 document.querySelectorAll('.sb').forEach(b=>{const on=+b.dataset.g===x;b.setAttribute('aria-current',on);if(on)b.scrollIntoView({block:'nearest',inline:'nearest'})})}
$('#prev').onclick=()=>go(at-1);$('#next').onclick=()=>go(at+1);$('#close').onclick=()=>$('#dlg').close();$('#dlg').onclose=()=>{tok++;$('#view').innerHTML=''};
// 縮放：滾輪、兩指、雙擊、按鈕。拖曳移動。圖片與影片同一套，換一張就回到 100%。
const V=$('#view');let z=1,tx=0,ty=0,tok=0,blob;const el=()=>V.firstElementChild;
function put(){const e=el();if(!e)return;const mx=Math.max(0,(e.offsetWidth*z-V.clientWidth)/2),my=Math.max(0,(e.offsetHeight*z-V.clientHeight)/2);tx=Math.min(mx,Math.max(-mx,tx));ty=Math.min(my,Math.max(-my,ty));e.style.transform=`translate(${tx}px,${ty}px) scale(${z})`;V.classList.toggle('z',z>1);$('#zv').textContent=Math.round(z*100)+'%';$('#zo').disabled=z<=1;$('#zi').disabled=z>=8}
function zoom(n,cx,cy){n=Math.min(8,Math.max(1,n));const r=V.getBoundingClientRect(),x=cx===undefined?0:cx-r.left-r.width/2,y=cy===undefined?0:cy-r.top-r.height/2;tx=x-(x-tx)*n/z;ty=y-(y-ty)*n/z;z=n;put()}
const ts=s=>`${Math.floor(s/60)}:${pad(Math.floor(s%60))}`;
async function show(p,c){const my=++tok;z=1;tx=ty=0;V.innerHTML='';$('#vc').hidden=!vid(p);if(!vid(p)){V.innerHTML=`<img alt="${esc(c)}" draggable="false" src="${url(p)}">`;put();return}
 const b=await(await fetch(url(p))).blob();if(my!==tok)return;if(blob)URL.revokeObjectURL(blob);blob=URL.createObjectURL(b);const v=document.createElement('video');v.muted=true;v.playsInline=true;v.autoplay=true;v.src=blob;
 const tick=()=>{const d=isFinite(v.duration)?v.duration:0;$('#sk').max=d||1;$('#sk').value=v.currentTime;$('#tm').textContent=`${ts(v.currentTime)} / ${ts(d)}`;$('#pl').textContent=v.paused?'播放':'暫停'};for(const e of['timeupdate','play','pause','ended','loadedmetadata','seeked'])v.addEventListener(e,tick);V.append(v);put()}
$('#pl').onclick=()=>{const v=el();v.paused?v.play():v.pause()};$('#sk').oninput=e=>{el().currentTime=+e.target.value};
$('#zi').onclick=()=>zoom(z*1.5);$('#zo').onclick=()=>zoom(z/1.5);$('#zv').onclick=()=>zoom(1);
V.addEventListener('wheel',e=>{e.preventDefault();zoom(z*Math.exp(-e.deltaY*.002),e.clientX,e.clientY)},{passive:false});
V.addEventListener('dblclick',e=>zoom(z>1?1:2.5,e.clientX,e.clientY));
const pt=new Map;V.addEventListener('pointerdown',e=>{V.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY])});
V.addEventListener('pointermove',e=>{const o=pt.get(e.pointerId);if(!o)return;const n=[e.clientX,e.clientY];if(pt.size===1){tx+=n[0]-o[0];ty+=n[1]-o[1];put()}else{const q=[...pt].find(([i])=>i!==e.pointerId)[1],d=a=>Math.hypot(a[0]-q[0],a[1]-q[1]);zoom(z*d(n)/Math.max(1,d(o)),(n[0]+q[0])/2,(n[1]+q[1])/2)}pt.set(e.pointerId,n)});
for(const x of['pointerup','pointercancel'])V.addEventListener(x,e=>pt.delete(e.pointerId));
document.addEventListener('keydown',e=>{if(!$('#dlg').open||e.target.id==='sk')return;if(e.key==='+'||e.key==='=')zoom(z*1.5);if(e.key==='-')zoom(z/1.5);if(e.key==='0')zoom(1);if(e.key==='ArrowLeft'){e.preventDefault();go(at-1)}if(e.key==='ArrowRight'){e.preventDefault();go(at+1)}});