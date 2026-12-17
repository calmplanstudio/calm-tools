/* Calm Tools form maker: shared engine for the free trade form pages.
   Each page sets window.FORM before loading this file. Nothing typed leaves the device.
   Business details and edited wording are saved in this browser; client answers are not. */
(function(){
const F=window.FORM;
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BK='cpsFormsBiz',PK='cpsForm_'+F.id;
let B={};try{B=JSON.parse(localStorage.getItem(BK)||'null')||{}}catch(e){B={}}
if(!B.name){try{const I=JSON.parse(localStorage.getItem('cpsInvoice')||'{}');B={name:I.yTrading||I.yName||'',phone:I.yPhone||'',email:I.yEmail||'',web:'',logo:I.logo||''}}catch(e){}}
let P={};try{P=JSON.parse(localStorage.getItem(PK)||'null')||{}}catch(e){P={}}
const V={};(F.vars||[]).forEach(v=>V[v.k]=P.vars&&P.vars[v.k]!=null?P.vars[v.k]:v.v);
let CL=null;
if(F.clauses){CL=F.clauses.map((c,i)=>{const s=P.cl&&P.cl[i];return {h:c[0],t:s&&s.t!=null?s.t:c[1],on:s&&s.on!=null?s.on:(c[2]!==false),d0:c[1]}})}
const save=()=>{try{localStorage.setItem(BK,JSON.stringify(B));localStorage.setItem(PK,JSON.stringify({vars:V,cl:CL?CL.map(c=>({t:c.t===c.d0?null:c.t,on:c.on})):null,pick:P.pick||null}))}catch(e){}};
const sub=s=>esc(s).replace(/\{(\w+)\}/g,(m,k)=>k==='biz'?'<b>'+esc(B.name||'[your business name]')+'</b>':(V[k]!=null&&V[k]!==''?'<b>'+esc(V[k])+'</b>':'<b>[ ]</b>'));

/* ---------- settings panel ---------- */
const set=$('settings');
const st=F.stepStart||1;
let h='<h2>'+st+'. Your details</h2><div class="fm-2">'+
 '<div><label for="b_name">Business name</label><input id="b_name" autocomplete="organization" placeholder="e.g. '+esc(F.egName||'Bright Paws Dog Walking')+'"></div>'+
 '<div><label for="b_phone">Phone</label><input id="b_phone" type="tel" autocomplete="tel"></div>'+
 '<div><label for="b_email">Email</label><input id="b_email" type="email" autocomplete="email"></div>'+
 '<div><label for="b_web">Website, Instagram or area you cover <span class="hint">(optional)</span></label><input id="b_web"></div>'+
 '</div><div class="fm-logo"><label for="b_logo">Logo <span class="hint">(optional, stays on your device)</span></label><input id="b_logo" type="file" accept="image/*"><button type="button" class="ghost" id="b_nologo">Remove logo</button></div>';
if(F.vars&&F.vars.length){h+='<h2 style="margin-top:18px">'+(st+1)+'. Your terms</h2><div class="fm-2">'+F.vars.map(v=>'<div><label for="v_'+v.k+'">'+esc(v.label)+'</label>'+(v.opts?'<select id="v_'+v.k+'">'+v.opts.map(o=>'<option>'+esc(o)+'</option>').join('')+'</select>':'<input id="v_'+v.k+'"'+(v.ph?' placeholder="'+esc(v.ph)+'"':'')+'>')+'</div>').join('')+'</div>'}
if(CL){h+='<details class="fm-cl"><summary>'+(F.vars&&F.vars.length?st+2:st+1)+'. Choose and edit the wording ('+CL.length+' sections)</summary><p class="hint">Untick anything that doesn\'t apply to you, or change the words. Words in {curly brackets} fill in from your details above. Your changes are saved in this browser.</p><div id="cl_list"></div><button type="button" class="ghost" id="cl_reset">Reset all wording</button></details>'}
set.innerHTML=h;
[['name','b_name'],['phone','b_phone'],['email','b_email'],['web','b_web']].forEach(([k,id])=>{const e=$(id);e.value=B[k]||'';e.addEventListener('input',()=>{B[k]=e.value;save();draw()})});
$('b_logo').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas'),s=Math.min(1,400/Math.max(im.width,im.height));c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);B.logo=c.toDataURL('image/png');save();draw();nl()};im.src=r.result};r.readAsDataURL(f)});
const nl=()=>{$('b_nologo').style.display=B.logo?'':'none'};nl();
$('b_nologo').onclick=()=>{B.logo='';$('b_logo').value='';save();draw();nl()};
(F.vars||[]).forEach(v=>{const e=$('v_'+v.k);e.value=V[v.k];e.addEventListener('input',()=>{V[v.k]=e.value;save();draw()});e.addEventListener('change',()=>{V[v.k]=e.value;save();draw()})});
function drawCl(){const l=$('cl_list');if(!l)return;l.innerHTML=CL.map((c,i)=>'<div class="fm-c"><label class="fm-on"><input type="checkbox" data-on="'+i+'"'+(c.on?' checked':'')+'> '+esc(c.h)+'</label><textarea data-t="'+i+'" rows="3" aria-label="'+esc(c.h)+' wording">'+esc(c.t)+'</textarea></div>').join('')}
if(CL){drawCl();
 $('cl_list').addEventListener('input',e=>{const t=e.target;if(t.dataset.t!=null){CL[t.dataset.t].t=t.value;save();draw()}});
 $('cl_list').addEventListener('change',e=>{const t=e.target;if(t.dataset.on!=null){CL[t.dataset.on].on=t.checked;save();draw()}});
 $('cl_reset').onclick=()=>{CL.forEach(c=>{c.t=c.d0;c.on=true});F.clauses.forEach((c,i)=>CL[i].on=c[2]!==false);drawCl();save();draw()};
}

/* ---------- sheet rendering ---------- */
const fill=(cls)=>'<span class="fill'+(cls?' '+cls:'')+'" contenteditable="true" spellcheck="false"></span>';
const fld=it=>{const [lab,w]=String(it).split('|');return '<div class="fm-f'+(w==='full'?' full':'')+(w==='tall'?' full tall':'')+'"><span class="fm-l">'+esc(lab)+'</span>'+fill()+'</div>'};
const tick='<span class="tick" role="checkbox" aria-checked="false" tabindex="0"></span>';
const R={
 h:b=>'<h3>'+esc(b.text)+'</h3>',
 p:b=>'<p class="fm-p">'+sub(b.text)+'</p>',
 fields:b=>'<div class="fm-fs c'+(b.cols||2)+'">'+b.items.map(fld).join('')+'</div>',
 yn:b=>'<table class="fm-yn"><tr><th>'+esc(b.head||'Question')+'</th><th class="c">Yes</th><th class="c">No</th>'+(b.details===false?'':'<th>'+esc(b.dhead||'Details')+'</th>')+'</tr>'+b.items.map(q=>'<tr><td>'+esc(q)+'</td><td class="c">'+tick+'</td><td class="c">'+tick+'</td>'+(b.details===false?'':'<td>'+fill()+'</td>')+'</tr>').join('')+'</table>',
 checks:b=>'<div class="fm-ck c'+(b.cols||2)+'">'+b.items.map(q=>'<div>'+tick+'<span>'+esc(q)+'</span></div>').join('')+'</div>',
 table:b=>{const w=b.widths||[];let t='<table class="fm-t"><tr>'+b.cols.map((c,i)=>'<th'+(w[i]?' style="width:'+w[i]+'"':'')+'>'+esc(c)+'</th>').join('')+'</tr>';const pre=b.pre||[];for(let r=0;r<(b.rows||8);r++){t+='<tr'+(b.rh?' style="height:'+b.rh+'px"':'')+'>'+b.cols.map((c,i)=>{const v=pre[r]&&pre[r][i];if(v!=null&&v!=='')return '<td class="pre">'+esc(v)+'</td>';if(b.ticks&&b.ticks.includes(i))return '<td class="c">'+tick+'</td>';return '<td>'+fill()+'</td>'}).join('')+'</tr>'}return t+'</table>'},
 rooms:b=>'<div class="fm-rooms c'+(b.cols||2)+'">'+b.rooms.map(r=>'<div class="fm-room"><h4>'+esc(r[0])+'</h4>'+r[1].map(q=>'<div>'+tick+'<span>'+esc(q)+'</span></div>').join('')+'</div>').join('')+'</div>',
 clauses:()=>{return '<ol class="fm-cls">'+CL.filter(c=>c.on).map(c=>'<li><b>'+esc(c.h)+'.</b> '+sub(c.t)+'</li>').join('')+'</ol>'},
 sign:b=>'<div class="fm-sg c'+b.parties.length+'">'+b.parties.map(p=>'<div><span class="fm-l">'+esc(p)+' signature</span><div class="pad"><canvas></canvas><span class="padhint">Sign here with a finger or mouse</span><button type="button" class="padclr" aria-label="Clear signature">Clear</button></div><div class="fm-f"><span class="fm-l">Name</span>'+fill()+'</div><div class="fm-f"><span class="fm-l">Date</span>'+fill()+'</div></div>').join('')+'</div>',
 lines:b=>(b.label?'<span class="fm-l">'+esc(b.label)+'</span>':'')+'<div class="fm-lines" style="--n:'+(b.n||3)+'">'+fill('ml')+'</div>',
 html:b=>b.html,
 cols:b=>'<div class="fm-cols">'+b.parts.map(p=>'<div>'+p.map(x=>R[x.t](x)).join('')+'</div>').join('')+'</div>'
};
function head(s){return '<div class="fm-head"><div>'+(B.logo?'<img class="fm-logoimg" src="'+esc(B.logo)+'" alt="">':'')+'<div class="fm-biz">'+esc(B.name||'Your business name')+'</div><div class="fm-con">'+[B.phone,B.email,B.web].filter(Boolean).map(esc).join(' · ')+'</div></div><div class="fm-ttl"><h2>'+esc(s.title)+'</h2>'+(s.sub?'<div class="sub">'+esc(s.sub)+'</div>':'')+'</div></div>'}
let built=false;
function draw(){
 const out=$('sheets');
 if(!built){
  out.innerHTML=F.sheets.map((s,i)=>'<div class="sheet fm" id="sheet'+i+'" data-i="'+i+'"><div class="fm-hd"></div>'+s.blocks.map(b=>'<div class="fm-b" data-k="'+b.t+'">'+R[b.t](b)+'</div>').join('')+'<div class="foot"><span>'+esc(s.foot||F.foot||'Keep this form for your records.')+'</span><span>'+(F.sheets.length>1?'Page '+(i+1)+' of '+F.sheets.length:'')+'</span></div></div>').join('');
  built=true;initPads();
 }
 F.sheets.forEach((s,i)=>{const sh=$('sheet'+i);sh.querySelector('.fm-hd').innerHTML=head(s);sh.querySelectorAll('.fm-b').forEach((el,j)=>{const b=s.blocks[j];if(b.t==='clauses'||b.t==='p'||(b.t==='cols'&&b.live))el.innerHTML=R[b.t](b)})});
 if(F.after)F.after(B,V);
}
document.addEventListener('click',e=>{const t=e.target.closest('.tick');if(t){const on=t.classList.toggle('on');t.setAttribute('aria-checked',on)}});
document.addEventListener('keydown',e=>{const t=e.target;if(t.classList&&t.classList.contains('tick')&&(e.key===' '||e.key==='Enter')){e.preventDefault();t.click()}});
function initPads(){document.querySelectorAll('.pad').forEach(p=>{const c=p.querySelector('canvas'),x=c.getContext('2d');let d=false,used=false;
 const size=()=>{const r=p.getBoundingClientRect();if(!r.width)return;const img=used?c.toDataURL():null;c.width=r.width*2;c.height=r.height*2;x.scale(2,2);x.lineWidth=1.8;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#1a2a6c';if(img){const im=new Image();im.onload=()=>x.drawImage(im,0,0,r.width,r.height);im.src=img}};
 size();window.addEventListener('resize',size);
 const pt=e=>{const r=c.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
 c.addEventListener('pointerdown',e=>{d=true;used=true;p.classList.add('used');c.setPointerCapture(e.pointerId);const [a,b]=pt(e);x.beginPath();x.moveTo(a,b);x.lineTo(a+.1,b+.1);x.stroke();e.preventDefault()});
 c.addEventListener('pointermove',e=>{if(!d)return;const [a,b]=pt(e);x.lineTo(a,b);x.stroke();e.preventDefault()});
 ['pointerup','pointercancel','pointerleave'].forEach(n=>c.addEventListener(n,()=>{d=false}));
 p.querySelector('.padclr').onclick=()=>{x.clearRect(0,0,c.width,c.height);used=false;p.classList.remove('used')};
 window.addEventListener('beforeprint',size);
})}
function clearAnswers(){document.querySelectorAll('.sheet .fill').forEach(f=>f.textContent='');document.querySelectorAll('.sheet .tick.on').forEach(t=>{t.classList.remove('on');t.setAttribute('aria-checked','false')});document.querySelectorAll('.pad .padclr').forEach(b=>b.click());if(F.onClear)F.onClear()}
document.querySelectorAll('[data-act="print"]').forEach(b=>b.onclick=()=>window.print());
document.querySelectorAll('[data-act="blank"]').forEach(b=>b.onclick=()=>{document.body.classList.add('fm-blank');setTimeout(()=>{window.print();setTimeout(()=>document.body.classList.remove('fm-blank'),400)},50)});
window.addEventListener('afterprint',()=>document.body.classList.remove('fm-blank'));
document.querySelectorAll('[data-act="clear"]').forEach(b=>b.onclick=clearAnswers);
if(F.pick){const pk=$('pick');const on=P.pick||F.pick.map(x=>x.on!==false);
 pk.innerHTML='<span class="fm-l" style="display:block;margin-bottom:6px">Pages to print</span><div class="chips">'+F.pick.map((x,i)=>'<label><input type="checkbox" data-pk="'+i+'"'+(on[i]?' checked':'')+'>'+esc(x.label)+'</label>').join('')+'</div>';
 const ap=()=>{F.pick.forEach((x,i)=>x.sheets.forEach(n=>{$('sheet'+n).style.display=on[i]?'':'none'}))};
 pk.addEventListener('change',e=>{const i=e.target.dataset.pk;if(i==null)return;on[i]=e.target.checked;P.pick=on;try{const o=JSON.parse(localStorage.getItem(PK)||'{}');o.pick=on;localStorage.setItem(PK,JSON.stringify(o))}catch(err){}ap()});
 F._ap=ap;}
window.FM={draw,B:()=>B,V:()=>V,esc};
draw();if(F._ap)F._ap();
})();
