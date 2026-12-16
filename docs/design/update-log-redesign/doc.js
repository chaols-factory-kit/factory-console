// 正式版用產品裡的 react-markdown 加 remark-gfm，不用這裡的 marked。mermaid 讀不到就顯示原始碼。
const wide=innerWidth>860;$('#tocd').open=wide;
const TAB=document.querySelector('[data-t=ui]');if(TAB&&!UI[it.n])TAB.remove();
// 範本的固定英文標題換成中文。只換顯示，不改檔案。
const ZH={'Overview':'概要','Goals / Non-Goals':'做與不做','Boundary Commitments':'分成哪幾塊','Architecture':'架構','File Structure Plan':'動到的檔案','Components & Interfaces':'元件與介面','Data Models':'資料','System Flows':'流程','Testing Strategy':'怎麼測','Integration & Migration Notes':'整合與搬移','Open Questions / Risks':'風險與未定','Requirements Traceability':'對到哪一條需求','Acceptance Criteria':'驗收條件'};
const NAMES={requirements:'需求',design:'設計',tasks:'拆單',ui:'畫面'};
const WAIT=window.WAIT||null; // 任務頁：還沒開工，拆單不打勾
window.mermaid?.initialize({startOnLoad:false,securityLevel:'strict',theme:matchMedia('(prefers-color-scheme:dark)').matches?'dark':'neutral',fontFamily:'inherit'});
const SAFE=new marked.Renderer();SAFE.html=x=>esc(x.text??x); // 不開原始 HTML
const md=s=>marked.parse(s,{renderer:SAFE});
// 拆單：每一筆小任務收成一列，點開看細節。
function tasks(s){const out=[];let buf=[],cur=null;const flush=()=>{if(buf.join('').trim())out.push({md:buf.join('\n')});buf=[]};
 for(const l of s.split('\n')){const m=/^- \[([ x])\]\*? (\d+(?:\.\d+)?)\.? (.+)$/.exec(l);if(m){flush();cur={ok:m[1]==='x'&&!WAIT,n:m[2],t:m[3],b:[]};out.push(cur)}else if(cur&&(/^\s+\S/.test(l)||!l.trim()))cur.b.push(l.replace(/^ {2}/,''));else{cur=null;buf.push(l)}}flush();
 const T=out.filter(x=>x.n&&x.n.includes('.')),G=out.filter(x=>x.n);const leaf=T.length?T:G;
 return `<p class="prog">${WAIT?`${leaf.length} 筆`:`${leaf.filter(x=>x.ok).length}／${leaf.length} 筆做完`}</p>`+out.map(x=>{if(x.md)return md(x.md);if(!x.n.includes('.')&&T.length)return `<h2><span class="num">${x.n}</span><span>${marked.parseInline(x.t)}</span></h2>`+(x.b.join('').trim()?md(x.b.join('\n')):'');
  const meta=[],dev=[],b=x.b.filter(l=>{let m;if(m=/^\s*-? ?_(Requirements|Boundary|Depends)[^:]*:\s*(.+?)_?\s*$/.exec(l)){meta.push([{Requirements:'對到需求',Boundary:'屬於',Depends:'要先做完'}[m[1]],m[2]]);return false}if(m=/^\s*-? ?_?偏離原計畫：(.+?)_?\s*$/.exec(l)){dev.push(m[1]);return false}return true});
  return `<div class="task"><button aria-expanded="false" data-k><span class="tick ${x.ok?'y':''}" title="${x.ok?'做完':'還沒做'}"></span><span class="i">${x.n}</span><span>${marked.parseInline(x.t)}</span></button><div class="in" hidden>${dev.map(d=>`<div class="dev"><b>跟原計畫不同</b>${marked.parseInline(d)}</div>`).join('')}${md(b.join('\n'))}<div class="tm">${meta.map(m=>`<span>${m[0]}：${marked.parseInline(m[1])}</span>`).join('')}</div></div></div>`}).join('')}
let seq=0;async function load(t,keep){const my=++seq;document.querySelectorAll('[data-t]').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===t));history.replaceState(null,'','#'+t);$('.bd').classList.toggle('noc',t==='ui');
 if(t==='ui'){const fs=UI[it.n]||[];$('#toc').innerHTML='';$('#doc').innerHTML=fs.map(f=>`<div class="plan"><div class="ph"><span>${esc(f)}</span><a target="_blank" href="../../../specs/${it.spec}/ui/${url(f)}">開新分頁</a></div><iframe sandbox="allow-scripts" loading="lazy" title="${esc(f)}" src="../../../specs/${it.spec}/ui/${url(f)}"></iframe></div>`).join('');return}
 const r=await fetch(`../../../specs/${it.spec}/${t}.md`);const s=r.ok?await r.text():'讀不到這份文件';if(my!==seq)return;const D=$('#doc');D.innerHTML=t==='tasks'?tasks(s.replace(/^# .*\n/,'')):md(s.replace(/^# .*\n/,''));
 let R=0;D.querySelectorAll('h2,h3,h4').forEach(h=>{const x=h.textContent.trim();let m;if(m=/^Requirement (\d+)[:：]\s*(.+)/.exec(x))h.innerHTML=`<span class="num">${m[1]}</span><span>${esc(m[2])}</span>`,h.dataset.r=m[1];else if(m=/^\d+\. (.+)/.exec(x)){const y=m[1];if(ZH[y])h.textContent=ZH[y];else if(h.tagName==='H2')h.textContent=y}else if(ZH[x])h.textContent=ZH[x]});
 D.querySelectorAll('h4').forEach(h=>{const o=h.nextElementSibling;if(h.textContent!=='驗收條件'||o?.tagName!=='OL')return;let p=h;while(p&&!p.dataset.r)p=p.previousElementSibling;o.className='ac';[...o.children].forEach((l,i)=>{l.dataset.n=(p?p.dataset.r+'.':'')+(i+1);const w=document.createElement('div');w.append(...l.childNodes);l.append(w)})});
 D.querySelectorAll('p').forEach(p=>{const b=p.firstElementChild;if(b?.tagName==='STRONG'&&/^User Story/.test(b.textContent)){b.remove();p.className='why';p.innerHTML=p.innerHTML.trim()}});
 D.querySelectorAll('table').forEach(x=>{const w=document.createElement('div');w.className='wide';x.replaceWith(w);w.append(x)});
 const hs=[...D.querySelectorAll('h2')];hs.forEach((h,i)=>h.id='s'+i);let lab=false;
 $('#toc').innerHTML=hs.map(h=>{const n=h.querySelector('.num'),c=n&&t==='requirements'&&!lab?(lab=true,'<div class="cap2">需求</div>'):'';return c+`<a href="#${h.id}" data-h="${h.id}">${n?`<b>${n.textContent}</b><span>${esc(n.nextElementSibling.textContent)}</span>`:esc(h.textContent)}</a>`}).join('');
 for(const c of D.querySelectorAll('code.language-mermaid')){const f=document.createElement('div');f.className='fig wide';const src=c.textContent;c.parentElement.replaceWith(f);try{f.innerHTML=(await mermaid.render('g'+Math.random().toString(36).slice(2),src)).svg}catch{f.innerHTML=`<pre><code>${esc(src)}</code></pre>`}if(my!==seq)return}
 if(keep){const y=$('.bd').getBoundingClientRect().top+scrollY-46;if(scrollY>y)scrollTo(0,y)}spy()}
function spy(){const hs=[...document.querySelectorAll('#doc h2')];let c=hs[0];for(const h of hs)if(h.getBoundingClientRect().top<120)c=h;document.querySelectorAll('[data-h]').forEach(a=>{const on=a.dataset.h===c?.id;if(on&&!a.classList.contains('on')&&innerWidth>860)a.scrollIntoView({block:'nearest'});a.classList.toggle('on',on)})}
addEventListener('scroll',spy,{passive:true});
document.addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(b)return load(b.dataset.t,true);const k=e.target.closest('[data-k]');if(k){const on=k.getAttribute('aria-expanded')!=='true';k.setAttribute('aria-expanded',on);k.nextElementSibling.hidden=!on}const a=e.target.closest('[data-h]');if(a){e.preventDefault();document.getElementById(a.dataset.h).scrollIntoView();if(innerWidth<=860)$('#tocd').open=false}});
