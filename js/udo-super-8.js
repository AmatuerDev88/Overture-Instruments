import { WorkletEngine } from './shared/workletEngine.js';
import { PresetStore } from './shared/presetStore.js';
import { performance, power } from './shared/panel.js';
import { registerMidiTargetProvider } from './shared/midiMap.js';
import { createHardwareSurface,addPanel,addRow,addLabel,addButton,addDisplay,addKeyboard } from './shared/hardwarePanel.js';
import { addS8Fader,addS8Knob,addS8Rotary,addS8Toggle,addS8Choice,addS8Octave } from './shared/super8Panel.js?v=20261217-super8-init-r3';
import { SUPER8_PRESETS } from './data/super8Presets.js';
import { consumeCommunityInstrumentPreset, createCommunityShareButton, clearCommunitySource } from './shared/communityPreset.js';

const NOTE_NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const NOTES=Array.from({length:61},(_,i)=>{const n=36+i;return NOTE_NAMES[n%12]+(Math.floor(n/12)-1);});
const clone=o=>JSON.parse(JSON.stringify(o));
const SOURCE_NAMES=['DDS 2','LFO 2','ENV 1','VELOCITY','AFTERTOUCH','EXPRESSION','BENDER','NOTE'];
const DEST_NAMES=['LFO 1 RATE','CROSS MOD','WAVE MOD','OSC MIX','HPF CUTOFF','LPF RESONANCE','ENV 1 DECAY','DELAY TIME'];
const LAYER={
 dds1Wave:'saw',dds1Range:8,dds1PulseWidth:.5,altA:0,altB:1,waveMod:0,waveModSource:'Manual',superMode:'off',detune:.16,pwDrift:.1,lfo1PitchAmount:0,env1PitchAmount:0,oscPitchDestination:'1+2',
 dds2Wave:'saw',dds2Range:8,dds2Tune:0,dds2Mode:'normal',crossMod:0,subMode:'sine',dds2PulseWidth:.5,
 mix:.5,pan:.5,hpf:.04,cutoff:.72,resonance:.16,drive:'off',keyTrack:'on',filterMod:'env1',filterLfoAmount:0,filterOscAmount:0,
 env1Attack:.08,env1AttackHold:0,env1DecayHold:0,env1Decay:.25,env1Sustain:.6,env1Release:.35,env1Loop:false,env1KeyTrack:0,
 env2Attack:.02,env2DecayHold:0,env2Decay:.32,env2Sustain:.78,env2Release:.3,
 lfo1Rate:.15,lfo1Delay:0,lfo1Wave:'sine',lfo1Mode:'free',lfo1HighFreq:false,lfo1KeyTrack:false,lrPhase:0,
 lfo2Rate:.15,lfo2Delay:0,lfo2Wave:'sine',lfo2Mode:'trig',lfo2RateAmount:1,lfo2Dds:0,lfo2Vcf:0,lfo2Vca:0,benderDds:.5,benderVcf:0,
 chorus:'off',chorusMix:.25,delayTime:.28,delayFeedback:.25,delayMod:.1,delayMix:.25,delaySync:false,delayFreeze:false,
 voiceMode:'poly1',unison:'off',modMatrix:Array(64).fill(0),
 hold:false,seqEnabled:false,seqLength:16,seqMode:'step',seqSteps:Array(64).fill(null),seqChords:Array(64).fill(null),seqSlides:Array(64).fill(false),seqAccents:Array(64).fill(false),seqGates:Array(64).fill(.75),seqSwing:0,seqBpm:120,seqSlot:0,seqBanks:Array(16).fill(null),seqRecord:false,seqRecordStep:0,userWaves:Array(64).fill(null),
 arpEnabled:false,arpMode:'up',arpDivision:4,arpRange:1,arpSwing:0,arpHold:false,
 portamento:0,transpose:0,bendRange:2,velocity:'off',aftertouch:0
};
const GLOBAL={mode:'single',activeLayer:0,splitPoint:60,binaural:true,mpe:true,volume:.72,distortion:0,masterTune:0,benderX:0,benderY:0,expression:1};
function cleanLayer(d={}){
 const p={...clone(LAYER),...d};
 // Migrate older performances that stored DDS 2 pulse width as dds2WaveMod.
 const legacyPulseWidth=Number(d.dds2WaveMod);
 if(d.dds2PulseWidth==null&&d.dds2WaveMod!=null&&Number.isFinite(legacyPulseWidth))p.dds2PulseWidth=legacyPulseWidth;
 delete p.dds2WaveMod;
 p.dds1PulseWidth=Math.max(0,Math.min(1,Number.isFinite(Number(p.dds1PulseWidth))?Number(p.dds1PulseWidth):.5));
 p.dds2PulseWidth=Math.max(0,Math.min(1,Number.isFinite(Number(p.dds2PulseWidth))?Number(p.dds2PulseWidth):.5));
 p.modMatrix=Array.from({length:64},(_,i)=>{const value=Number(d.modMatrix?.[i]);return Number.isFinite(value)?Math.max(-1,Math.min(1,value)):0;});
 p.seqSteps=Array.from({length:64},(_,i)=>d.seqSteps?.[i]??null);
 p.seqChords=Array.from({length:64},(_,i)=>Array.isArray(d.seqChords?.[i])?d.seqChords[i].map(n=>Math.max(0,Math.min(127,Math.round(Number(n)||0)))):null);
 p.seqSlides=Array.from({length:64},(_,i)=>!!d.seqSlides?.[i]);
 p.seqAccents=Array.from({length:64},(_,i)=>!!d.seqAccents?.[i]);
 p.seqGates=Array.from({length:64},(_,i)=>Math.max(.05,Math.min(1,Number(d.seqGates?.[i]??.75))));
 p.seqSlot=Math.max(0,Math.min(15,Math.round(Number(d.seqSlot)||0)));
 p.seqRecord=!!d.seqRecord;p.seqRecordStep=Math.max(0,Math.min(63,Math.round(Number(d.seqRecordStep)||0)));
 p.seqBanks=Array.from({length:16},(_,i)=>{
  const bank=d.seqBanks?.[i];if(!bank||typeof bank!=='object')return null;
  return {
   seqSteps:Array.from({length:64},(_,j)=>bank.seqSteps?.[j]??null),
   seqChords:Array.from({length:64},(_,j)=>Array.isArray(bank.seqChords?.[j])?bank.seqChords[j].slice():null),
   seqSlides:Array.from({length:64},(_,j)=>!!bank.seqSlides?.[j]),
   seqAccents:Array.from({length:64},(_,j)=>!!bank.seqAccents?.[j]),
   seqGates:Array.from({length:64},(_,j)=>Math.max(.05,Math.min(1,Number(bank.seqGates?.[j]??.75)))),
   seqLength:Math.max(1,Math.min(64,Math.round(Number(bank.seqLength)||16))),
   seqSwing:Math.max(0,Math.min(1,Number(bank.seqSwing)||0)),
   seqBpm:Math.max(40,Math.min(240,Number(bank.seqBpm)||120))
  };
 });
 p.userWaves=Array.from({length:64},(_,i)=>Array.isArray(d.userWaves?.[i])?d.userWaves[i].map(Number):null);
 return p;
}
function validate(d){
 if(!d||typeof d!=='object')throw new Error('Not a Super 8 performance.');
 return {...GLOBAL,...d,layers:[cleanLayer(d.layers?.[0]),cleanLayer(d.layers?.[1])]};
}
const FACTORY=SUPER8_PRESETS.map(x=>({name:x.name,data:validate(x.data)}));
const fmt2=v=>Number(v).toFixed(2);
const WAVES1=['sine','saw','square','triangle','pulse','whiteNoise','altA','altB'],WAVES2=['sine','saw','square','triangle','whiteNoise','pulse'];
const LFO_SHAPES=['sine','triangle','saw','reverseSaw','square','sampleHold','noise'];

class Super8App{
 constructor(){
  this.engine=new WorkletEngine(new URL('./engine/Super8Processor.js',import.meta.url).href,'super8-processor');
  // Bind the overlay before building the large hardware UI. This way a UI
  // construction exception cannot leave the Super 8 power screen inert.
  this.patch=validate({});
  // Queue a playable factory state before building the extensive hardware
  // surface; the overlay remains useful even if a visual module fails.
  this.engine.post({t:'patch',patch:this.patch});
  this.activateAudio=power('super8-power',()=>this.engine.start(),()=>{
   this.engine.post({t:'patch',patch:this.patch});
   this.hwPower?.setValue(true,true);
   this.perf?.flushPending();
   this.hwDisplay?.set('SUPER 8 READY','TWO FPGA-STYLE DDS CORES · STEREO OUTPUT');
  },error=>{
   this.hwPower?.setValue(false,true);
   this.hwDisplay?.set('AUDIO START FAILED',String(error?.message||error||'Unknown audio error').slice(0,58));
  });
  this.engine.onProcessorError=error=>this.hwDisplay?.set('AUDIO PROCESSOR ERROR',String(error?.message||error).slice(0,58));this.store=new PresetStore({key:'overture.udo-super-8.performances',version:1,validate});
  this.layerStores=[0,1].map(i=>new PresetStore({key:'overture.udo-super-8.layer.'+i,version:1,validate:cleanLayer}));
  this.active=0;this.seqPage=0;this.seqRecordHeld=new Set();this.seqRecordChord=new Map();
  this.buildHardwarePanel();
  this.display=this.hwDisplay;
  this.display.flash=message=>this.hwDisplay.set(String(message).toUpperCase(),'UDO AUDIO · SUPER 8');
  this.midi=this.hw.midi;
  this.presets={load:id=>this.loadPerformance(id)};
  // Computer-keyboard and external MIDI input; the visible 61-key bed is the hardware surface.
  this.midiHost=document.createElement('div');
  this.midiHost.setAttribute('aria-hidden','true');
  this.midiHost.style.cssText='position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  document.body.appendChild(this.midiHost);
  this.shell=this.midiHost;
  this.buildKeyboard();
  this.presets.load('f:0');
  const community=consumeCommunityInstrumentPreset('udo-super-8',validate);
  if(community){this.patch=community.data;this.active=this.patch.activeLayer?1:0;this.refresh();this.displayHardwarePreset(community.title);this.refreshHardwarePresetList('f:0');}
 }
 loadPerformance(id){
  clearCommunitySource();
  let item=null,key=String(id||'f:0');
  if(key.startsWith('f:'))item=FACTORY[Number(key.slice(2))];
  else if(key.startsWith('u:'))item=this.store.get(key.slice(2));
  if(!item)return;
  const name=item.name||'Untitled Performance';
  this.patch=validate(clone(item.data));
  this.active=this.patch.activeLayer?1:0;
  this.refresh();
  this.displayHardwarePreset(name);this.refreshHardwarePresetList(key);
 }
 p(){return this.patch.layers[this.active];}
 set(key,value){this.p()[key]=value;this.engine.post({t:'param',layer:this.active,key,value});}
 setGlobal(key,value){this.patch[key]=value;this.engine.post({t:'param',key,value});}
 postPatch(){this.engine.post({t:'patch',patch:this.patch});}
 refresh(){this.postPatch();this.syncHardware();}
 selectLayer(index){this.active=index?1:0;this.patch.activeLayer=this.active;this.seqRecordHeld.clear();this.seqRecordChord.clear();this.engine.post({t:'param',key:'activeLayer',value:this.active});this.syncHardware();}
 storeSequence(slot=this.p().seqSlot){
  const p=this.p(),index=Math.max(0,Math.min(15,Math.round(Number(slot)||0)));
  p.seqSlot=index;
  p.seqBanks[index]={seqSteps:p.seqSteps.slice(),seqChords:p.seqChords.map(chord=>Array.isArray(chord)?chord.slice():null),seqSlides:p.seqSlides.slice(),seqAccents:p.seqAccents.slice(),seqGates:p.seqGates.slice(),seqLength:p.seqLength,seqSwing:p.seqSwing,seqBpm:p.seqBpm};
  this.engine.post({t:'param',layer:this.active,key:'seqBanks',value:p.seqBanks});
  this.display.flash('SEQUENCE '+String(index+1)+' STORED');
 }
 loadSequence(slot=this.p().seqSlot){
  const p=this.p(),index=Math.max(0,Math.min(15,Math.round(Number(slot)||0))),bank=p.seqBanks[index];
  if(!bank){this.display.flash('SEQUENCE SLOT EMPTY');return;}
  ['seqSteps','seqChords','seqSlides','seqAccents','seqGates','seqLength','seqSwing','seqBpm'].forEach(key=>{p[key]=clone(bank[key]);this.engine.post({t:'param',layer:this.active,key,value:p[key]});});
  p.seqSlot=index;this.renderSeq();this.syncHardware();this.display.flash('SEQUENCE '+String(index+1)+' LOADED');
 }
 recordSequenceNoteOn(note,velocity){
  const p=this.p();if(!p.seqRecord)return;
  this.seqRecordHeld.add(note);this.seqRecordChord.set(note,velocity);
 }
 recordSequenceNoteOff(note){
  const p=this.p();if(!p.seqRecord||!this.seqRecordHeld.has(note))return;
  this.seqRecordHeld.delete(note);if(this.seqRecordHeld.size)return;
  const notes=[...this.seqRecordChord.entries()].sort((a,b)=>a[0]-b[0]);this.seqRecordChord.clear();
  if(!notes.length)return;
  const step=Math.max(0,Math.min(63,p.seqRecordStep|0)),chord=notes.map(([n])=>n);
  p.seqChords[step]=chord;p.seqSteps[step]=chord[0];p.seqSlides[step]=false;p.seqAccents[step]=false;
  p.seqRecordStep=(step+1)%Math.max(1,Math.min(64,p.seqLength||16));
  this.seqPage=Math.floor(step/16);this.postSequence();this.renderSeq();this.syncHardware();
  this.display.flash('RECORDED STEP '+String(step+1));
 }
 toggleSeqStep(i){
  const p=this.p(),step=this.seqPage*16+i,mode=p.seqMode,v=p.seqSteps[step];
  if(mode==='slide'){if(v===null||v===undefined)p.seqSteps[step]=48+i;p.seqSlides[step]=!p.seqSlides[step];}
  else if(mode==='accent'){if(v===null||v===undefined)p.seqSteps[step]=48+i;p.seqAccents[step]=!p.seqAccents[step];}
  else if(mode==='rest'){p.seqSteps[step]=null;p.seqSlides[step]=false;p.seqAccents[step]=false;}
  else if(mode==='length'){const lengths=[.25,.375,.5,.625,.75,.875,1],current=Number(p.seqGates[step]??.75);p.seqGates[step]=lengths[(Math.max(0,lengths.indexOf(current))+1)%lengths.length];}
  else if(v===null||v===undefined)p.seqSteps[step]=48+i;
  else{p.seqSteps[step]=null;p.seqChords[step]=null;p.seqSlides[step]=false;p.seqAccents[step]=false;}
  if(p.seqSteps[step]!==null&&p.seqSteps[step]!==undefined&&!p.seqChords[step])p.seqChords[step]=[p.seqSteps[step]];
  p.seqRecordStep=step;
  ['seqSteps','seqChords','seqSlides','seqAccents','seqGates'].forEach(key=>this.engine.post({t:'param',layer:this.active,key,value:p[key]}));
  this.renderSeq();
 }
 renderSeq(){
  const p=this.p(),offset=this.seqPage*16;
  this.hwSeqButtons?.forEach((control,i)=>{
   const step=offset+i,button=control.el,active=(Array.isArray(p.seqChords[step])&&p.seqChords[step].length>0)||(p.seqSteps[step]!==null&&p.seqSteps[step]!==undefined);
   control.setValue(active,true);button.classList.toggle('is-slide',!!p.seqSlides[step]);button.classList.toggle('is-accent',!!p.seqAccents[step]);
   button.title='Step '+(step+1)+' · '+(active?'note '+p.seqSteps[step]:'rest')+(p.seqSlides[step]?' · slide':'')+(p.seqAccents[step]?' · accent':'')+' · gate '+Math.round(p.seqGates[step]*100)+'%';
  });
  this.hwSeqPageButtons?.forEach((c,j)=>c.setValue(j===this.seqPage,true));
 }
 buildKeyboard(){
  this.perf=performance(this.shell,{notes:NOTES,octaves:5,startOctave:1,wheels:false,started:()=>this.engine.started,midiStatusEl:this.midi,extraComputerKeys:{']':18,'\\':20},handlers:{
   noteOn:(n,v,source,channel)=>{this.hwKeyboard?.setActive(n,true);this.recordSequenceNoteOn(n,v);this.engine.post({t:'noteOn',note:n,vel:v,channel,source});},noteOff:(n,source,channel)=>{this.hwKeyboard?.setActive(n,false);this.engine.post({t:'noteOff',note:n,channel,source});this.recordSequenceNoteOff(n);},
   bend:(v,channel)=>this.engine.post({t:'bend',value:v,channel}),mod:v=>this.engine.setModWheel(v),aftertouch:(v,channel)=>this.engine.post({t:'at',value:v,channel}),expression:(v,channel)=>this.engine.post({t:'expression',value:v,channel}),
   polyAftertouch:(n,v,channel)=>this.engine.post({t:'polyAt',note:n,value:v,channel}),sustain:d=>this.engine.setSustain(d),allOff:()=>this.engine.allNotesOff(),
   program:p=>this.presets.load('f:'+p%FACTORY.length),clock:()=>this.engine.post({t:'clock'}),start:()=>this.engine.post({t:'transport',layer:this.active,play:true}),continue:()=>this.engine.post({t:'transport',layer:this.active,play:true}),stop:()=>this.engine.post({t:'transport',layer:this.active,play:false}),cc:(cc,v,channel)=>{if(cc===7){this.setGlobal('volume',v/127);this.syncHardware();}if(cc===11)this.engine.post({t:'expression',value:v/127,channel});if(cc===74)this.engine.post({t:'mpeSlide',value:v/127,channel});}
  }});
 }

 buildHardwarePanel(){
  const root=document.getElementById('super8-root');
  const hw=createHardwareSurface(root,{id:'udo-super-8',skin:'super8',programLabel:'SUPER 8 · INITIAL PERFORMANCE'});
  this.hw=hw;const p=hw.instrument;
  this.hwControls={knobs:[],faders:[],buttons:[],selects:[],all:[]};
  this.hwKnobs=[];this.hwFaders=[];this.hwButtons=[];this.hwSelects=[];
  const owner=global=>global?this.patch:this.p();
  const remember=(type,key,control,global)=>{this.hwControls[type].push({key,control,global});this.hwControls.all.push(control);return control;};
  // The real Super 8 has no screen. This readout lives in the Overture tray below the chassis and briefly
  // names whichever control is being touched, then returns to the performance name.
  this.hwDisplay=addDisplay(null,{brand:'OVERTURE READOUT'});
  {const d=this.hwDisplay,rawSet=d.set;let base=['P 1','OVERTURE PERFORMANCE'],timer=0;
   d.set=(a,b='')=>{base=[a,b];clearTimeout(timer);rawSet(a,b);};
   d.peek=(a,b='',ms=1600)=>{clearTimeout(timer);rawSet(a,b);timer=setTimeout(()=>rawSet(base[0],base[1]),ms);};
   d.set('P 1','OVERTURE PERFORMANCE');}
  const show=label=>text=>this.hwDisplay.peek(String(label).toUpperCase(),String(text));
  const pct=v=>Math.round(v*100)+'%';
  const k=(parent,key,label,o={})=>remember('knobs',key,addS8Knob(parent,{label,print:o.print,min:o.min??0,max:o.max??1,value:owner(o.global)[key],step:o.step,size:o.size||46,bipolar:o.bipolar,midiId:'SUPER8:'+(o.global?'G:':'')+key,group:o.group||'SYNTHESIS',formatValue:o.fmt||(o.max>10?(v=>Number(v).toFixed(1)):o.max>5?(v=>String(Math.round(v))):fmt2),onTouch:show(label),onChange:v=>{o.global?this.setGlobal(key,v):this.set(key,v);if(o.after)o.after(v);}}),o.global);
  const f=(parent,key,label,o={})=>remember('faders',key,addS8Fader(parent,{label,print:o.print,value:this.p()[key],height:o.height||84,cap:o.cap,midiId:'SUPER8:'+key,group:o.group||'SYNTHESIS',formatValue:o.fmt||pct,onTouch:show(label),onChange:v=>this.set(key,v)}));
  const b=(parent,key,label,o={})=>remember('buttons',key,addButton(parent,{label,value:!!owner(o.global)[key],led:o.led||'red',midiId:'SUPER8:'+(o.global?'G:':'')+key,group:o.group||'SYNTHESIS',onChange:v=>o.global?this.setGlobal(key,v):this.set(key,v)}),o.global);
  const s=(parent,key,label,options,o={})=>{
   const common={label,print:o.print,options,optionLabels:o.labels,value:owner(o.global)[key],midiId:'SUPER8:'+(o.global?'G:':'')+key,group:o.group||'SYNTHESIS',onTouch:show(label),onChange:v=>{o.global?this.setGlobal(key,v):this.set(key,v);if(o.after)o.after(v);}};
   const control=o.kind==='toggle'?addS8Toggle(parent,common):o.kind==='choice'?addS8Choice(parent,{...common,led:o.led||'red',className:o.className}):addS8Rotary(parent,{...common,icons:o.icons,size:o.size});
   return remember('selects',key,control,o.global);
  };
  const ranges=values=>values.map(v=>v==='LFO'?'LFO':v+"'");
  const numbered=count=>Array.from({length:count},(_,i)=>String(i+1));

  // ---- brand strip: wordmark, master section and power ----
  const brand=addRow(p,'s8-brand');
  const wordmark=document.createElement('div');wordmark.className='s8-wordmark';brand.appendChild(wordmark);
  const logo=document.createElement('img');logo.src='/ui/Logos/UDO_logo.png';logo.alt='UDO Audio';logo.draggable=false;wordmark.appendChild(logo);
  const model=document.createElement('div');model.className='s8-model';wordmark.appendChild(model);
  const modelName=document.createElement('strong');modelName.textContent='SUPER 8';model.appendChild(modelName);
  const modelType=document.createElement('span');modelType.textContent='16-VOICE BI-TIMBRAL ANALOG-HYBRID SYNTHESIZER';model.appendChild(modelType);
  const master=addRow(brand,'s8-master');
  k(master,'volume','Master volume',{global:true,size:44,print:'MASTER VOLUME',group:'MASTER'});k(master,'distortion','Distortion',{global:true,size:38,print:'DISTORTION',group:'MASTER'});k(master,'masterTune','Master tune',{global:true,min:-1,max:1,step:.01,size:38,bipolar:true,print:'FINE ADJ',group:'MASTER',fmt:v=>(v>0?'+':'')+Math.round(v*100)+'¢'});
  this.hwPower=addButton(master,{label:'POWER',value:false,toggle:false,led:'green',group:'GLOBAL',onChange:async()=>{const ready=await this.activateAudio?.();this.hwPower?.setValue(!!ready,true);}});

  // ---- upper panel: one shared set of sound-shaping controls for both layers ----
  const upperRow=addRow(p,'s8-upper');
  const oscRow=addRow(upperRow,'s8-row s8-row-osc'),shapeRow=addRow(upperRow,'s8-row s8-row-shape');
  const d1=addPanel(oscRow,{title:'DDS 1',className:'s8-dds1'});
  const d1sw=addRow(d1.body,'s8-sw-row');
  s(d1sw,'dds1Wave','Waveform',WAVES1,{group:'DDS 1',print:'WAVEFORM',icons:['sine','saw','square','triangle','pulse','whiteNoise','',''],labels:['','','','','','','WT A','WT B']});
  s(d1sw,'dds1Range','Range',[64,32,16,8,4,2],{group:'DDS 1',print:'RANGE',labels:ranges([64,32,16,8,4,2])});
  const d1mid=addRow(d1.body,'s8-sw-row');
  s(d1mid,'superMode','Super',['off','half','on'],{group:'DDS 1',kind:'toggle',print:'SUPER',labels:['OFF','1/2','ON']});
  s(d1mid,'altA','Wave A',Array.from({length:64},(_,i)=>i),{group:'DDS 1',print:'WAVE A',labels:numbered(64)});s(d1mid,'altB','Wave B',Array.from({length:64},(_,i)=>i),{group:'DDS 1',print:'WAVE B',labels:numbered(64)});
  const d1knobs=addRow(d1.body,'s8-mini-knobs');k(d1knobs,'detune','Detune',{size:34,group:'DDS 1',print:'DETUNE'});k(d1knobs,'dds1PulseWidth','Pulse width',{size:34,group:'DDS 1',print:'PW',fmt:v=>Math.round((.02+.96*v)*100)+'%'});k(d1knobs,'pwDrift','PW drift',{size:34,group:'DDS 1',print:'PW DRIFT'});
  const d2=addPanel(oscRow,{title:'DDS 2',className:'s8-dds2'});
  const d2sw=addRow(d2.body,'s8-sw-row');
  s(d2sw,'dds2Wave','Waveform',WAVES2,{group:'DDS 2',print:'WAVEFORM',icons:['sine','saw','square','triangle','whiteNoise','pulse']});
  s(d2sw,'dds2Range','Range',[32,16,8,4,2,'LFO'],{group:'DDS 2',print:'RANGE',labels:ranges([32,16,8,4,2,'LFO'])});
  const d2mid=addRow(d2.body,'s8-sw-row');
  s(d2mid,'dds2Mode','Mode',['normal','sync','ring','sub'],{group:'DDS 2',print:'MODE',size:80,labels:['NORM','SYNC','RING','SUB']});
  s(d2mid,'subMode','Sub wave',['sine','square'],{group:'DDS 2',kind:'toggle',print:'SUB WAVE',labels:['SINE','SQR']});
  const d2knobs=addRow(d2.body,'s8-mini-knobs');k(d2knobs,'dds2Tune','Fine tune',{min:-7,max:7,step:.01,bipolar:true,size:34,group:'DDS 2',print:'TUNE',fmt:v=>Number(v).toFixed(1)});k(d2knobs,'dds2PulseWidth','Pulse width',{size:34,group:'DDS 2',print:'PW',fmt:v=>Math.round((.02+.96*v)*100)+'%'});
  const dm=addPanel(oscRow,{title:'DDS MODULATOR',className:'s8-ddsmod'});
  const dmFaders=addRow(dm.body,'s8-faders');f(dmFaders,'lfo1PitchAmount','LFO 1',{group:'DDS MODULATOR',height:70});f(dmFaders,'env1PitchAmount','ENV 1',{group:'DDS MODULATOR',height:70});f(dmFaders,'waveMod','Wave / PWM',{group:'DDS MODULATOR',height:70,print:'PWM/WAVE'});f(dmFaders,'crossMod','Cross mod',{group:'DDS MODULATOR',height:70,print:'CROSS MOD'});
  const dmSw=addRow(dm.body,'s8-sw-row');s(dmSw,'oscPitchDestination','Pitch dest',['DDS 1','1+2','DDS 2'],{group:'DDS MODULATOR',kind:'toggle',print:'PITCH TO'});s(dmSw,'waveModSource','Wave source',['Manual','LFO 1','ENV 1'],{group:'DDS MODULATOR',kind:'toggle',print:'PWM SRC',labels:['MANUAL','LFO 1','ENV 1']});
  const mx=addPanel(oscRow,{title:'MIXER',className:'s8-mixer'});
  k(mx.body,'mix','DDS 1 ↔ 2',{size:46,group:'MIXER',print:'MIX'});k(mx.body,'pan','Layer pan',{size:38,bipolar:true,group:'MIXER',print:'PAN'});

  const vcf=addPanel(shapeRow,{title:'VCF',className:'s8-vcf'});
  const vf=addRow(vcf.body,'s8-faders');
  f(vf,'hpf','HPF',{group:'VCF',height:76});f(vf,'cutoff','LPF',{group:'VCF',height:76});f(vf,'resonance','Res',{group:'VCF',height:76,print:'RES'});f(vf,'filterLfoAmount','LFO 1',{group:'VCF',height:76,print:'LFO 1'});f(vf,'filterOscAmount','DDS 2',{group:'VCF',height:76,print:'DDS 2'});
  const vs=addRow(vcf.body,'s8-sw-row');
  s(vs,'drive','Drive',['off','1','2'],{group:'VCF',kind:'toggle',print:'DRIVE',labels:['OFF','1','2']});s(vs,'keyTrack','Key track',['off','half','on'],{group:'VCF',kind:'toggle',print:'KEYTRACK',labels:['OFF','1/2','ON']});s(vs,'filterMod','Env source',['env1','both','env2'],{group:'VCF',kind:'toggle',print:'ENV SOURCE',labels:['ENV 1','1+2','ENV 2']});
  const vca=addPanel(shapeRow,{title:'VCA',className:'s8-vca'});
  s(vca.body,'velocity','Velocity (VCA)',['off','half','on'],{group:'VCA',kind:'toggle',print:'DYNAMICS',labels:['OFF','1/2','ON']});
  const envp=addPanel(shapeRow,{title:'ENVELOPES',className:'s8-env'});
  const e1=document.createElement('div');e1.className='s8-env-col';envp.body.appendChild(e1);addLabel(e1,'ENV 1','s8-env-name');
  const e1f=addRow(e1,'s8-env-faders');[['env1Attack','A'],['env1Decay','D'],['env1Sustain','S'],['env1Release','R']].forEach(([key,l])=>f(e1f,key,l,{group:'ENVELOPE 1',height:80,print:l}));
  const e1k=addRow(e1,'s8-env-extra');k(e1k,'env1AttackHold','A hold',{small:true,size:32,group:'ENVELOPE 1',print:'A HOLD'});k(e1k,'env1DecayHold','D hold',{small:true,size:32,group:'ENVELOPE 1',print:'D HOLD'});b(e1k,'env1Loop','Loop',{group:'ENVELOPE 1'});
  const e2=document.createElement('div');e2.className='s8-env-col';envp.body.appendChild(e2);addLabel(e2,'ENV 2','s8-env-name');
  const e2f=addRow(e2,'s8-env-faders');[['env2Attack','A'],['env2Decay','D'],['env2Sustain','S'],['env2Release','R']].forEach(([key,l])=>f(e2f,key,l,{group:'ENVELOPE 2',height:80,print:l}));
  const e2k=addRow(e2,'s8-env-extra');k(e2k,'env2DecayHold','D hold',{small:true,size:32,group:'ENVELOPE 2',print:'D HOLD'});
  const l1=addPanel(shapeRow,{title:'LFO 1',className:'s8-lfo1'});
  const l1sw=addRow(l1.body,'s8-sw-row');
  s(l1sw,'lfo1Wave','Waveform',LFO_SHAPES,{group:'LFO 1',print:'WAVEFORM',icons:LFO_SHAPES,size:96});
  s(l1sw,'lfo1Mode','Mode',['free','once','reset'],{group:'LFO 1',kind:'toggle',print:'MODE',labels:['FREE','ONCE','RESET']});
  const l1f=addRow(l1.body,'s8-faders');f(l1f,'lfo1Rate','Rate',{group:'LFO 1',height:64,print:'RATE'});f(l1f,'lfo1Delay','Delay',{group:'LFO 1',height:64,print:'DELAY'});f(l1f,'lrPhase','L/R phase',{group:'LFO 1',height:64,print:'L/R PHASE'});
  const l1b=addRow(l1.body,'s8-btn-row');b(l1b,'lfo1HighFreq','High freq',{group:'LFO 1',led:'amber'});b(l1b,'lfo1KeyTrack','Key track',{group:'LFO 1',led:'amber'});

  // ---- lower panel: layers, voices, effects, modulation assignment, arpeggiator and sequencer ----
  const consoleRow=addRow(p,'s8-console-row');
  const consoleTop=addRow(consoleRow,'s8-row s8-row-console');
  const part=addPanel(consoleTop,{title:'LAYER',className:'s8-part'});
  const pr=addRow(part.body,'s8-part-row');
  const upper=addButton(pr,{label:'UPPER',value:this.active===0,led:'red',group:'LAYER',onChange:()=>this.selectLayer(0)});
  const lower=addButton(pr,{label:'LOWER',value:this.active===1,led:'red',group:'LAYER',onChange:()=>this.selectLayer(1)});
  this.layerButtonsHardware=[upper,lower];this.hwControls.all.push(upper,lower);
  s(pr,'mode','Voice mode',['single','dual','split'],{global:true,group:'GLOBAL',kind:'choice',print:'KEYBOARD',labels:['SINGLE','DUAL','SPLIT']});
  b(pr,'hold','Hold',{group:'PERFORMANCE',led:'amber'});
  s(pr,'splitPoint','Split point',Array.from({length:49},(_,i)=>48+i),{global:true,group:'GLOBAL',print:'SPLIT KEY',labels:Array.from({length:49},(_,i)=>NOTE_NAMES[(48+i)%12]+(Math.floor((48+i)/12)-1))});
  const voice=addPanel(consoleTop,{title:'VOICE ASSIGN',className:'s8-voice'});
  const vr=addRow(voice.body,'s8-part-row');
  s(vr,'voiceMode','Voice assign',['solo','legato','poly1','poly2'],{group:'PERFORMANCE',kind:'choice',print:'MODE',labels:['SOLO','LEGATO','POLY 1','POLY 2']});
  s(vr,'unison','Unison',['off','half','all','octave','fifth'],{group:'PERFORMANCE',kind:'choice',print:'UNISON',labels:['OFF','HALF','ALL','OCT','5TH'],led:'amber'});
  b(vr,'binaural','Binaural',{global:true,group:'GLOBAL',led:'amber'});b(vr,'mpe','MPE',{global:true,group:'GLOBAL',led:'amber'});
  const fxp=addPanel(consoleTop,{title:'EFFECTS',className:'s8-fx'});
  const fxChorus=addRow(fxp.body,'s8-fx-row');
  s(fxChorus,'chorus','Chorus',['off','I','II','both'],{group:'EFFECTS',kind:'choice',print:'CHORUS',labels:['OFF','I','II','I+II'],led:'amber'});k(fxChorus,'chorusMix','Chorus mix',{size:40,group:'EFFECTS',print:'CHORUS MIX'});
  const fxDelay=addRow(fxp.body,'s8-fx-row');
  k(fxDelay,'delayTime','Delay time',{size:40,group:'EFFECTS',print:'TIME'});k(fxDelay,'delayFeedback','Feedback',{size:40,group:'EFFECTS',print:'FEEDBACK'});k(fxDelay,'delayMod','Modulation',{size:40,group:'EFFECTS',print:'MOD'});f(fxDelay,'delayMix','Delay mix',{group:'EFFECTS',height:52,print:'SEND'});
  b(fxDelay,'delaySync','Tempo sync',{group:'EFFECTS',led:'amber'});b(fxDelay,'delayFreeze','Freeze',{group:'EFFECTS',led:'amber'});
  const modp=addPanel(consoleTop,{title:'MODULATION',className:'s8-modassign'});
  const modAssign=addButton(modp.body,{label:'MOD ASSIGN',toggle:false,led:'red',group:'MODULATION',onChange:()=>{this.renderHardwareMatrix();this.matrixDialog.showModal();}});modAssign.el.title='Open the 8 × 8 modulation matrix';

  const seqp=addPanel(consoleRow,{title:'ARPEGGIATOR / SEQUENCER',className:'s8-seq'});
  const st=addRow(seqp.body,'s8-seq-top');
  const seqA=addRow(st,'s8-seq-group');
  this.hwSeqPageButtons=[];const pages=document.createElement('div');pages.className='s8-pages';seqA.appendChild(pages);
  ['1-16','17-32','33-48','49-64'].forEach((label,i)=>{const c=addButton(pages,{label,value:i===0,led:'amber',group:'SEQUENCER',onChange:()=>{this.seqPage=i;this.renderSeq();}});c.el.addEventListener('click',()=>{this.seqPage=i;this.renderSeq();});this.hwSeqPageButtons.push(c);});
  s(seqA,'seqLength','Length',Array.from({length:64},(_,i)=>i+1),{group:'SEQUENCER',print:'LENGTH'});
  s(seqA,'seqMode','Step mode',['step','slide','accent','rest','length'],{group:'SEQUENCER',kind:'choice',print:'TRACK',labels:['STEP','SLIDE','ACCENT','REST','LENGTH'],led:'amber'});
  k(seqA,'seqBpm','Tempo',{min:40,max:240,step:1,size:42,group:'SEQUENCER',print:'TEMPO',fmt:v=>String(Math.round(v))});k(seqA,'seqSwing','Swing',{size:36,group:'SEQUENCER',print:'SWING'});
  const play=b(seqA,'seqEnabled','Play',{group:'SEQUENCER',led:'green'});play.el.addEventListener('click',()=>this.engine.post({t:'transport',layer:this.active,play:!!this.p().seqEnabled}));
  const sd=document.createElement('div');sd.className='s8-divider';st.appendChild(sd);
  const seqB=addRow(st,'s8-seq-group');
  b(seqB,'arpEnabled','Arp on',{group:'ARPEGGIATOR',led:'green'});b(seqB,'arpHold','Hold',{group:'ARPEGGIATOR'});
  s(seqB,'arpMode','Arp mode',['up','down','upDown','random','assign'],{group:'ARPEGGIATOR',kind:'choice',print:'ARP MODE',labels:['UP','DOWN','U&D','RANDOM','ASSIGN'],led:'amber'});s(seqB,'arpDivision','Arp clock',[1,2,4,8,16],{group:'ARPEGGIATOR',print:'CLK DIV',labels:['1','2','4','8','16'],size:84});
  k(seqB,'arpRange','Octaves',{min:1,max:4,step:1,size:40,group:'ARPEGGIATOR',print:'RANGE',fmt:v=>String(Math.round(v))});k(seqB,'arpSwing','Arp swing',{size:36,group:'ARPEGGIATOR',print:'ARP SWING'});
  const seqBottom=addRow(seqp.body,'s8-seq-bottom');const steps=document.createElement('div');steps.className='s8-steps';seqBottom.appendChild(steps);this.hwSeqButtons=[];
  const stepLegend='12345678ABCDEFGH';
  for(let i=0;i<16;i++){const c=addButton(steps,{label:stepLegend[i],value:false,led:'red',group:'SEQUENCER',midiId:'SUPER8:SEQ:STEP:'+i,onChange:()=>this.toggleSeqStep(i)});this.hwSeqButtons.push(c);this.hwControls.all.push(c);}
  const seqMemory=addRow(seqBottom,'s8-seq-memory');s(seqMemory,'seqSlot','Memory slot',Array.from({length:16},(_,i)=>i),{group:'SEQUENCER',print:'SEQ SLOT',labels:Array.from({length:16},(_,i)=>String(i+1))});
  const storeSeq=addButton(seqMemory,{label:'Store sequence',toggle:false,led:'amber',group:'SEQUENCER',onChange:()=>this.storeSequence()});const loadSeq=addButton(seqMemory,{label:'Load sequence',toggle:false,led:'green',group:'SEQUENCER',onChange:()=>this.loadSequence()});this.hwControls.all.push(storeSeq,loadSeq);
  b(seqMemory,'seqRecord','Record notes',{group:'SEQUENCER',led:'red'});

  // ---- performance section (left of the keyboard) and keybed ----
  const playRow=addRow(p,'s8-play');
  const performanceBay=document.createElement('div');performanceBay.className='s8-performance-bay';playRow.appendChild(performanceBay);
  const perf=addPanel(performanceBay,{title:'PERFORMANCE',className:'s8-perf'});
  const perfRow=addRow(perf.body,'s8-perf-row');
  const left=document.createElement('div');left.className='hp-wheels s8-bender-block';perfRow.appendChild(left);
  const pad=document.createElement('div');pad.className='hp-super8-bender-pad';pad.tabIndex=0;pad.setAttribute('role','group');pad.setAttribute('aria-label','Bender X pitch, Y pressure');
  const padCross=document.createElement('i');padCross.className='hp-super8-bender-cross';const padDot=document.createElement('i');padDot.className='hp-super8-bender-dot';pad.append(padCross,padDot);
  const padCaption=document.createElement('span');padCaption.className='hp-super8-bender-caption';padCaption.textContent='PITCH  ←  X  →    ·    PRESSURE  Y';
  left.append(pad,padCaption);
  const renderBender=()=>{padDot.style.left=((this.patch.benderX+1)*50)+'%';padDot.style.top=((1-this.patch.benderY)*100)+'%';pad.setAttribute('aria-label','Bender pitch '+this.patch.benderX.toFixed(2)+', pressure '+this.patch.benderY.toFixed(2));};
  const post=()=>this.engine.post({t:'bendAxis',x:this.patch.benderX,y:this.patch.benderY});
  const updateBender=e=>{const rect=pad.getBoundingClientRect();this.patch.benderX=Math.max(-1,Math.min(1,((e.clientX-rect.left)/(rect.width||1))*2-1));this.patch.benderY=Math.max(0,Math.min(1,1-((e.clientY-rect.top)/(rect.height||1))));renderBender();post();};
  let benderPointer=null;
  pad.addEventListener('pointerdown',e=>{benderPointer=e.pointerId;pad.setPointerCapture?.(e.pointerId);updateBender(e);e.preventDefault();});
  pad.addEventListener('pointermove',e=>{if(e.pointerId===benderPointer)updateBender(e);});
  const finishBender=e=>{if(e.pointerId!==benderPointer)return;benderPointer=null;this.patch.benderX=0;this.patch.benderY=0;renderBender();post();};pad.addEventListener('pointerup',finishBender);pad.addEventListener('pointercancel',finishBender);
  pad.addEventListener('keydown',e=>{const step=e.shiftKey?.2:.05;if(e.key==='ArrowLeft')this.patch.benderX-=step;else if(e.key==='ArrowRight')this.patch.benderX+=step;else if(e.key==='ArrowUp')this.patch.benderY+=step;else if(e.key==='ArrowDown')this.patch.benderY-=step;else return;this.patch.benderX=Math.max(-1,Math.min(1,this.patch.benderX));this.patch.benderY=Math.max(0,Math.min(1,this.patch.benderY));renderBender();post();e.preventDefault();});
  this.renderHardwareBender=renderBender;renderBender();
  const bendFaders=addRow(perfRow,'s8-faders s8-bend-faders');f(bendFaders,'benderDds','Bend pitch',{group:'LFO 2',height:64,print:'BEND DDS'});f(bendFaders,'benderVcf','Bend VCF',{group:'LFO 2',height:64,print:'BEND VCF'});
  const perfKnobs=addRow(perfRow,'s8-perf-controls');
  this.hwOctave=addS8Octave(perfKnobs,{label:'OCTAVE',onStep:dir=>{const t=Math.max(-24,Math.min(24,Math.round(this.p().transpose/12)*12+dir*12));this.set('transpose',t);transposeKnob.setValue(t);this.syncOctave();show('Transpose')((t>0?'+':'')+t);}});
  f(perfKnobs,'portamento','Portamento',{group:'PERFORMANCE',height:64,print:'PORTAMENTO'});
  const transposeKnob=k(perfKnobs,'transpose','Transpose',{min:-24,max:24,step:1,size:36,bipolar:true,group:'PERFORMANCE',print:'TRANSPOSE',fmt:v=>(v>0?'+':'')+Math.round(v),after:()=>this.syncOctave()});k(perfKnobs,'bendRange','Bend range',{min:1,max:12,step:1,size:34,group:'PERFORMANCE',print:'BEND RANGE',fmt:v=>String(Math.round(v))});
  this.syncOctave=()=>{const t=Math.round(this.p().transpose);this.hwOctave.setLevel(t%12===0?t/12:99);};
  const l2=addPanel(performanceBay,{title:'LFO 2',className:'s8-lfo2'});
  const l2sw=addRow(l2.body,'s8-sw-row');
  s(l2sw,'lfo2Wave','Waveform',LFO_SHAPES,{group:'LFO 2',print:'WAVEFORM',icons:LFO_SHAPES,size:96});s(l2sw,'lfo2Mode','Trigger',['trig','atTrig','onAtBend'],{group:'LFO 2',kind:'toggle',print:'TRIGGER',labels:['TRIG','AT+TRIG','ON']});
  const l2faders=addRow(l2.body,'s8-faders');
  [['lfo2Rate','Rate','RATE'],['lfo2Delay','Delay','DELAY'],['lfo2RateAmount','Rate mod','RATE MOD'],['lfo2Dds','To DDS','DDS'],['lfo2Vcf','To VCF','VCF'],['lfo2Vca','To VCA','VCA']].forEach(([key,l,pr2])=>f(l2faders,key,l,{group:'LFO 2',height:64,print:pr2}));
  this.hwKeyboard=addKeyboard(playRow,{firstNote:36,count:61,keyColor:'silver',onNoteOn:(n,v)=>this.perf.noteOn(n,v,'ui'),onNoteOff:n=>this.perf.noteOff(n,'ui'),onAftertouch:(n,v)=>this.engine.post({t:'polyAt',note:n,value:v,channel:1})});
  const keyArea=document.createElement('div');keyArea.className='s8-key-area';keyArea.appendChild(this.hwKeyboard.el);playRow.appendChild(keyArea);

  // ---- Overture tray: readout, memory and tools (not part of the hardware) ----
  const tray=document.createElement('div');tray.className='s8-tray';hw.stage.appendChild(tray);
  tray.appendChild(this.hwDisplay.el);
  const footer=document.createElement('div');footer.className='hp-footer hp-super8-hardware-footer';tray.appendChild(footer);
  this.hwPresets=document.createElement('select');this.hwPresets.setAttribute('aria-label','Performance');footer.appendChild(this.hwPresets);
  this.hwPresets.addEventListener('change',()=>this.presets.load(this.hwPresets.value));
  const action=(label,fn)=>{const a=document.createElement('button');a.type='button';a.className='hp-action';a.textContent=label;a.addEventListener('click',fn);footer.appendChild(a);return a;};
  action('Save performance',()=>{const name=prompt('Name this performance','My Super 8 Performance');if(name===null)return;try{const item=this.store.save(name,clone(this.patch));this.refreshHardwarePresetList('u:'+item.id);this.displayHardwarePreset(item.name);}catch(e){alert(e.message);}});
  createCommunityShareButton(footer,{instrumentId:'udo-super-8',className:'hp-action',getData:()=>validate(clone(this.patch)),getAudioOutput: () => this.engine.output,
       getTitle:()=> 'UDO Super 8 performance'});
  action('Save layer',()=>{const name=prompt('Name this layer patch','My Layer Patch');if(name===null)return;try{const item=this.layerStores[this.active].save(name,clone(this.p()));this.refreshHardwareLayerList(item.id);}catch(e){alert(e.message);}});
  this.hwLayerPresets=document.createElement('select');this.hwLayerPresets.setAttribute('aria-label','Layer patch');footer.appendChild(this.hwLayerPresets);
  this.hwLayerPresets.addEventListener('change',()=>{const item=this.layerStores[this.active].get(this.hwLayerPresets.value);if(item){this.patch.layers[this.active]=cleanLayer(item.data);this.refresh();}});
  action('Mod matrix',()=>{this.renderHardwareMatrix();this.matrixDialog.showModal();});
  const waveLabel=document.createElement('label');waveLabel.className='hp-action hp-super8-wave-import';waveLabel.textContent='Load waves';
  const waveInput=document.createElement('input');waveInput.type='file';waveInput.multiple=true;waveInput.accept='.wav,audio/wav';waveLabel.appendChild(waveInput);footer.appendChild(waveLabel);
  waveInput.addEventListener('change',async()=>{try{if(!this.engine.ctx)throw new Error('Power on audio first.');const waves=[];for(const file of [...(waveInput.files||[])].slice(0,64)){const decoded=await this.engine.ctx.decodeAudioData(await file.arrayBuffer());const data=decoded.getChannelData(0);if(data.length<64||data.length>65536)throw new Error(file.name+' is not a supported single-cycle file.');const size=2048,down=Array.from({length:size},(_,i)=>{const pos=i*data.length/size,index=Math.floor(pos),frac=pos-index;return data[index]*(1-frac)+data[(index+1)%data.length]*frac;});waves.push(down);}if(waves.length){const p=this.p();p.userWaves=Array.from({length:64},(_,i)=>waves[i]??p.userWaves?.[i]??null);this.postPatch();this.display.flash(waves.length+' WAVES IMPORTED · SAVED WITH LAYER');}}catch(error){this.display.flash('Wave import failed');alert(error.message);}});
  this.refreshHardwarePresetList=(selected='f:0')=>{this.hwPresets.replaceChildren();FACTORY.forEach((item,i)=>{const o=document.createElement('option');o.value='f:'+i;o.textContent=String(i+1)+' · '+item.name;this.hwPresets.appendChild(o);});this.store.items.forEach(item=>{const o=document.createElement('option');o.value='u:'+item.id;o.textContent='User · '+item.name;this.hwPresets.appendChild(o);});this.hwPresets.value=selected;};this.hwPresets.dataset.overturePresetSelector='true';
   this.hwPresets.getCommunityPresetSelection=()=>{
    const value=this.hwPresets.value;
    if(value.startsWith('f:')){const index=Number(value.slice(2)),item=FACTORY[index];return item?{kind:'factory',index,value,name:item.name}:null;}
    const item=this.store.get(value.slice(2));return item?{kind:'user',id:item.id,value,name:item.name}:null;
   };
   this.hwPresets.restoreCommunityPresetSelection=selection=>{
    let index=Number.isInteger(selection.index)?selection.index:-1;
    if(index<0||index>=FACTORY.length||(selection.name&&FACTORY[index]?.name!==selection.name))index=FACTORY.findIndex(item=>item.name===selection.name);
    if(index<0)return false;
    this.hwPresets.value='f:'+index;return true;
   };
  this.refreshHardwareLayerList=selected=>{this.hwLayerPresets.replaceChildren();const first=document.createElement('option');first.value='';first.textContent='Layer patches…';this.hwLayerPresets.appendChild(first);this.layerStores[this.active].items.forEach(item=>{const o=document.createElement('option');o.value=item.id;o.textContent='Layer · '+item.name;this.hwLayerPresets.appendChild(o);});this.hwLayerPresets.value=selected||'';};
  this.displayHardwarePreset=name=>{this.hwDisplay.set(name.toUpperCase(),'SUPER 8 · PERFORMANCE');hw.program.textContent='SUPER 8 · '+name;};

  // ---- Super 8 modulation matrix dialog ----
  this.matrixDialog=document.createElement('dialog');this.matrixDialog.className='hp-dialog hp-super8-matrix-dialog';
  this.matrixDialog.innerHTML='<form method="dialog" class="s8-matrix-form">'
   +'<header class="s8-matrix-header"><div class="s8-matrix-heading"><span class="s8-matrix-eyebrow">MODULATION ROUTING · 8 × 8</span><strong>MODULATION MATRIX</strong></div>'
   +'<div class="s8-matrix-header-meta"><span class="s8-matrix-layer">UPPER LAYER</span><button type="submit" aria-label="Close modulation matrix">×</button></div></header>'
   +'<div class="s8-matrix-intro"><p>Select one source (1–8), then one destination (A–H). Adjust that route with the shared MOD AMOUNT encoder.</p>'
   +'<div class="s8-matrix-legend" aria-label="Modulation depth legend"><span class="is-positive"><i></i>POSITIVE</span><span class="is-negative"><i></i>NEGATIVE</span><span class="is-off"><i></i>NO AMOUNT</span></div></div>'
   +'<section class="s8-matrix-editor" aria-label="Selected modulation route">'
   +'<div class="s8-matrix-route-readout"><span class="s8-matrix-route-caption">SELECTED ROUTE</span><strong class="s8-matrix-route-label">1 · DDS 2 → A · LFO 1 RATE</strong><small class="s8-matrix-route-state">NO MODULATION AMOUNT</small></div>'
   +'<div class="s8-matrix-amount-control"></div>'
   +'<div class="s8-matrix-clear-actions"><button type="button" data-clear="route">CLEAR ROUTE</button><button type="button" data-clear="source">CLEAR SOURCE</button><button type="button" data-clear="destination">CLEAR DESTINATION</button><button type="button" data-clear="all">CLEAR ALL</button></div>'
   +'</section>'
   +'<div class="s8-matrix-scroll"><div class="hp-super8-matrix-grid"></div></div>'
   +'<footer class="s8-matrix-help"><span><b>1–8</b> Select a modulation source.</span><span><b>A–H</b> Select a destination.</span><span><b>MOD AMOUNT</b> Set a continuous depth from −100% to +100%.</span></footer>'
   +'</form>';
  const hardwareGrid=this.matrixDialog.querySelector('.hp-super8-matrix-grid');
  this.matrixLayerLabel=this.matrixDialog.querySelector('.s8-matrix-layer');
  this.matrixRouteLabel=this.matrixDialog.querySelector('.s8-matrix-route-label');
  this.matrixRouteState=this.matrixDialog.querySelector('.s8-matrix-route-state');
  this.selectedMatrixSource=0;this.selectedMatrixDestination=0;
  this.hwMatrixSourceButtons=[];this.hwMatrixDestinationButtons=[];this.hwMatrixCells=[];
  const matrixCorner=document.createElement('span');matrixCorner.className='hp-super8-matrix-corner';matrixCorner.textContent='SOURCE ↓ / DESTINATION →';hardwareGrid.appendChild(matrixCorner);
  DEST_NAMES.forEach((name,d)=>{
   const button=document.createElement('button');button.type='button';button.className='hp-super8-matrix-head s8-matrix-destination';
   const letter=document.createElement('b');letter.textContent=String.fromCharCode(65+d);button.appendChild(letter);
   const label=document.createElement('span');label.textContent=name;button.appendChild(label);
   button.title='Select destination '+String.fromCharCode(65+d)+': '+name;
   button.addEventListener('click',()=>{this.selectedMatrixDestination=d;this.renderHardwareMatrix();});
   this.hwMatrixDestinationButtons.push(button);hardwareGrid.appendChild(button);
  });
  SOURCE_NAMES.forEach((name,sIdx)=>{
   const sourceButton=document.createElement('button');sourceButton.type='button';sourceButton.className='hp-super8-matrix-source s8-matrix-source';
   const number=document.createElement('b');number.textContent=String(sIdx+1);sourceButton.appendChild(number);
   const label=document.createElement('span');label.textContent=name;sourceButton.appendChild(label);
   sourceButton.title='Select source '+String(sIdx+1)+': '+name;
   sourceButton.addEventListener('click',()=>{this.selectedMatrixSource=sIdx;this.renderHardwareMatrix();});
   this.hwMatrixSourceButtons.push(sourceButton);hardwareGrid.appendChild(sourceButton);
   for(let d=0;d<8;d++){
    const index=sIdx*8+d,cell=document.createElement('span');cell.className='s8-matrix-cell';cell.title=name+' → '+DEST_NAMES[d];
    this.hwMatrixCells.push({cell,index,source:sIdx,destination:d});hardwareGrid.appendChild(cell);
   }
  });
  document.body.appendChild(this.matrixDialog);
  const amountHost=this.matrixDialog.querySelector('.s8-matrix-amount-control');
  this.hwMatrixAmountControl=addS8Knob(amountHost,{
   label:'Mod amount',print:'MOD AMOUNT',min:-1,max:1,value:0,step:.01,size:68,bipolar:true,
   formatValue:v=>(v>0?'+':'')+Math.round(v*100)+'%',
   onChange:value=>{
    const amount=Math.max(-1,Math.min(1,Number(value)||0)),index=this.selectedMatrixSource*8+this.selectedMatrixDestination;
    this.p().modMatrix[index]=Math.abs(amount)<.0005?0:amount;
    this.engine.post({t:'param',layer:this.active,key:'modMatrix',value:this.p().modMatrix});
    this.renderHardwareMatrix();
   }
  });
  const clearMatrix=(scope)=>{
   const values=this.p().modMatrix;
   if(scope==='route')values[this.selectedMatrixSource*8+this.selectedMatrixDestination]=0;
   else if(scope==='source')for(let d=0;d<8;d++)values[this.selectedMatrixSource*8+d]=0;
   else if(scope==='destination')for(let s=0;s<8;s++)values[s*8+this.selectedMatrixDestination]=0;
   else values.fill(0);
   this.engine.post({t:'param',layer:this.active,key:'modMatrix',value:values});
   this.renderHardwareMatrix();
  };
  this.matrixDialog.querySelectorAll('[data-clear]').forEach(button=>button.addEventListener('click',()=>clearMatrix(button.dataset.clear)));
  this.renderHardwareMatrix=()=>{
   const source=this.selectedMatrixSource,destination=this.selectedMatrixDestination,selectedIndex=source*8+destination;
   const amount=Math.max(-1,Math.min(1,Number(this.p().modMatrix[selectedIndex])||0));
   this.matrixLayerLabel.textContent=this.active===0?'UPPER LAYER':'LOWER LAYER';
   this.matrixRouteLabel.textContent=(source+1)+' · '+SOURCE_NAMES[source]+' → '+String.fromCharCode(65+destination)+' · '+DEST_NAMES[destination];
   this.matrixRouteState.textContent=amount===0?'NO MODULATION AMOUNT · TURN THE ENCODER TO ASSIGN':(amount>0?'POSITIVE MODULATION · ':'NEGATIVE MODULATION · ')+Math.round(Math.abs(amount)*100)+'%';
   this.hwMatrixAmountControl.setValue(amount,true);
   this.hwMatrixSourceButtons.forEach((button,i)=>{
    const selected=i===source;button.classList.toggle('is-selected',selected);button.setAttribute('aria-pressed',String(selected));
    const hasRoutes=this.p().modMatrix.slice(i*8,i*8+8).some(value=>Math.abs(Number(value)||0)>.0005);
    button.classList.toggle('has-routes',hasRoutes);
   });
   this.hwMatrixDestinationButtons.forEach((button,i)=>{
    const selected=i===destination;button.classList.toggle('is-selected',selected);button.setAttribute('aria-pressed',String(selected));
    const hasRoutes=Array.from({length:8},(_,s)=>this.p().modMatrix[s*8+i]).some(value=>Math.abs(Number(value)||0)>.0005);
    button.classList.toggle('has-routes',hasRoutes);
   });
   this.hwMatrixCells.forEach(({cell,index,source:s,destination:d})=>{
    const value=Math.max(-1,Math.min(1,Number(this.p().modMatrix[index])||0)),active=Math.abs(value)>.0005;
    cell.dataset.polarity=value>0?'positive':value<0?'negative':'off';
    cell.classList.toggle('is-active',active);cell.classList.toggle('is-selected',index===selectedIndex);
    cell.textContent=active?(value>0?'+':'−')+Math.round(Math.abs(value)*100)+'%':'—';
    cell.title=SOURCE_NAMES[s]+' → '+DEST_NAMES[d]+': '+(value===0?'no modulation amount':(value>0?'+':'')+Math.round(value*100)+'%');
   });
  };
  this.syncHardware=()=>{
   this.hwControls.knobs.forEach(({key,control,global})=>control.setValue(global?this.patch[key]:this.p()[key],true));
   this.hwControls.faders.forEach(({key,control})=>control.setValue(this.p()[key],true));
   this.hwControls.buttons.forEach(({key,control,global})=>{const o=global?this.patch:this.p();if(key in o)control.setValue(o[key],true);});
   this.hwControls.selects.forEach(({key,control,global})=>{const o=global?this.patch:this.p();if(key in o)control.setValue(o[key]);});
   this.renderHardwareBender();this.syncOctave?.();
   this.layerButtonsHardware.forEach((c,i)=>c.setValue(i===this.active,true));
   this.refreshHardwareLayerList();this.renderSeq();this.renderHardwareMatrix();
  };
  this.hwControls.all.push({el:pad,_oiMidi:{id:'SUPER8:G:benderX',label:'Bender X · Pitch',group:'PERFORMANCE',get:()=>((this.patch.benderX+1)/2),set:v=>{this.patch.benderX=v*2-1;renderBender();post();}}});
  this.hwControls.all.push({el:pad,_oiMidi:{id:'SUPER8:G:benderY',label:'Bender Y · Modulation',group:'PERFORMANCE',get:()=>this.patch.benderY,set:v=>{this.patch.benderY=Math.max(0,Math.min(1,v));renderBender();post();}}});
  this.refreshHardwarePresetList('f:0');this.syncHardware();
  if(!this._hardwareMidiCleanup)this._hardwareMidiCleanup=registerMidiTargetProvider(()=>this.hwControls.all.map(control=>{const m=control.el?._oiMidi||control._oiMidi;if(!m)return null;return {id:m.id,label:m.label,group:m.group||'SUPER 8',get:m.get,set:m.set,el:control.el||null};}).filter(Boolean));
 }
}
new Super8App();
