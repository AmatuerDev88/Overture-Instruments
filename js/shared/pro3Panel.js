/* Sequential Pro 3 faceplate controls.
   These mirror the hardware: tick-ringed plastic knobs (pots with a pointer line, endless
   encoders without one), LED-lit buttons, detented encoders with a tiny readout window,
   a latching touch slider, and a wide OLED. Every control keeps the same `_oiMidi`
   contract as js/shared/hardwarePanel.js so MIDI learn and saved mappings keep working. */
const SVG_NS='http://www.w3.org/2000/svg';
let uid=0;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,Number(v)||0));
function node(tag,cls,parent,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;if(parent)parent.appendChild(n);return n;}
function svgEl(tag,attrs,parent){const n=document.createElementNS(SVG_NS,tag);Object.entries(attrs||{}).forEach(([k,v])=>n.setAttribute(k,String(v)));if(parent)parent.appendChild(n);return n;}

/* ---------- printed waveform glyphs (24 x 12 viewBox) ---------- */
const WAVES={
 saw:['M1 10 L10 2 V10 L19 2 V10'],
 reverseSaw:['M1 2 L10 10 V2 L19 10 V2'],
 triangle:['M1 10 L6 2 L12 10 L18 2 L23 10'],
 square:['M1 10 V2 H8 V10 H15 V2 H22 V10'],
 pulse:['M1 10 H4 V2 H9 V10 H16 V2 H21 V10 H23'],
 sine:['M1 6 C4 -1 8 -1 12 6 S20 13 23 6'],
 superSaw:['M1 10 L8 2 V10 L15 2 V10 L22 2','M3 10 L10 4 V10 L17 4 V10'],
 wavetable:['M1 8 C5 0 7 12 12 6 S19 0 23 5','M1 10 C5 4 8 11 12 8 S19 3 23 8'],
 sampleHold:['M1 8 H5 V3 H9 V9 H13 V5 H17 V10 H23']
};
export function waveIcon(name){
 const s=svgEl('svg',{viewBox:'0 0 24 12',class:'p3-icon','aria-hidden':'true',focusable:'false'});
 (WAVES[name]||[]).forEach((d,i)=>svgEl('path',{d,class:i?'p3-icon-ghost':'p3-icon-main'},s));
 return s;
}

/* ---------- knob artwork shared by pots, encoders and steppers ---------- */
function knobArt(parent,{ticks=true,bipolar=false,encoder=false,pointer=true}){
 const id='p3k'+(++uid),art=svgEl('svg',{viewBox:'0 0 100 100',class:'hp-knob-art p3-knob-art','aria-hidden':'true'},parent);
 const defs=svgEl('defs',{},art);
 const cap=svgEl('radialGradient',{id:id+'c',cx:'34%',cy:'26%',r:'86%'},defs);
 [['0%','var(--hp-cap-hi)'],['58%','var(--hp-cap-mid)'],['100%','var(--hp-cap-lo)']].forEach(([o,c])=>svgEl('stop',{offset:o,'stop-color':c},cap));
 if(ticks){
  for(let i=0;i<=10;i++){
   const a=(-135+i*27)*Math.PI/180,major=i===0||i===10||(bipolar&&i===5),r1=major?37.5:39.5,r2=46;
   svgEl('line',{x1:50+Math.sin(a)*r1,y1:50-Math.cos(a)*r1,x2:50+Math.sin(a)*r2,y2:50-Math.cos(a)*r2,class:'p3-tick'+(major?' is-major':'')},art);
  }
 }
 svgEl('circle',{cx:51,cy:54,r:33,class:'p3-knob-shadow'},art);
 const rot=svgEl('g',{class:'p3-knob-rot'},art);
 svgEl('circle',{cx:50,cy:50,r:33,class:'p3-knob-skirt'},rot);
 if(encoder){for(let i=0;i<30;i++){const a=i/30*Math.PI*2;svgEl('line',{x1:50+Math.cos(a)*29.6,y1:50+Math.sin(a)*29.6,x2:50+Math.cos(a)*32.6,y2:50+Math.sin(a)*32.6,class:'p3-knurl'},rot);}}
 svgEl('circle',{cx:50,cy:50,r:encoder?28:29,fill:'url(#'+id+'c)',class:'p3-knob-cap'},rot);
 svgEl('circle',{cx:50,cy:50,r:encoder?19:20.5,class:'p3-knob-dish'},rot);
 if(pointer)svgEl('line',{x1:50,y1:encoder?33:31,x2:50,y2:encoder?21:15.5,class:'p3-pointer'+(encoder?' is-encoder':'')},rot);
 return {art,rot};
}

/* ---------- potentiometer / continuous encoder ---------- */
export function addPro3Knob(parent,{label,print,min=0,max=1,value=0,step,size=44,bipolar=false,encoder=false,onChange=()=>{},onTouch=()=>{},formatValue=v=>Number(v).toFixed(2),midiId,group=''}){
 const wrap=node('div','hp-knob p3-knob'+(encoder?' is-encoder':' is-pot')+(bipolar?' is-bipolar':''),parent);
 wrap.style.setProperty('--size',size+'px');
 wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin',min);wrap.setAttribute('aria-valuemax',max);
 const {rot}=knobArt(wrap,{bipolar,encoder});
 const legend=node('span','hp-control-label p3-print',wrap,print||label);legend.title=label;
 let current=clamp(value,min,max),startY=0,startX=0,startValue=0,pid=null;
 const text=()=>formatValue(current);
 const render=()=>{
  const t=(current-min)/(max-min||1);
  rot.setAttribute('transform','rotate('+(-135+t*270)+' 50 50)');
  wrap.setAttribute('aria-valuenow',String(current));wrap.setAttribute('aria-valuetext',text());
 };
 const setValue=(next,silent=false)=>{const v=clamp(next,min,max);if(Math.abs(v-current)<1e-8)return;current=v;render();if(!silent)onChange(v);};
 wrap.addEventListener('pointerdown',e=>{if(e.button!==0)return;pid=e.pointerId;wrap.setPointerCapture?.(pid);startY=e.clientY;startX=e.clientX;startValue=current;wrap.classList.add('is-turning');onTouch(text());e.preventDefault();});
 wrap.addEventListener('pointermove',e=>{if(pid!==e.pointerId)return;const delta=(startY-e.clientY)+(e.clientX-startX)*.35;setValue(startValue+delta/(size<40?110:130)*(max-min)*(e.shiftKey?.18:1));});
 const release=e=>{if(pid!==e.pointerId)return;pid=null;wrap.classList.remove('is-turning');};
 wrap.addEventListener('pointerup',release);wrap.addEventListener('pointercancel',release);
 wrap.addEventListener('wheel',e=>{e.preventDefault();setValue(current+(e.deltaY<0?1:-1)*(step||((max-min)/100))*(e.shiftKey?.1:1));},{passive:false});
 wrap.addEventListener('dblclick',()=>setValue(value));
 wrap.addEventListener('keydown',e=>{const d=step||((max-min)/100);if(e.key==='ArrowUp'||e.key==='ArrowRight'){setValue(current+d);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){setValue(current-d);e.preventDefault();}if(e.key==='Home'){setValue(min);e.preventDefault();}if(e.key==='End'){setValue(max);e.preventDefault();}});
 render();
 wrap.dataset.midiGroup=group;wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>(current-min)/(max-min||1),set:v=>setValue(min+v*(max-min))};
 return {el:wrap,getValue:()=>current,setValue,render,text};
}

/* ---------- detented encoder with a readout window (menu-style choices) ---------- */
export function addPro3Stepper(parent,{label,print,options,optionLabels,value,onChange=()=>{},onTouch=()=>{},midiId,group='',size=34,wide=false}){
 const wrap=node('div','p3-stepper'+(wide?' is-wide':''),parent);
 wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin','0');wrap.setAttribute('aria-valuemax',String(options.length-1));
 wrap.style.setProperty('--size',size+'px');
 const win=node('output','p3-readout',wrap);
 const body=node('div','p3-stepper-body',wrap);body.style.setProperty('--size',size+'px');
 const {rot}=knobArt(body,{ticks:false,encoder:true,pointer:true});
 const legend=node('span','hp-control-label p3-print',wrap,print||label);legend.title=label;
 let idx=Math.max(0,options.findIndex(o=>String(o)===String(value))),acc=0,startY=0,pid=null,disabled=false;
 const text=()=>String(optionLabels?.[idx]??options[idx]).toUpperCase();
 const render=()=>{
  win.textContent=text();
  rot.setAttribute('transform','rotate('+(options.length>1?-135+idx/(options.length-1)*270:-135)+' 50 50)');
  wrap.setAttribute('aria-valuenow',String(idx));wrap.setAttribute('aria-valuetext',text());
 };
 const go=(i,fire=true)=>{if(disabled)return;const n=Math.max(0,Math.min(options.length-1,i));if(n===idx)return;idx=n;render();if(fire){onChange(options[idx]);onTouch(text());}};
 body.addEventListener('pointerdown',e=>{if(e.button!==0||disabled)return;pid=e.pointerId;body.setPointerCapture?.(pid);startY=e.clientY;acc=0;wrap.classList.add('is-turning');onTouch(text());e.preventDefault();});
 body.addEventListener('pointermove',e=>{if(pid!==e.pointerId)return;acc+=startY-e.clientY;startY=e.clientY;while(acc>=12){go(idx+1);acc-=12;}while(acc<=-12){go(idx-1);acc+=12;}});
 const release=e=>{if(pid!==e.pointerId)return;pid=null;wrap.classList.remove('is-turning');};
 body.addEventListener('pointerup',release);body.addEventListener('pointercancel',release);
 wrap.addEventListener('wheel',e=>{if(disabled)return;e.preventDefault();go(idx+(e.deltaY<0?1:-1));},{passive:false});
 wrap.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowRight'){go(idx+1);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){go(idx-1);e.preventDefault();}if(e.key==='Home'){go(0);e.preventDefault();}if(e.key==='End'){go(options.length-1);e.preventDefault();}});
 win.addEventListener('click',()=>go(idx+1<options.length?idx+1:0));
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>idx/(options.length-1||1),set:t=>{if(disabled)return;idx=Math.round(clamp(t)*(options.length-1));render();onChange(options[idx]);}};
 return {el:wrap,holder:wrap,getValue:()=>options[idx],setValue:v=>{const i=options.findIndex(o=>String(o)===String(v));if(i>=0){idx=i;render();}},setDisabled:d=>{disabled=!!d;wrap.classList.toggle('is-disabled',disabled);wrap.setAttribute('aria-disabled',String(disabled));}};
}

/* ---------- endless encoder (BANK / PROGRAM) ---------- */
export function addPro3Encoder(parent,{label,onStep=()=>{},size=44,className=''}){
 const wrap=node('div','hp-knob p3-knob is-encoder p3-endless '+className,parent);wrap.style.setProperty('--size',size+'px');
 wrap.tabIndex=0;wrap.setAttribute('role','spinbutton');wrap.setAttribute('aria-label',label);
 const {rot}=knobArt(wrap,{ticks:false,encoder:true,pointer:true});
 node('span','hp-control-label p3-print',wrap,label);
 let angle=0,acc=0,startY=0,pid=null;
 const turn=d=>{angle+=d*18;rot.setAttribute('transform','rotate('+angle+' 50 50)');onStep(d);};
 wrap.addEventListener('pointerdown',e=>{if(e.button!==0)return;pid=e.pointerId;wrap.setPointerCapture?.(pid);startY=e.clientY;acc=0;wrap.classList.add('is-turning');e.preventDefault();});
 wrap.addEventListener('pointermove',e=>{if(pid!==e.pointerId)return;acc+=startY-e.clientY;startY=e.clientY;while(acc>=14){turn(1);acc-=14;}while(acc<=-14){turn(-1);acc+=14;}});
 const release=e=>{if(pid!==e.pointerId)return;pid=null;wrap.classList.remove('is-turning');};
 wrap.addEventListener('pointerup',release);wrap.addEventListener('pointercancel',release);
 wrap.addEventListener('wheel',e=>{e.preventDefault();turn(e.deltaY<0?1:-1);},{passive:false});
 wrap.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowRight'){turn(1);e.preventDefault();}if(e.key==='ArrowDown'||e.key==='ArrowLeft'){turn(-1);e.preventDefault();}});
 return {el:wrap,turn};
}

/* ---------- LED button group: exclusive choice (wave / octave / mode / filter) ---------- */
export function addPro3Choice(parent,{label,options,optionLabels,icons,value,neutral,onChange=()=>{},midiId,group='',led='red',className=''}){
 const wrap=node('div','p3-choice '+className,parent);wrap.setAttribute('role','radiogroup');wrap.setAttribute('aria-label',label);
 const shown=neutral===undefined?options:options.filter(o=>o!==neutral),items=[];
 const textOf=o=>String(optionLabels?.[options.indexOf(o)]??o);
 const pick=v=>options.find(o=>String(o)===String(v));
 let current=pick(value);if(current===undefined)current=neutral!==undefined?neutral:options[0];
 const render=()=>items.forEach(({opt,button})=>{const on=String(opt)===String(current);button.classList.toggle('is-on',on);button.setAttribute('aria-checked',String(on));button.setAttribute('aria-pressed',String(on));});
 const choose=opt=>{const next=neutral!==undefined&&String(current)===String(opt)?neutral:opt;if(String(next)===String(current))return;current=next;render();onChange(current);};
 shown.forEach(opt=>{
  const holder=node('div','hp-btn p3-choice-item',wrap),button=node('button','hp-button',holder);button.type='button';button.setAttribute('role','radio');
  node('span','hp-button-led hp-button-led-'+led,button);
  const text=textOf(opt),legend=node('span','hp-button-label',holder);
  if(icons?.[opt])legend.appendChild(waveIcon(icons[opt]));else legend.textContent=text;
  legend.title=text;button.title=text;button.setAttribute('aria-label',label+': '+text);
  button.addEventListener('click',()=>choose(opt));items.push({opt,button});
 });
 render();
 wrap._oiMidi={id:midiId||('HW:'+label),label,group,get:()=>Math.max(0,options.findIndex(o=>String(o)===String(current)))/(options.length-1||1),set:t=>{current=options[Math.round(clamp(t)*(options.length-1))];render();onChange(current);}};
 return {el:wrap,holder:wrap,getValue:()=>current,setValue:v=>{const o=pick(v);if(o!==undefined){current=o;render();}}};
}

/* ---------- touch slider with LATCH ---------- */
export function addPro3Touch(parent,{label='Touch',onChange=()=>{}}){
 const wrap=node('div','p3-touch',parent);wrap.tabIndex=0;wrap.setAttribute('role','slider');wrap.setAttribute('aria-label',label);wrap.setAttribute('aria-valuemin','0');wrap.setAttribute('aria-valuemax','1');
 const latchHolder=node('div','hp-btn p3-latch',wrap),latch=node('button','hp-button',latchHolder);latch.type='button';latch.setAttribute('aria-label','Touch slider latch');
 node('span','hp-button-led hp-button-led-red',latch);node('span','hp-button-label',latchHolder,'Latch');
 const strip=node('div','p3-touch-strip',wrap),leds=node('div','p3-touch-leds',strip),dot=node('i','p3-touch-dot',strip);
 const bulbs=Array.from({length:9},()=>node('i','p3-touch-led',leds));
 node('span','hp-control-label p3-print',wrap,label);
 let current=0,pid=null,latched=false;
 const render=()=>{
  dot.style.top=((1-current)*100)+'%';dot.style.opacity=current>0||pid!==null?'1':'.0';
  const lit=Math.round(current*bulbs.length);bulbs.forEach((b,i)=>b.classList.toggle('is-on',i>=bulbs.length-lit));
  wrap.setAttribute('aria-valuenow',String(current));
 };
 const setValue=(v,silent=false)=>{current=clamp(v);render();if(!silent)onChange(current);};
 const move=e=>{if(pid!==e.pointerId)return;const r=strip.getBoundingClientRect();setValue(1-clamp((e.clientY-r.top)/(r.height||1)));};
 strip.addEventListener('pointerdown',e=>{pid=e.pointerId;strip.setPointerCapture?.(pid);move(e);e.preventDefault();});
 strip.addEventListener('pointermove',move);
 const up=e=>{if(e.pointerId!==pid)return;pid=null;if(!latched)setValue(0);else render();};
 strip.addEventListener('pointerup',up);strip.addEventListener('pointercancel',up);
 latch.addEventListener('click',()=>{latched=!latched;latch.classList.toggle('is-on',latched);latch.setAttribute('aria-pressed',String(latched));if(!latched&&pid===null)setValue(0);});
 wrap.addEventListener('keydown',e=>{const s=e.shiftKey?.1:.02;if(e.key==='ArrowUp'||e.key==='ArrowRight'){setValue(current+s);e.preventDefault();}else if(e.key==='ArrowDown'||e.key==='ArrowLeft'){setValue(current-s);e.preventDefault();}});
 wrap._oiMidi={id:'HW:'+label,label,group:'PERFORMANCE',get:()=>current,set:v=>setValue(v)};
 latch.setAttribute('aria-pressed','false');render();
 return {el:wrap,getValue:()=>current,setValue,isLatched:()=>latched};
}

/* ---------- wide OLED ---------- */
export function addPro3Oled(parent){
 const el=node('div','p3-oled',parent);el.setAttribute('role','status');
 const bar=node('div','p3-oled-status',el),left=node('span','',bar),right=node('span','',bar);
 const main=node('strong','p3-oled-main',el,'INIT'),sub=node('small','p3-oled-sub',el,'');
 let base={a:'INIT',b:''},timer=0;
 const paint=(a,b)=>{main.textContent=a;sub.textContent=b;};
 return {
  el,main,sub,
  set(a,b=''){clearTimeout(timer);base={a,b};paint(a,b);},
  peek(a,b='',ms=1700){clearTimeout(timer);paint(a,b);timer=setTimeout(()=>paint(base.a,base.b),ms);},
  setStatus(l,r){left.textContent=l;right.textContent=r;}
 };
}
