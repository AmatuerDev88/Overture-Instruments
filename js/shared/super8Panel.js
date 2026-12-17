/* UDO Super 8 faceplate controls.
   The real panel is built from four kinds of control (per the owner's manual): faders, rotary controls,
   rotary switches with printed positions, and toggle switches, plus LED buttons. These mirror them.
   Every control keeps the `_oiMidi` contract used by js/shared/hardwarePanel.js, so MIDI learn and saved
   mappings keep working. setValue(v) is always silent; onChange only fires from user interaction. */
const SVG_NS='http://www.w3.org/2000/svg';
let uid=0;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,Number(v)||0));
function node(tag,cls,parent,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;if(parent)parent.appendChild(n);return n;}
function svgEl(tag,attrs,parent){const n=document.createElementNS(SVG_NS,tag);Object.entries(attrs||{}).forEach(([k,v])=>n.setAttribute(k,String(v)));if(parent)parent.appendChild(n);return n;}

/* printed waveform glyphs (24 x 12 box) */
const WAVES={
 saw:'M1 10 L10 2 V10 L19 2 V10',
 reverseSaw:'M1 2 L10 10 V2 L19 10 V2',
 triangle:'M1 10 L6 2 L12 10 L18 2 L23 10',
 square:'M1 10 V2 H8 V10 H15 V2 H22 V10',
 pulse:'M1 10 H4 V2 H9 V10 H16 V2 H21 V10 H23',
 sine:'M1 6 C4 -1 8 -1 12 6 S20 13 23 6',
 sampleHold:'M1 8 H5 V3 H9 V9 H13 V5 H17 V10 H23',
 noise:'M1 6 L3 2 L5 10 L7 4 L9 9 L11 3 L13 10 L15 5 L17 9 L19 2 L21 8 L23 5'
};
const GLYPH_ALIAS={whiteNoise:'noise',noise:'noise'};
export function glyphPath(name){return WAVES[GLYPH_ALIAS[name]||name]||null;}

/* ---------- fader ---------- */
export function addS8Fader(parent,{label,print,min=0,max=1,value=0,height=84,cap='white',onChange=()=>{},onTouch=()=>{},formatValue=v=>Number(v).toFixed(2),midiId,group=''}){
 const wrap=node('div','s8-fader s8-cap-'+cap,parent);wrap.style.setProperty('--h',height+'px');
 wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin',min);wrap.setAttribute('aria-valuemax',max);
 const track=node('div','s8-fader-track',wrap),scale=node('div','s8-fader-scale',track);
 for(let i=0;i<=10;i++)node('i','s8-fader-tick'+(i%5===0?' is-major':''),scale);
 node('div','s8-fader-slot',track);
 const knob=node('div','s8-fader-cap',track);node('i','s8-fader-cap-line',knob);
 const legend=node('span','s8-print',wrap,print||label);legend.title=label;
 let current=clamp(value,min,max),pid=null;
 const text=()=>formatValue(current);
 const render=()=>{const t=(current-min)/(max-min||1);knob.style.top=(100-t*100)+'%';wrap.setAttribute('aria-valuenow',String(current));wrap.setAttribute('aria-valuetext',text());};
 const setValue=(next,silent=true)=>{const v=clamp(next,min,max);if(Math.abs(v-current)<1e-8)return;current=v;render();if(!silent){onChange(v);onTouch(text());}};
 const move=e=>{if(e.pointerId!==pid)return;const r=track.getBoundingClientRect();setValue(min+(1-clamp((e.clientY-r.top)/(r.height||1)))*(max-min),false);};
 wrap.addEventListener('pointerdown',e=>{if(e.button!==0)return;pid=e.pointerId;wrap.setPointerCapture?.(pid);wrap.classList.add('is-moving');move(e);onTouch(text());e.preventDefault();});
 wrap.addEventListener('pointermove',move);
 const up=e=>{if(e.pointerId!==pid)return;pid=null;wrap.classList.remove('is-moving');};
 wrap.addEventListener('pointerup',up);wrap.addEventListener('pointercancel',up);
 wrap.addEventListener('wheel',e=>{e.preventDefault();setValue(current+(e.deltaY<0?1:-1)*(max-min)/50*(e.shiftKey?.2:1),false);},{passive:false});
 wrap.addEventListener('dblclick',()=>setValue(value,false));
 wrap.addEventListener('keydown',e=>{const d=(max-min)/(e.shiftKey?20:100);if(e.key==='ArrowUp'||e.key==='ArrowRight'){setValue(current+d,false);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){setValue(current-d,false);e.preventDefault();}if(e.key==='Home'){setValue(min,false);e.preventDefault();}if(e.key==='End'){setValue(max,false);e.preventDefault();}});
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>(current-min)/(max-min||1),set:t=>setValue(min+clamp(t)*(max-min),false)};
 return {el:wrap,getValue:()=>current,setValue:(v,silent=true)=>setValue(v,silent)};
}

/* ---------- rotary control (pot) ---------- */
export function addS8Knob(parent,{label,print,min=0,max=1,value=0,step,size=44,bipolar=false,onChange=()=>{},onTouch=()=>{},formatValue=v=>Number(v).toFixed(2),midiId,group=''}){
 const wrap=node('div','s8-knob'+(bipolar?' is-bipolar':''),parent);wrap.style.setProperty('--size',size+'px');
 wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin',min);wrap.setAttribute('aria-valuemax',max);
 const art=svgEl('svg',{viewBox:'0 0 100 100',class:'s8-knob-art','aria-hidden':'true'},wrap);
 for(let i=0;i<=10;i++){const a=(-135+i*27)*Math.PI/180,major=i===0||i===10||(bipolar&&i===5),r1=major?38:40.5,r2=47;svgEl('line',{x1:50+Math.sin(a)*r1,y1:50-Math.cos(a)*r1,x2:50+Math.sin(a)*r2,y2:50-Math.cos(a)*r2,class:'s8-tick'+(major?' is-major':'')},art);}
 svgEl('circle',{cx:51,cy:54,r:33,class:'s8-knob-shadow'},art);
 const rot=svgEl('g',{class:'s8-knob-rot'},art);
 svgEl('circle',{cx:50,cy:50,r:33,class:'s8-knob-skirt'},rot);
 svgEl('circle',{cx:50,cy:50,r:28.5,class:'s8-knob-cap'},rot);
 svgEl('circle',{cx:50,cy:50,r:20,class:'s8-knob-dish'},rot);
 svgEl('line',{x1:50,y1:30,x2:50,y2:12,class:'s8-pointer'},rot);
 const legend=node('span','s8-print',wrap,print||label);legend.title=label;
 let current=clamp(value,min,max),startY=0,startX=0,startValue=0,pid=null;
 const text=()=>formatValue(current);
 const render=()=>{rot.setAttribute('transform','rotate('+(-135+(current-min)/(max-min||1)*270)+' 50 50)');wrap.setAttribute('aria-valuenow',String(current));wrap.setAttribute('aria-valuetext',text());};
 const setValue=(next,silent=true)=>{const v=clamp(next,min,max);if(Math.abs(v-current)<1e-8)return;current=v;render();if(!silent){onChange(v);onTouch(text());}};
 wrap.addEventListener('pointerdown',e=>{if(e.button!==0)return;pid=e.pointerId;wrap.setPointerCapture?.(pid);startY=e.clientY;startX=e.clientX;startValue=current;wrap.classList.add('is-turning');onTouch(text());e.preventDefault();});
 wrap.addEventListener('pointermove',e=>{if(pid!==e.pointerId)return;const delta=(startY-e.clientY)+(e.clientX-startX)*.35;setValue(startValue+delta/(size<40?110:130)*(max-min)*(e.shiftKey?.18:1),false);});
 const release=e=>{if(pid!==e.pointerId)return;pid=null;wrap.classList.remove('is-turning');};
 wrap.addEventListener('pointerup',release);wrap.addEventListener('pointercancel',release);
 wrap.addEventListener('wheel',e=>{e.preventDefault();setValue(current+(e.deltaY<0?1:-1)*(step||((max-min)/100))*(e.shiftKey?.1:1),false);},{passive:false});
 wrap.addEventListener('dblclick',()=>setValue(value,false));
 wrap.addEventListener('keydown',e=>{const d=step||((max-min)/100);if(e.key==='ArrowUp'||e.key==='ArrowRight'){setValue(current+d,false);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){setValue(current-d,false);e.preventDefault();}});
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>(current-min)/(max-min||1),set:t=>setValue(min+clamp(t)*(max-min),false)};
 return {el:wrap,getValue:()=>current,setValue:(v,silent=true)=>setValue(v,silent),text};
}

/* ---------- rotary switch: printed positions around a detented knob ----------
   Up to 8 positions are printed on the panel (text, or a waveform glyph via `icons`).
   Longer lists (wave memories, split point, sequence length) show a tiny readout instead. */
export function addS8Rotary(parent,{label,print,options,optionLabels,icons,value,size,onChange=()=>{},onTouch=()=>{},midiId,group=''}){
 const n=options.length,ring=n<=8,wrap=node('div','s8-rotary'+(ring?' is-ring':' is-readout'),parent);
 wrap.style.setProperty('--size',(size||(ring?92:46))+'px');
 wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin','0');wrap.setAttribute('aria-valuemax',String(n-1));
 const textOf=i=>String(optionLabels?.[i]||options[i]);
 const art=svgEl('svg',{viewBox:'0 0 120 120',class:'s8-rotary-art','aria-hidden':'true'},wrap);
 const angleOf=i=>ring?(-120+(n>1?i*240/(n-1):0)):(-135+(n>1?i*270/(n-1):0));
 const labelEls=[];
 if(ring){
  options.forEach((opt,i)=>{
   const a=angleOf(i)*Math.PI/180,x=60+Math.sin(a)*45,y=60-Math.cos(a)*45;
   svgEl('line',{x1:60+Math.sin(a)*31,y1:60-Math.cos(a)*31,x2:60+Math.sin(a)*35.5,y2:60-Math.cos(a)*35.5,class:'s8-rtick'},art);
   const g=svgEl('g',{class:'s8-rlabel'},art),glyph=icons?glyphPath(icons[opt]??icons[i]):null;
   if(glyph){svgEl('path',{d:glyph,transform:'translate('+(x-11)+' '+(y-5.5)+') scale(.92)',class:'s8-rglyph'},g);}
   else{const t=svgEl('text',{x,y:y+3.2,'text-anchor':'middle',class:'s8-rtext'},g);t.textContent=textOf(i);}
   svgEl('circle',{cx:x,cy:y,r:9.5,class:'s8-rhit','data-i':i},g);
   labelEls.push(g);
  });
 }else{
  for(let i=0;i<=10;i++){const a=(-135+i*27)*Math.PI/180;svgEl('line',{x1:60+Math.sin(a)*47,y1:60-Math.cos(a)*47,x2:60+Math.sin(a)*55,y2:60-Math.cos(a)*55,class:'s8-tick'},art);}
 }
 svgEl('circle',{cx:61,cy:64,r:ring?25:30,class:'s8-knob-shadow'},art);
 const rot=svgEl('g',{class:'s8-knob-rot'},art),R=ring?25:30;
 svgEl('circle',{cx:60,cy:60,r:R,class:'s8-knob-skirt'},rot);
 svgEl('circle',{cx:60,cy:60,r:R-4.5,class:'s8-knob-cap'},rot);
 svgEl('circle',{cx:60,cy:60,r:R-11,class:'s8-knob-dish'},rot);
 svgEl('line',{x1:60,y1:60-R+9,x2:60,y2:60-R-ring*3,class:'s8-pointer'},rot);
 const win=ring?null:node('output','s8-readout',wrap);
 const legend=node('span','s8-print',wrap,print||label);legend.title=label;
 let idx=Math.max(0,options.findIndex(o=>String(o)===String(value))),acc=0,startY=0,pid=null,moved=false;
 const per=n>20?5:14;
 const render=()=>{
  rot.setAttribute('transform','rotate('+angleOf(idx)+' 60 60)');
  labelEls.forEach((g,i)=>g.classList.toggle('is-on',i===idx));
  if(win)win.textContent=textOf(idx).toUpperCase();
  wrap.classList.toggle('is-dragging',pointerId!==null);
  wrap.setAttribute('aria-valuenow',String(idx));wrap.setAttribute('aria-valuetext',textOf(idx));
 };
 function go(i,fire=true){const m=Math.max(0,Math.min(n-1,i));if(m===idx)return;idx=m;render();if(fire){onChange(options[idx]);onTouch(textOf(idx).toUpperCase());}}
 wrap.addEventListener('pointerdown',e=>{if(e.button!==0)return;const hitEl=e.target.closest?.('.s8-rhit');if(hitEl){go(Number(hitEl.getAttribute('data-i')));onTouch(textOf(idx).toUpperCase());e.preventDefault();return;}pid=e.pointerId;moved=false;wrap.setPointerCapture?.(pid);startY=e.clientY;acc=0;wrap.classList.add('is-turning');onTouch(textOf(idx).toUpperCase());e.preventDefault();});
 wrap.addEventListener('pointermove',e=>{if(pid!==e.pointerId)return;acc+=startY-e.clientY;startY=e.clientY;while(acc>=per){go(idx+1);acc-=per;moved=true;}while(acc<=-per){go(idx-1);acc+=per;moved=true;}});
 const release=e=>{if(pid!==e.pointerId)return;pid=null;wrap.classList.remove('is-turning');};
 wrap.addEventListener('pointerup',release);wrap.addEventListener('pointercancel',release);
 wrap.addEventListener('wheel',e=>{e.preventDefault();go(idx+(e.deltaY<0?1:-1));},{passive:false});
 wrap.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowRight'){go(idx+1);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){go(idx-1);e.preventDefault();}if(e.key==='Home'){go(0);e.preventDefault();}if(e.key==='End'){go(n-1);e.preventDefault();}});
 if(win)win.addEventListener('click',()=>go(idx+1<n?idx+1:0));
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>idx/(n-1||1),set:t=>{idx=Math.round(clamp(t)*(n-1));render();onChange(options[idx]);}};
 return {el:wrap,holder:wrap,getValue:()=>options[idx],setValue:v=>{const i=options.findIndex(o=>String(o)===String(v));if(i>=0){idx=i;render();}}};
}

/* Shared vertical switch geometry: indicator dots and slider thumb use the same Y positions. */
function togglePositionY(i,n){
 const t=n>1?i/(n-1):.5;
 return 47-t*40;
}

/* ---------- sliding toggle switch (2 or 3 detented positions) ---------- */
export function addS8Toggle(parent,{label,print,options,optionLabels,value,onChange=()=>{},onTouch=()=>{},midiId,group=''}){
 const n=options.length,wrap=node('div','s8-toggle'+(n===2?' is-two':''),parent);
 wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-orientation','vertical');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin','0');wrap.setAttribute('aria-valuemax',String(n-1));
 const body=node('div','s8-toggle-body',wrap),lever=node('div','s8-toggle-lever',body);
 const switchId='s8-toggle-'+(++uid),detentPath=Array.from({length:n},(_,i)=>'M11.1 '+togglePositionY(i,n)+'H16.9').join(' ');
 lever.innerHTML='<svg viewBox="0 0 28 54" class="s8-toggle-art" aria-hidden="true">'
  +'<defs>'
  +'<linearGradient id="'+switchId+'-metal" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4b5155"/><stop offset=".18" stop-color="#e5e8e9"/><stop offset=".42" stop-color="#8b9296"/><stop offset=".62" stop-color="#f1f2f2"/><stop offset=".84" stop-color="#777e82"/><stop offset="1" stop-color="#41474b"/></linearGradient>'
  +'<linearGradient id="'+switchId+'-slot" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#050607"/><stop offset=".5" stop-color="#25292c"/><stop offset="1" stop-color="#050607"/></linearGradient>'
  +'</defs>'
  +'<path d="M9.6 1.5H18.4L21.5 5V49L18.4 52.5H9.6L6.5 49V5Z" class="s8-switch-guide" fill="url(#'+switchId+'-metal)"/>'
  +'<path d="M10 3.2H18L20 5.5V48.5L18 50.8H10L8 48.5V5.5Z" class="s8-switch-guide-bevel"/>'
  +'<rect x="11.2" y="4" width="5.6" height="46" rx="2.8" class="s8-switch-slot" fill="url(#'+switchId+'-slot)"/>'
  +'<path d="M12 5.5V48.5" class="s8-switch-slot-glint"/>'
  +'<path d="'+detentPath+'" class="s8-switch-detents"/>'
  +'<path d="M8.1 5.5 9.2 3.2 M19.9 5.5 18.8 3.2 M8.1 48.5 9.2 50.8 M19.9 48.5 18.8 50.8" class="s8-switch-guide-glint"/>'
  +'</svg>';
 const slider=node('div','s8-toggle-slider',lever);
 const grip=node('span','s8-toggle-grip',slider);
 node('i','s8-toggle-grip-glint',grip);
 node('i','s8-toggle-grip-seam',grip);
 const labels=node('div','s8-toggle-labels',body),items=[];
 const textOf=i=>String(optionLabels?.[i]||options[i]);
 for(let i=n-1;i>=0;i--){
  const b=node('button','s8-toggle-pos',labels,textOf(i));
  b.type='button';b.tabIndex=-1;b.style.top=togglePositionY(i,n)+'px';
  b.addEventListener('click',()=>go(i));items[i]=b;
 }
 const legend=node('span','s8-print',wrap,print||label);legend.title=label;
 let idx=Math.max(0,options.findIndex(o=>String(o)===String(value))),pointerId=null;
 const render=()=>{
  slider.style.top=togglePositionY(idx,n)+'px';
  items.forEach((b,i)=>{b.classList.toggle('is-on',i===idx);b.setAttribute('aria-pressed',String(i===idx));});
  wrap.setAttribute('aria-valuenow',String(idx));wrap.setAttribute('aria-valuetext',textOf(idx));
 };
 function go(i,fire=true){
  const m=Math.max(0,Math.min(n-1,i));
  if(m===idx)return;
  idx=m;render();
  if(fire){onChange(options[idx]);onTouch(textOf(idx).toUpperCase());}
 }
 const chooseAt=e=>{
  const r=lever.getBoundingClientRect(),localY=(e.clientY-r.top)/(r.height||1)*54;
  const fraction=clamp((47-localY)/40);
  go(Math.round(fraction*(n-1)));
 };
 lever.addEventListener('pointerdown',e=>{
  if(e.button!==0||e.isPrimary===false||pointerId!==null)return;
  pointerId=e.pointerId;
  try{lever.setPointerCapture(pointerId);}catch(_){}
  render();chooseAt(e);e.preventDefault();
 });
 lever.addEventListener('pointermove',e=>{if(e.pointerId===pointerId)chooseAt(e);});
 const finishDrag=e=>{
  if(e.pointerId!==pointerId)return;
  if(e.type==='pointerup')chooseAt(e);
  pointerId=null;render();
 };
 lever.addEventListener('pointerup',finishDrag);
 lever.addEventListener('pointercancel',finishDrag);
 lever.addEventListener('lostpointercapture',finishDrag);
 wrap.addEventListener('wheel',e=>{e.preventDefault();go(idx+(e.deltaY<0?1:-1));},{passive:false});
 wrap.addEventListener('keydown',e=>{
  if(e.key==='ArrowUp'||e.key==='ArrowRight'){go(idx+1);e.preventDefault();}
  if(e.key==='ArrowDown'||e.key==='ArrowLeft'){go(idx-1);e.preventDefault();}
  if(e.key==='Home'){go(0);e.preventDefault();}
  if(e.key==='End'){go(n-1);e.preventDefault();}
 });
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>idx/(n-1||1),set:t=>{idx=Math.round(clamp(t)*(n-1));render();onChange(options[idx]);}};
 return {el:wrap,holder:wrap,getValue:()=>options[idx],setValue:v=>{const i=options.findIndex(o=>String(o)===String(v));if(i>=0){idx=i;render();}}};
}

/* ---------- LED button group (exclusive): voice mode, keyboard mode, step mode, chorus ---------- */
export function addS8Choice(parent,{label,print,options,optionLabels,value,onChange=()=>{},onTouch=()=>{},midiId,group='',led='red',className=''}){
 const wrap=node('div','s8-choice '+className,parent);wrap.setAttribute('role','radiogroup');wrap.setAttribute('aria-label',label);
 const row=node('div','s8-choice-items',wrap);
 const items=[];let idx=Math.max(0,options.findIndex(o=>String(o)===String(value)));
 const textOf=i=>String(optionLabels?.[i]||options[i]);
 const render=()=>items.forEach((button,i)=>{button.classList.toggle('is-on',i===idx);button.setAttribute('aria-checked',String(i===idx));button.setAttribute('aria-pressed',String(i===idx));});
 const choose=i=>{if(i===idx)return;idx=i;render();onChange(options[idx]);onTouch(textOf(idx).toUpperCase());};
 options.forEach((opt,i)=>{
  const holder=node('div','hp-btn s8-choice-item',row),button=node('button','hp-button',holder);button.type='button';button.setAttribute('role','radio');
  node('span','hp-button-led hp-button-led-'+led,button);
  const legend=node('span','hp-button-label',holder,textOf(i));legend.title=textOf(i);button.title=textOf(i);button.setAttribute('aria-label',label+': '+textOf(i));
  button.addEventListener('click',()=>choose(i));items.push(button);
 });
 if(print)node('span','s8-print',wrap,print);
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>idx/(options.length-1||1),set:t=>{idx=Math.round(clamp(t)*(options.length-1));render();onChange(options[idx]);}};
 return {el:wrap,holder:wrap,getValue:()=>options[idx],setValue:v=>{const i=options.findIndex(o=>String(o)===String(v));if(i>=0){idx=i;render();}}};
}

/* ---------- spring-loaded octave lever with five position LEDs ---------- */
export function addS8Octave(parent,{label='Octave',onStep=()=>{}}){
 const wrap=node('div','s8-octave',parent);wrap.setAttribute('role','group');wrap.setAttribute('aria-label',label);
 const leds=node('div','s8-octave-leds',wrap),bulbs=['-2','-1','0','+1','+2'].map(t=>{const c=node('span','s8-octave-cell',leds);node('i','s8-octave-led',c);node('b','',c,t);return c;});
 const rail=node('div','s8-octave-rail',wrap);
 const track=node('div','s8-octave-track',rail);
 for(let i=0;i<5;i++)node('i','s8-octave-detent',track);
 const thumb=node('div','s8-octave-thumb',track);
 const cap=node('i','s8-octave-thumb-cap',thumb);
 node('span','s8-print',wrap,label);
 let level=0;
 const render=()=>{const valid=level>=-2&&level<=2;thumb.style.left=((valid?(level+2)/4:.5)*100)+'%';thumb.classList.toggle('is-invalid',!valid);bulbs.forEach((b,i)=>b.classList.toggle('is-on',valid&&i===level+2));};
 const step=dir=>{if(!dir)return;const current=level>=-2&&level<=2?level:0;onStep(dir);level=Math.max(-2,Math.min(2,current+dir));render();};
 const chooseAt=e=>{const r=track.getBoundingClientRect(),x=Math.max(0,Math.min(1,(e.clientX-r.left)/(r.width||1)));const target=Math.round(x*4)-2,current=level>=-2&&level<=2?level:0,delta=target-current;for(let i=0;i<Math.abs(delta);i++)onStep(Math.sign(delta));level=target;render();};
 rail.addEventListener('click',chooseAt);
 wrap.tabIndex=0;wrap.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowRight'){step(1);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){step(-1);e.preventDefault();}if(e.key==='Home'){const current=level>=-2&&level<=2?level:0,d=-2-current;for(let i=0;i<Math.abs(d);i++)onStep(Math.sign(d));level=-2;render();e.preventDefault();}if(e.key==='End'){const current=level>=-2&&level<=2?level:0,d=2-current;for(let i=0;i<Math.abs(d);i++)onStep(Math.sign(d));level=2;render();e.preventDefault();}});
 render();
 return {el:wrap,setLevel:v=>{level=Number(v);render();}};
}
