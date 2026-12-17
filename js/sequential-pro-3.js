import { WorkletEngine } from './shared/workletEngine.js';
import { PresetStore } from './shared/presetStore.js';
import { performance, power } from './shared/panel.js';
import { registerMidiTargetProvider } from './shared/midiMap.js';
import { createHardwareSurface,addPanel,addRow,addLabel,addFader,addButton,addSlider,addKeyboard,addWheel } from './shared/hardwarePanel.js';
import { addPro3Knob,addPro3Stepper,addPro3Encoder,addPro3Choice,addPro3Touch,addPro3Oled } from './shared/pro3Panel.js';
import { PRO3_PRESETS } from './data/pro3Presets.js';
import { quantizePro3Step, recordPro3Note } from './shared/pro3Sequencer.js';
import { consumeCommunityInstrumentPreset, createCommunityShareButton, clearCommunitySource } from './shared/communityPreset.js';

const NOTES=Array.from({length:37},(_,i)=>{const n=36+i;return ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][n%12]+(Math.floor(n/12)-1);});
const clone=v=>JSON.parse(JSON.stringify(v));
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,Number(v)||0));
const BASE={
 mode:'mono',osc1Wave:'saw',osc1Octave:0,osc1Tune:0,osc1Shape:.5,osc1Level:.78,osc1Glide:.04,osc1Slop:.08,osc1Sync:false,
 osc2Wave:'pulse',osc2Octave:0,osc2Tune:0,osc2Shape:.5,osc2Level:.55,osc2Glide:.04,osc2Slop:.08,osc2Sync:false,
 osc3Wave:'wavetable',osc3Octave:0,osc3Tune:0,osc3Shape:.35,osc3ShapeMod:.25,osc3Level:.45,osc3Glide:.02,osc3Slop:.02,
 noiseLevel:0,externalLevel:0,filterType:'prophet6',filterCutoff:.68,resonance:.16,filterState:0,filterBp:false,filterKeyTrack:.35,filterEnvAmount:.38,filterDrive:.08,distortion:.08,
 filterDelay:0,filterAttack:.03,filterDecay:.28,filterSustain:.45,filterRelease:.25,filterLoop:false,
 ampDelay:0,ampAttack:.015,ampDecay:.24,ampSustain:.8,ampRelease:.22,ampLoop:false,
 aux1Delay:0,aux1Attack:.02,aux1Decay:.28,aux1Sustain:0,aux1Release:.2,aux1Loop:false,
 aux2Delay:0,aux2Attack:.02,aux2Decay:.28,aux2Sustain:0,aux2Release:.2,aux2Loop:false,
 lfo1Rate:.18,lfo1Amount:.35,lfo1Wave:'triangle',lfo1Phase:0,lfo1Slew:0,lfo1Sync:false,
 lfo2Rate:.08,lfo2Amount:0,lfo2Wave:'saw',lfo2Phase:0,lfo2Slew:0,lfo2Sync:false,
 lfo3Rate:.12,lfo3Amount:0,lfo3Wave:'sampleHold',lfo3Phase:0,lfo3Slew:0,lfo3Sync:false,
 bpm:120,glide:0,hold:false,mod:0,bend:0,aftertouch:0,touch:0,volume:.72,userWavetable:null,
 fx1Type:'stereoDelay',fx1Mix:.18,fx1Time:.28,fx1Feedback:.28,fx1Tone:.55,
 fx2Type:'superPlate',fx2Mix:.16,fx2Time:.42,fx2Feedback:.25,fx2Tone:.6,
 feedbackAmount:0,feedbackTune:24,feedbackGrunge:false,
 arpEnabled:false,arpMode:'up',arpDivision:4,arpRange:1,arpSwing:0,arpLatch:false,
 seqEnabled:false,seqMode:'forward',seqLength:16,seqSwing:0,seqGate:.72,
 seqTracks:Array.from({length:16},()=>Array(64).fill(null)),
 seqDestinations:Array.from({length:16},(_,i)=>i===0?'note':i===1?'osc1Shape':i===2?'filterCutoff':'none'),
 seqPhrase:'A',seqLinked:false,seqTrack:0,seqDestination:'note',seqRecord:false,
 modRoutes:Array.from({length:32},()=>({source:'LFO 1',destination:'filterCutoff',amount:0})),morph:0
};
function clean(data){
 const p={...BASE,...data};
 if(Number(p.feedbackTune)<=1)p.feedbackTune=Number(p.feedbackTune||0)*48;
 p.seqTracks=Array.from({length:16},(_,i)=>Array.from({length:64},(_,j)=>data.seqTracks?.[i]?.[j]??null));
 p.seqDestinations=Array.from({length:16},(_,i)=>data.seqDestinations?.[i]||BASE.seqDestinations[i]);
 p.modRoutes=Array.from({length:32},(_,i)=>{const r=data.modRoutes?.[i]||BASE.modRoutes[i];return {source:r.source||'LFO 1',destination:r.destination||'filterCutoff',amount:clamp(r.amount,-1,1)};});
 const table=Array.isArray(data.userWavetable)&&data.userWavetable.length>=64&&data.userWavetable.length<=65536?data.userWavetable:null;
 p.userWavetable=table?table.map(sample=>Number.isFinite(Number(sample))?Number(sample):0):null;
 return p;
}
const FACTORY=PRO3_PRESETS.map(x=>({name:x.name,data:clean(x.data)}));
const SOURCES=['LFO 1','LFO 2','LFO 3','Filter Env','Amp Env','Aux Env 1','Aux Env 2','Mod Wheel','Aftertouch','Touch Slider','Velocity','Key Number','Sequencer'];
const DESTS=['osc1Pitch','osc2Pitch','osc3Pitch','osc1Shape','osc2Shape','osc3Shape','osc3ShapeMod','filterCutoff','resonance','filterState','ampLevel','fx1Mix','fx2Mix','feedbackAmount','lfo1Rate','lfo2Rate','lfo3Rate','none'];
const SEQ_DESTS=['note','none','osc1Pitch','osc2Pitch','osc3Pitch','osc1Shape','osc2Shape','osc3ShapeMod','filterCutoff','resonance','fx1Mix','fx2Mix','feedbackAmount'];
const FX_TYPES=['off','stereoDelay','bbdDelay','chorus','flanger','phaser','ringMod','rotary','digitalDistortion','highPass','superPlate'];
const FX_LABELS=['Off','Stereo delay','BBD delay','Chorus','Flanger','Phaser','Ring mod','Rotary','Digital dist.','High-pass','Plate reverb'];
const OCTAVES=[-2,-1,0,1,2];
const BANK_SIZE=9;
const SEQ_DEST_LABELS={note:'Note',none:'Off',osc1Pitch:'Osc 1 pitch',osc2Pitch:'Osc 2 pitch',osc3Pitch:'Osc 3 pitch',osc1Shape:'Osc 1 shape',osc2Shape:'Osc 2 shape',osc3ShapeMod:'Osc 3 morph',filterCutoff:'Cutoff',resonance:'Resonance',fx1Mix:'FX 1 mix',fx2Mix:'FX 2 mix',feedbackAmount:'Feedback'};
const ARP_MODE_LABELS={up:'Up',down:'Down',upDown:'Up/Down',random:'Random',assign:'Assign'};
const SEQ_MODE_LABELS={forward:'Forward',reverse:'Reverse',forwardReverse:'Fwd/Rev',random:'Random'};
const WAVE_GLYPHS={saw:'saw',triangle:'triangle',pulse:'pulse',sine:'sine',superSaw:'superSaw',wavetable:'wavetable'};
const fmt2=v=>Number(v).toFixed(2);


class Pro3App{
 constructor(){
  this.engine=new WorkletEngine(new URL('./engine/Pro3Processor.js?v=20261217-user-wavetable-r2',import.meta.url).href,'pro3-processor');
  this.patch=clean(BASE);this.store=new PresetStore({key:'overture.sequential-pro-3.programs',version:1,validate:clean});
  // Queue the real synth state before any UI construction. If a visual control
  // throws during startup, the power overlay can still start a playable engine.
  this.engine.post({t:'patch',patch:this.patch});
  this.activateAudio=power('pro3-power',()=>this.engine.start(),()=>{
   this.engine.post({t:'patch',patch:this.patch});
   this.hwPower?.setValue(true,true);
   this.perf?.flushPending();
   this.hwDisplay?.set('PRO 3 READY','OVERTURE PROGRAM · AUDIO ACTIVE');
  },error=>{
   this.hwPower?.setValue(false,true);
   this.hwDisplay?.set('AUDIO START FAILED',String(error?.message||error||'Unknown audio error').slice(0,58));
  });
  this.engine.onProcessorError=error=>this.hwDisplay?.set('AUDIO PROCESSOR ERROR',String(error?.message||error).slice(0,58));
  this.ui={};this.seqPage=0;
   this.hwControls={knobs:[],faders:[],buttons:[],selects:[],all:[]};
   this.buildHardwarePanel();
   // Keep computer-keyboard and MIDI input plumbing off-screen; the visible
   // hardware keybed is the only keyboard rendered for this instrument.
   this.midiHost=document.createElement('div');
   this.midiHost.setAttribute('aria-hidden','true');
   this.midiHost.style.cssText='position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
   document.body.appendChild(this.midiHost);
   this.shell=this.midiHost;
   this.presets={load:id=>this.loadProgram(id)};
   this.buildPerformance();
   this.presets.load('f:0');
  this.engine.post({t:'patch',patch:this.patch});
  const community=consumeCommunityInstrumentPreset('sequential-pro-3',clean);
  if(community){this.patch=community.data;this.refresh();this.displayHardwarePreset(community.title);this.refreshHardwarePresetList(this.hwPresets?.value||'f:0');}
 }
 set(k,v){
  this.patch[k]=v;
  this.engine.post({t:'param',key:k,value:v});
  if(k==='seqRecord')this.updateSequencerRecording(!!v);
  if(k==='seqEnabled'&&!v&&this.patch.seqRecord){
   this.patch.seqRecord=false;
   this.engine.post({t:'param',key:'seqRecord',value:false});
   this.hwRecord?.setValue(false,true);
   this.updateSequencerRecording(false);
  }
  if(k==='mode'){
   if(v!=='paraphonic'&&(Number(this.patch.seqTrack)||0)>0&&this.patch.seqRecord)this.set('seqRecord',false);
   this.updateOledStatus?.();
  }
 }
 updateSequencerRecording(armed){
  if(!armed){
   this.seqRecordStartedAt=null;
   this.hwDisplay?.set('SEQUENCER READY','RECORDING OFF');
   return;
  }
  const context=this.engine.ctx;
  if(!this.engine.started||!context||context.state!=='running'){
   this.patch.seqRecord=false;
   this.seqRecordStartedAt=null;
   this.engine.post({t:'param',key:'seqRecord',value:false});
   this.hwRecord?.setValue(false,true);
   this.hwDisplay?.set('POWER ON TO RECORD','START AUDIO BEFORE RECORDING');
   return;
  }
  const track=Math.round(Number(this.patch.seqTrack)||0);
  if(track<0||track>2){
   this.patch.seqRecord=false;
   this.seqRecordStartedAt=null;
   this.engine.post({t:'param',key:'seqRecord',value:false});
   this.hwRecord?.setValue(false,true);
   this.hwDisplay?.set('SELECT NOTE TRACK','TRACKS 1-3 RECORD NOTES');
   return;
  }
  if(track>0&&this.patch.mode!=='paraphonic'){
   this.patch.seqRecord=false;
   this.seqRecordStartedAt=null;
   this.engine.post({t:'param',key:'seqRecord',value:false});
   this.hwRecord?.setValue(false,true);
   this.hwDisplay?.set('PARAPHONIC MODE REQUIRED','TRACKS 2-3 NEED PARAPHONIC');
   return;
  }
  if(!this.patch.seqEnabled){
   this.patch.seqEnabled=true;
   this.engine.post({t:'param',key:'seqEnabled',value:true});
   this.hwSeqPlay?.setValue(true,true);
   this.seqTransportStartedAt=context.currentTime;
   this.engine.post({t:'transport',play:true});
  }else if(!Number.isFinite(this.seqTransportStartedAt)){
   this.seqTransportStartedAt=context.currentTime;
   this.engine.post({t:'transport',play:true});
  }
  this.seqRecordStartedAt=this.seqTransportStartedAt;
  this.hwDisplay?.set('RECORD ARMED','TRACK '+(track+1)+' · PLAY TO CAPTURE');
 }
 recordSequencerNote(note){
  if(!this.patch.seqRecord||!this.engine.started||!this.engine.ctx)return false;
  const context=this.engine.ctx;
  if(context.state!=='running'||!Number.isFinite(this.seqRecordStartedAt)||!Number.isFinite(context.currentTime))return false;
  const track=Math.round(Number(this.patch.seqTrack)||0);
  if(track<0||track>2||(track>0&&this.patch.mode!=='paraphonic'))return false;
  const step=quantizePro3Step(context.currentTime-this.seqRecordStartedAt,{
   tempo:this.patch.bpm,
   swing:this.patch.seqSwing,
   length:this.patch.seqLength,
   mode:this.patch.seqMode
  });
  if(!recordPro3Note(this.patch.seqTracks,track,step,note))return false;
  this.postSequence();
  if(this.seqPage===Math.floor(step/16))this.renderSteps();
  this.hwDisplay?.peek('NOTE RECORDED','TRACK '+(track+1)+' · STEP '+(step+1));
  return true;
 }
 postPatch(){this.engine.post({t:'patch',patch:this.patch});}
 loadProgram(id){
  const key=String(id||'f:0');let item=null;
  if(key.startsWith('f:'))item=FACTORY[Number(key.slice(2))];else if(key.startsWith('u:'))item=this.store.get(key.slice(2));
  if(!item)return;
  this.patch=clean(clone(item.data));this.refresh();
  this.displayHardwarePreset(item.name);this.refreshHardwarePresetList(key);
 }
 programIds(){return [...FACTORY.map((_,i)=>'f:'+i),...this.store.items.map(item=>'u:'+item.id)];}
 stepProgram(d){
  const ids=this.programIds(),cur=Math.max(0,ids.indexOf(this.hwPresets.value));
  clearCommunitySource();this.presets.load(ids[(cur+d+ids.length)%ids.length]);
 }
 stepBank(d){
  const ids=this.programIds(),cur=Math.max(0,ids.indexOf(this.hwPresets.value)),banks=Math.max(1,Math.ceil(ids.length/BANK_SIZE));
  const next=(Math.floor(cur/BANK_SIZE)+d+banks)%banks;
  clearCommunitySource();this.presets.load(ids[Math.min(next*BANK_SIZE+cur%BANK_SIZE,ids.length-1)]);
 }
 updateOledStatus(){
  if(!this.hwDisplay||!this.hwPresets)return;
  const ids=this.programIds(),i=Math.max(0,ids.indexOf(this.hwPresets.value)),user=String(ids[i]||'').startsWith('u:');
  this.hwDisplay.setStatus('BANK '+(Math.floor(i/BANK_SIZE)+1)+'   PGM '+(i%BANK_SIZE+1)+(user?'   USER':''),this.patch.mode==='paraphonic'?'PARAPHONIC':'MONO');
 }
 saveProgram(){
  const name=prompt('Name this Pro 3 program','My Pro 3 Program');if(name===null)return;
  try{const item=this.store.save(name,clone(this.patch));this.refreshHardwarePresetList('u:'+item.id);this.hwDisplay.set(item.name.toUpperCase(),'USER PROGRAM SAVED');}catch(e){alert(e.message);}
 }
 postSequence(){this.engine.post({t:'sequence',tracks:this.patch.seqTracks,destinations:this.patch.seqDestinations,length:Number(this.patch.seqLength)||16});}
 toggleStep(i){
  const track=Number(this.patch.seqTrack)||0,step=this.seqPage*16+i,arr=this.patch.seqTracks[track];
  if(track<3)arr[step]=arr[step]===null?48+((i%8)*2)+track*7:null;else arr[step]=arr[step]===null?.7:null;
  this.postSequence();this.renderSteps();
 }
 renderSteps(){
  const track=Number(this.patch.seqTrack)||0,offset=this.seqPage*16;
  this.hwSteps?.forEach((c,i)=>{const v=this.patch.seqTracks[track]?.[offset+i];c.setValue(v!==null&&v!==undefined,true);});
  if(this.hwDest){this.hwDest.setValue(this.patch.seqDestinations[track]||'none');this.hwDest.setDisabled(track<3);}
 }
 applyMorph(t){
  if(!this.morphA||!this.morphB)return;
  const out=clone(this.morphA);
  Object.keys(out).forEach(k=>{const a=this.morphA[k],b=this.morphB[k];if(typeof a==='number'&&typeof b==='number')out[k]=a+(b-a)*t;else if(t>=.5)out[k]=b;});
  out.seqTracks=this.morphA.seqTracks;out.modRoutes=this.morphA.modRoutes;out.morph=t;
  this.patch=clean(out);this.postPatch();this.syncHardware();
 }
 buildPerformance(){
  this.perf=performance(this.shell,{notes:NOTES,octaves:3,startOctave:2,wheels:false,started:()=>this.engine.started,midiStatusEl:this.midi,extraComputerKeys:{']':18,'\\':20},handlers:{
   noteOn:(n,v)=>{this.hwKeyboard?.setActive(n,true);this.recordSequencerNote(n);this.engine.noteOn(n,v);},noteOff:n=>{this.hwKeyboard?.setActive(n,false);this.engine.noteOff(n);},bend:v=>this.engine.setPitchBend(v),mod:v=>this.engine.setModWheel(v),
   aftertouch:v=>this.engine.setAftertouch(v),sustain:d=>this.engine.setSustain(d),allOff:()=>this.engine.allNotesOff(),
   program:p=>this.presets.load('f:'+(p%FACTORY.length)),clock:()=>this.engine.post({t:'clock'}),start:()=>{this.patch.seqEnabled=true;this.hwSeqPlay?.setValue(true,true);this.engine.post({t:'param',key:'seqEnabled',value:true});this.seqTransportStartedAt=this.engine.ctx?.currentTime??null;this.engine.post({t:'transport',play:true});},continue:()=>{this.patch.seqEnabled=true;this.hwSeqPlay?.setValue(true,true);this.engine.post({t:'param',key:'seqEnabled',value:true});this.seqTransportStartedAt=this.engine.ctx?.currentTime??null;this.engine.post({t:'transport',play:true});},stop:()=>{this.seqTransportStartedAt=null;this.engine.post({t:'transport',play:false});if(this.patch.seqRecord)this.set('seqRecord',false);this.patch.seqEnabled=false;this.hwSeqPlay?.setValue(false,true);this.engine.post({t:'param',key:'seqEnabled',value:false});},cc:(cc,v)=>{if(cc===7){this.set('volume',v/127);this.syncHardware();}if(cc===74){this.set('filterCutoff',v/127);this.syncHardware();}}
  }});
 }
 refresh(){this.postPatch();this.syncHardware();}

 buildHardwarePanel(){
  const root=document.getElementById('pro3-root');
  const hw=createHardwareSurface(root,{id:'sequential-pro-3',skin:'pro3',programLabel:'PRO 3 · INITIAL PROGRAM'});
  this.hw=hw;this.midi=hw.midi;
  // The standard Pro 3 is a light-grey plastic and metal chassis with grey plastic end cheeks that carry the Sequential wordmark.
  const cheek=side=>{const c=document.createElement('div');c.className='p3-cheek p3-cheek-'+side;c.setAttribute('aria-hidden','true');const img=document.createElement('img');img.src='/ui/Logos/Sequential_logo.png';img.alt='';img.draggable=false;c.appendChild(img);return c;};
  hw.instrument.appendChild(cheek('left'));
  const p=document.createElement('div');p.className='p3-face';hw.instrument.appendChild(p);
  hw.instrument.appendChild(cheek('right'));
  const remember=(type,key,control)=>{this.hwControls[type].push({key,control});this.hwControls.all.push(control);return control;};
  const show=(group,label,text)=>this.hwDisplay?.peek(String(label).toUpperCase(),group+' · '+text);
  const optionText=(options,labels,v)=>String(labels?.[options.indexOf(v)]??v).toUpperCase();
  const k=(parent,key,label,o={})=>{
   const group=o.group||'SYNTHESIS',fmt=o.fmt||(o.max>10?(v=>Number(v).toFixed(1)):o.max>5?(v=>String(Math.round(v))):fmt2);
   const control=addPro3Knob(parent,{label,print:o.print,min:o.min??0,max:o.max??1,value:this.patch[key],step:o.step,size:o.size||42,bipolar:o.bipolar,encoder:o.encoder,midiId:'PRO3:'+key,group,formatValue:fmt,onTouch:text=>show(group,label,text),onChange:v=>{this.set(key,v);show(group,label,fmt(v));}});
   control.el.dataset.key=key;
   return remember('knobs',key,control);
  };
  const f=(parent,key,label,o={})=>remember('faders',key,addFader(parent,{label,value:this.patch[key],height:o.height||84,midiId:'PRO3:'+key,group:o.group||'SYNTHESIS',onChange:v=>this.set(key,v)}));
  const b=(parent,key,label,o={})=>remember('buttons',key,addButton(parent,{label,value:!!this.patch[key],led:o.led||'red',midiId:'PRO3:'+key,group:o.group||'SYNTHESIS',onChange:v=>this.set(key,v)}));
  // Detented encoder with a readout window: used where the hardware chooses from a list.
  const s=(parent,key,label,options,o={})=>{
   const group=o.group||'SYNTHESIS';
   const c=addPro3Stepper(parent,{label,print:o.print,options,optionLabels:o.labels,value:this.patch[key],wide:o.wide,size:o.size||34,midiId:'PRO3:'+key,group,onTouch:text=>show(group,label,text),onChange:v=>{this.set(key,typeof this.patch[key]==='number'?Number(v):v);if(o.after)o.after(v);show(group,label,optionText(options,o.labels,v));}});
   c.el.dataset.key=key;return remember('selects',key,c);
  };
  // LED-button group: one lit button per choice, like the printed wave/octave/filter selectors.
  const ch=(parent,key,label,options,o={})=>{
   const group=o.group||'SYNTHESIS';
   const c=addPro3Choice(parent,{label,options,optionLabels:o.labels,icons:o.icons,neutral:o.neutral,value:this.patch[key],className:o.className||'',midiId:'PRO3:'+key,group,onChange:v=>{this.set(key,typeof this.patch[key]==='number'?Number(v):v);if(o.after)o.after(v);show(group,label,optionText(options,o.labels,v));}});
   c.el.dataset.key=key;return remember('selects',key,c);
  };

  // ---- brand strip ----
  const brand=document.createElement('div');brand.className='p3-brand';p.appendChild(brand);
  const logo=document.createElement('img');logo.src='/ui/Logos/Sequential_logo.png';logo.alt='Sequential';logo.draggable=false;brand.appendChild(logo);
  const model=document.createElement('div');model.className='p3-model';model.innerHTML='<strong>PRO 3</strong><span>Multi-filter mono / paraphonic synthesizer</span>';brand.appendChild(model);

  // ---- row A: global, LFOs, program display, effects ----
  const rowA=addRow(p,'p3-row p3-row-a');
  const global=addPanel(rowA,{title:'Master',className:'p3-global'});
  const voiceKnobs=addRow(global.body,'p3-global-knobs');
  k(voiceKnobs,'volume','Master Volume',{size:50,group:'GLOBAL'});
  k(voiceKnobs,'distortion','Distortion',{size:44,group:'GLOBAL'});
  k(voiceKnobs,'glide','Glide Rate',{size:44,group:'GLOBAL'});
  const voiceButtons=addRow(global.body,'p3-global-buttons');
  b(voiceButtons,'hold','Hold',{group:'GLOBAL',led:'amber'});
  ch(voiceButtons,'mode','Voice mode',['mono','paraphonic'],{group:'PERFORMANCE',labels:['MONO','PARA'],className:'p3-voice-mode'});
  this.hwPower=addButton(voiceButtons,{label:'POWER',value:false,toggle:false,led:'green',group:'GLOBAL',onChange:async()=>{const ready=await this.activateAudio?.();this.hwPower?.setValue(!!ready,true);}});

  const lfo=addPanel(rowA,{title:'LFO',className:'p3-lfo'});
  for(let i=1;i<=3;i++){
   const col=document.createElement('div');col.className='p3-col';lfo.body.appendChild(col);addLabel(col,'LFO '+i,'p3-col-title');
   ch(col,'lfo'+i+'Wave','Shape',['triangle','saw','reverseSaw','square','sampleHold'],{group:'LFO '+i,labels:['TRI','SAW','R.SAW','SQR','S&H'],icons:{triangle:'triangle',saw:'saw',reverseSaw:'reverseSaw',square:'square',sampleHold:'sampleHold'},className:'p3-lfo-shapes'});
   const primary=addRow(col,'p3-pair');
   k(primary,'lfo'+i+'Rate','Rate',{size:40,group:'LFO '+i});
   k(primary,'lfo'+i+'Amount','Amount',{size:40,group:'LFO '+i});
   const secondary=addRow(col,'p3-pair');
   k(secondary,'lfo'+i+'Phase','Phase',{size:34,group:'LFO '+i});
   k(secondary,'lfo'+i+'Slew','Slew',{size:34,group:'LFO '+i});
   b(col,'lfo'+i+'Sync','Sync',{group:'LFO '+i});
  }

  const prog=addPanel(rowA,{title:'Program',className:'p3-display-panel'});
  const dgrid=document.createElement('div');dgrid.className='p3-display-grid';prog.body.appendChild(dgrid);
  addPro3Encoder(dgrid,{label:'Bank',size:46,onStep:d=>this.stepBank(d)});
  this.hwDisplay=addPro3Oled(dgrid);this.display=this.hwDisplay;this.display.flash=m=>this.hwDisplay.set(String(m).toUpperCase(),'PRO 3');this.hwDisplay.set('1 · PROLOGUE BASS','OVERTURE PROGRAM');
  addPro3Encoder(dgrid,{label:'Program',size:46,onStep:d=>this.stepProgram(d)});
  const dbuttons=addRow(prog.body,'p3-display-buttons');
  addButton(dbuttons,{label:'Write',toggle:false,led:'red',group:'GLOBAL',onChange:()=>this.saveProgram()});
  addButton(dbuttons,{label:'Mod matrix',toggle:false,led:'amber',group:'GLOBAL',onChange:()=>{this.refreshMatrix();this.matrixDialog.showModal();}});

  const fx=addPanel(rowA,{title:'Effects',className:'p3-fx'});
  [1,2].forEach(n=>{
   const col=document.createElement('div');col.className='p3-fx-col';fx.body.appendChild(col);addLabel(col,'Effect '+n,'p3-col-title');
   s(col,'fx'+n+'Type','Effect '+n,FX_TYPES,{group:'EFFECTS',wide:true,labels:FX_LABELS,print:'Type'});
   const r=addRow(col,'p3-fx-knobs');
   k(r,'fx'+n+'Mix','Mix',{size:38,group:'EFFECTS'});
   k(r,'fx'+n+'Time','Time',{size:38,group:'EFFECTS'});
   k(r,'fx'+n+'Feedback','Feedback',{max:.88,size:38,group:'EFFECTS'});
   k(r,'fx'+n+'Tone','Tone',{size:38,group:'EFFECTS'});
  });

  // ---- row B: signal flow left to right (oscillators, mixer, filter, envelopes) ----
  const rowB=addRow(p,'p3-row p3-row-b');
  const oscBank=addPanel(rowB,{title:'Oscillators',className:'p3-osc-bank'});
  const oscCols=addRow(oscBank.body,'p3-osc-cols');
  const osc=(n,title,waves)=>{
   const col=document.createElement('div');col.className='p3-osc-col';oscCols.appendChild(col);
   addLabel(col,title,'p3-col-title');
   ch(col,'osc'+n+'Wave','Wave',waves,{group:'OSCILLATOR '+n,icons:WAVE_GLYPHS,labels:waves.map(w=>w==='superSaw'?'Super saw':w),className:waves.length>3?'p3-wave-grid':'p3-wave-row'});
   ch(col,'osc'+n+'Octave','Octave',OCTAVES,{group:'OSCILLATOR '+n,neutral:0,labels:['-2','-1','0','+1','+2'],className:'p3-octave'});
   return addRow(col,'p3-osc-knobs');
  };
  const o1=osc(1,'OSC 1',['saw','triangle','pulse']);
  k(o1,'osc1Tune','Fine',{min:-7,max:7,step:.05,bipolar:true,size:40,group:'OSCILLATOR 1',fmt:v=>Number(v).toFixed(1)});
  k(o1,'osc1Shape','Shape / PW',{size:40,group:'OSCILLATOR 1'});
  k(o1,'osc1Slop','Slop',{size:40,group:'OSCILLATOR 1'});
  k(o1,'osc1Glide','Glide',{size:40,group:'OSCILLATOR 1'});
  const o2=osc(2,'OSC 2',['saw','triangle','pulse']);
  k(o2,'osc2Tune','Fine',{min:-7,max:7,step:.05,bipolar:true,size:40,group:'OSCILLATOR 2',fmt:v=>Number(v).toFixed(1)});
  k(o2,'osc2Shape','Shape / PW',{size:40,group:'OSCILLATOR 2'});
  k(o2,'osc2Slop','Slop',{size:40,group:'OSCILLATOR 2'});
  k(o2,'osc2Glide','Glide',{size:40,group:'OSCILLATOR 2'});
  b(o2.parentElement,'osc2Sync','Sync',{group:'OSCILLATOR 2'});
  const o3=osc(3,'OSC 3',['sine','triangle','saw','pulse','superSaw','wavetable']);
  k(o3,'osc3Shape','Wavetable',{step:1/31,size:40,group:'OSCILLATOR 3',fmt:v=>'Bank '+(Math.round(v*31)+1)});
  k(o3,'osc3ShapeMod','Morph',{size:40,group:'OSCILLATOR 3'});
  k(o3,'osc3Tune','Fine',{min:-7,max:7,step:.05,bipolar:true,size:40,group:'OSCILLATOR 3',fmt:v=>Number(v).toFixed(1)});
  k(o3,'osc3Glide','Glide',{size:40,group:'OSCILLATOR 3'});

  const mix=addPanel(rowB,{title:'Mixer',className:'p3-mixer'});
  k(mix.body,'osc1Level','OSC 1',{size:38,group:'MIXER'});
  k(mix.body,'osc2Level','OSC 2',{size:38,group:'MIXER'});
  k(mix.body,'osc3Level','OSC 3',{size:38,group:'MIXER'});
  k(mix.body,'externalLevel','EXT AUDIO',{size:38,group:'MIXER'});
  k(mix.body,'noiseLevel','NOISE',{size:38,group:'MIXER'});

  const fl=addPanel(rowB,{title:'Filter',className:'p3-filter'});
  const ftop=addRow(fl.body,'p3-filter-top');
  ch(ftop,'filterType','Model',['prophet6','ladder','stateVariable'],{group:'FILTER',labels:['PROPHET-6','LADDER','STATE VAR'],className:'p3-filter-type'});
  b(ftop,'filterBp','Band pass',{group:'FILTER'});
  const fmain=addRow(fl.body,'p3-filter-main');
  k(fmain,'filterCutoff','Cutoff',{step:.005,size:84,group:'FILTER',encoder:true});
  const fknobs=addRow(fmain,'p3-filter-knobs');
  k(fknobs,'resonance','Resonance',{step:.005,size:42,group:'FILTER'});
  k(fknobs,'filterDrive','Drive',{size:42,group:'FILTER'});
  k(fknobs,'filterEnvAmount','Env amount',{size:42,group:'FILTER'});
  k(fknobs,'filterKeyTrack','Key track',{size:42,group:'FILTER'});
  k(fknobs,'filterState','LP · notch · HP',{size:42,group:'FILTER'});

  const env=addPanel(rowB,{title:'Envelopes',className:'p3-env'});
  [['aux1','AUX 1'],['filter','FILTER'],['amp','AMP'],['aux2','AUX 2']].forEach(([prefix,label])=>{
   const row=addRow(env.body,'p3-env-col');
   addLabel(row,label,'p3-env-row-label');
   const controls=addRow(row,'p3-env-controls');
   [['Delay','DLY'],['Attack','ATK'],['Decay','DEC'],['Sustain','SUS'],['Release','REL']].forEach(([suffix,short])=>k(controls,prefix+suffix,short,{size:34,group:label}));
   b(controls,prefix+'Loop','Loop',{group:label});
  });

  // ---- row C: arpeggiator, tuned feedback and sequencer ----
  const rowC=addRow(p,'p3-row p3-row-c');
  const arp=addPanel(rowC,{title:'Arpeggiator',className:'p3-arp'});
  const arpButtons=addRow(arp.body,'p3-arp-buttons');
  b(arpButtons,'arpEnabled','On',{group:'ARPEGGIATOR',led:'green'});
  b(arpButtons,'arpLatch','Latch',{group:'ARPEGGIATOR'});
  const arpMain=addRow(arp.body,'p3-arp-main');
  s(arpMain,'arpMode','Mode',['up','down','upDown','random','assign'],{group:'ARPEGGIATOR',wide:true,labels:['up','down','upDown','random','assign'].map(m=>ARP_MODE_LABELS[m])});
  s(arpMain,'arpDivision','Clock',[1,2,4,8,16],{group:'ARPEGGIATOR'});
  k(arpMain,'arpRange','Octaves',{min:1,max:4,step:1,size:38,group:'ARPEGGIATOR',fmt:v=>String(Math.round(v))});
  k(arpMain,'arpSwing','Swing',{size:38,group:'ARPEGGIATOR'});

  const fb=addPanel(rowC,{title:'Tuned feedback',className:'p3-feedback'});
  k(fb.body,'feedbackAmount','Amount',{min:-1,max:.96,step:.005,bipolar:true,size:42,group:'TUNED FEEDBACK'});
  k(fb.body,'feedbackTune','Tuning',{min:0,max:48,step:1,size:42,group:'TUNED FEEDBACK',fmt:v=>String(Math.round(v))+' st'});
  b(fb.body,'feedbackGrunge','Grunge',{group:'TUNED FEEDBACK'});

  const seq=addPanel(rowC,{title:'Sequencer',className:'p3-seq'});
  const seqTop=addRow(seq.body,'p3-seq-top');
  s(seqTop,'seqTrack','Track',Array.from({length:16},(_,i)=>i),{labels:Array.from({length:16},(_,i)=>i+1),group:'SEQUENCER',after:()=>{this.renderSteps();if(this.patch.seqRecord)this.updateSequencerRecording(true);}});
  ch(seqTop,'seqPhrase','Phrase',['A','B','C','D'],{group:'SEQUENCER',className:'p3-phrase',after:v=>{this.seqPage=['A','B','C','D'].indexOf(v);this.renderSteps();}});
  this.hwDest=addPro3Stepper(seqTop,{label:'Track destination',print:'Destination',options:SEQ_DESTS,optionLabels:SEQ_DESTS.map(d=>SEQ_DEST_LABELS[d]||d),value:'note',wide:true,size:34,midiId:'PRO3:seqDestination',group:'SEQUENCER',onTouch:text=>show('SEQUENCER','Track destination',text),onChange:v=>{const t=Number(this.patch.seqTrack)||0;this.patch.seqDestinations[t]=v;this.patch.seqDestination=v;this.postSequence();show('SEQUENCER','Track destination',SEQ_DEST_LABELS[v]||v);}});
  this.hwControls.all.push(this.hwDest);
  s(seqTop,'seqMode','Play mode',['forward','reverse','forwardReverse','random'],{group:'SEQUENCER',wide:true,labels:['forward','reverse','forwardReverse','random'].map(m=>SEQ_MODE_LABELS[m])});
  s(seqTop,'seqLength','Length',Array.from({length:64},(_,i)=>i+1),{group:'SEQUENCER'});
  k(seqTop,'bpm','Tempo',{min:30,max:260,step:1,size:40,group:'SEQUENCER',fmt:v=>String(Math.round(v))});
  k(seqTop,'seqSwing','Swing',{size:38,group:'SEQUENCER'});
  k(seqTop,'seqGate','Gate',{size:38,group:'SEQUENCER'});
  this.hwSeqPlay=b(seqTop,'seqEnabled','Play',{group:'SEQUENCER',led:'green'});
  this.hwRecord=b(seqTop,'seqRecord','Record',{group:'SEQUENCER'});
  const steps=document.createElement('div');steps.className='p3-steps';seq.body.appendChild(steps);this.hwSteps=[];
  for(let i=0;i<16;i++){const c=addButton(steps,{label:String(i+1),value:false,led:'red',midiId:'PRO3:SEQ:STEP:'+i,group:'SEQUENCER',onChange:()=>this.toggleStep(i)});this.hwSteps.push(c);this.hwControls.all.push(c);}
  this.hwSeqPlay.el.addEventListener('click',()=>{
   const playing=this.patch.seqEnabled;
   this.seqTransportStartedAt=playing&&this.engine.ctx?this.engine.ctx.currentTime:null;
   this.engine.post({t:'transport',play:playing});
  });

  // ---- performance controllers and keybed ----
  const play=addRow(p,'hp-play p3-play');
  const controllers=document.createElement('div');controllers.className='p3-controllers';play.appendChild(controllers);
  const wheels=document.createElement('div');wheels.className='hp-wheels';controllers.appendChild(wheels);
  const pitch=addWheel(wheels,{label:'Pitch',min:-1,max:1,value:0,height:128,spring:true,onChange:v=>this.engine.post({t:'bend',value:v}),midiId:'PRO3:Pitch Bend'});
  const modw=addWheel(wheels,{label:'Mod',value:0,height:128,onChange:v=>this.engine.post({t:'mod',value:v}),midiId:'PRO3:Mod Wheel'});
  const touch=addPro3Touch(wheels,{label:'Touch',onChange:v=>{this.patch.touch=v;this.engine.post({t:'touch',value:v});}});
  this.hwControls.all.push(pitch,modw,touch);
  const phones=document.createElement('div');phones.className='p3-phones';phones.innerHTML='<i class="p3-jack"></i><span>Phones</span>';controllers.appendChild(phones);
  this.hwKeyboard=addKeyboard(play,{firstNote:36,count:37,keyColor:'amber',onNoteOn:(n,v)=>this.perf.noteOn(n,v,'ui'),onNoteOff:n=>this.perf.noteOff(n,'ui'),onAftertouch:(n,v)=>this.engine.post({t:'at',value:v})});

  // ---- Overture tray (below the chassis): program browser, sharing, wavetable loader and patch morph ----
  const tray=document.createElement('div');tray.className='p3-tray';hw.stage.appendChild(tray);
  const footer=document.createElement('div');footer.className='hp-footer p3-tray-programs';tray.appendChild(footer);
  this.hwPresets=document.createElement('select');this.hwPresets.setAttribute('aria-label','Program');footer.appendChild(this.hwPresets);
  this.hwPresets.addEventListener('change',()=>{clearCommunitySource();this.presets.load(this.hwPresets.value);});
  const action=(label,fn)=>{const a=document.createElement('button');a.type='button';a.className='hp-action';a.textContent=label;a.addEventListener('click',fn);footer.appendChild(a);return a;};
  action('Save program',()=>this.saveProgram());
  createCommunityShareButton(footer,{instrumentId:'sequential-pro-3',className:'hp-action',getData:()=>clean(clone(this.patch)),getAudioOutput: () => this.engine.output,
       getTitle:()=> 'Sequential Pro 3 program'});
  const waveButton=document.createElement('label');waveButton.className='hp-action';waveButton.textContent='Load wavetable';
  const waveInput=document.createElement('input');waveInput.type='file';waveInput.accept='.wav,audio/wav';waveButton.appendChild(waveInput);footer.appendChild(waveButton);
  waveInput.addEventListener('change',async()=>{const file=waveInput.files?.[0];if(!file)return;try{if(!this.engine.ctx)throw new Error('Power on audio first.');const decoded=await this.engine.ctx.decodeAudioData(await file.arrayBuffer()),data=decoded.getChannelData(0);if(data.length<64||data.length>65536)throw new Error('Use a single-cycle WAV between 64 and 65,536 samples.');this.patch.userWavetable=Array.from(data);this.postPatch();this.hwDisplay.set('WAVETABLE LOADED','USER TABLE · SAVED WITH PROGRAM');}catch(e){this.hwDisplay.set('WAVETABLE FAILED',e.message);alert(e.message);}});
  this.refreshHardwarePresetList=(selected='f:0')=>{this.hwPresets.replaceChildren();FACTORY.forEach((item,i)=>{const o=document.createElement('option');o.value='f:'+i;o.textContent=String(i+1)+' · '+item.name;this.hwPresets.appendChild(o);});this.store.items.forEach(item=>{const o=document.createElement('option');o.value='u:'+item.id;o.textContent='User · '+item.name;this.hwPresets.appendChild(o);});this.hwPresets.value=selected;this.updateOledStatus();};this.hwPresets.dataset.overturePresetSelector='true';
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
  this.displayHardwarePreset=name=>{this.hwDisplay.set(name.toUpperCase(),'PRO 3 · PROGRAM');hw.program.textContent='PRO 3 · '+name;this.updateOledStatus();};

  const morph=addPanel(tray,{title:'Patch morph',className:'p3-morph'});
  const mr=addRow(morph.body,'hp-row-tight p3-morph-actions');
  const setA=addButton(mr,{label:'Store A',toggle:false,led:'amber',group:'MORPH',onChange:()=>{this.morphA=clone(this.patch);this.display.set('MORPH A STORED','PATCH MORPH');}});
  const setB=addButton(mr,{label:'Store B',toggle:false,led:'amber',group:'MORPH',onChange:()=>{this.morphB=clone(this.patch);this.display.set('MORPH B STORED','PATCH MORPH');}});
  this.hwControls.all.push(setA,setB);
  let morphInput=null;
  const updateMorphFill=value=>{
   if(!morphInput)return;
   const amount=Math.max(0,Math.min(1,Number(value)||0));
   morphInput.style.setProperty('--p3-slider-fill',(amount*100)+'%');
  };
  this.hwMorph=addSlider(morph.body,{label:'Morph A → B',value:0,midiId:'PRO3:morph',group:'MORPH',onChange:v=>{updateMorphFill(v);this.applyMorph(v);}});
  morphInput=this.hwMorph.el;
  morphInput.classList.add('p3-overture-slider');
  this.hwMorph.holder.classList.add('p3-morph-slider');
  updateMorphFill(morphInput.value);
  const setMorphValue=this.hwMorph.setValue;
  this.hwMorph.setValue=value=>{setMorphValue(value);updateMorphFill(value);};
  const setMorphMidiValue=morphInput._oiMidi.set;
  morphInput._oiMidi.set=value=>{setMorphMidiValue(value);updateMorphFill(value);};
  this.hwControls.all.push(this.hwMorph);

  // ---- modulation matrix dialog ----
  this.matrixDialog=document.createElement('dialog');this.matrixDialog.className='hp-dialog p3-matrix-dialog';
  this.matrixDialog.innerHTML='<form method="dialog"><header class="p3-matrix-header"><div class="p3-matrix-heading"><span class="p3-matrix-eyebrow">SEQUENTIAL · PRO 3</span><strong>MODULATION MATRIX</strong><small>32 ROUTES · LIVE PATCH ROUTING</small></div><button type="submit" class="p3-matrix-close" aria-label="Close modulation matrix">×</button></header><div class="p3-matrix-intro"><p>Connect a modulation source to a destination and set its depth. Positive values increase the destination; negative values invert the modulation.</p><span class="p3-matrix-live">LIVE EDITING</span></div><div class="p3-matrix-content"><div class="p3-matrix-columns" aria-hidden="true"><span>ROUTE</span><span>SOURCE</span><span>DESTINATION</span><span>DEPTH</span></div><div class="p3-matrix"></div></div><footer class="p3-matrix-footer"><span>NEGATIVE DEPTH INVERTS MODULATION · 0.00 DISABLES A ROUTE</span><span>CHANGES APPLY IMMEDIATELY</span></footer></form>';
  const rowsEl=this.matrixDialog.querySelector('.p3-matrix');this.matrixRows=[];
  const renderDepth=(row,value)=>{
   const depth=Math.max(-1,Math.min(1,Number(value)||0));
   const position=(depth+1)/2;
   row.amount.style.setProperty('--p3-slider-start',(Math.min(.5,position)*100)+'%');
   row.amount.style.setProperty('--p3-slider-end',(Math.max(.5,position)*100)+'%');
   const text=(depth>0?'+':'')+depth.toFixed(2);
   row.val.value=text;row.val.textContent=text;
  };
  for(let i=0;i<32;i++){
   const route=document.createElement('div');route.className='p3-route';route.dataset.route=String(i+1);
   const num=document.createElement('strong');num.className='p3-route-number';num.textContent=String(i+1);
   const srcField=document.createElement('label');srcField.className='p3-route-field p3-route-source';
   const srcCaption=document.createElement('span');srcCaption.className='p3-route-field-label';srcCaption.textContent='SOURCE';
   const src=document.createElement('select');SOURCES.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;src.appendChild(o);});src.setAttribute('aria-label','Route '+(i+1)+' source');src.className='p3-matrix-select';srcField.append(srcCaption,src);
   const dstField=document.createElement('label');dstField.className='p3-route-field p3-route-destination';
   const dstCaption=document.createElement('span');dstCaption.className='p3-route-field-label';dstCaption.textContent='DESTINATION';
   const dst=document.createElement('select');DESTS.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;dst.appendChild(o);});dst.setAttribute('aria-label','Route '+(i+1)+' destination');dst.className='p3-matrix-select';dstField.append(dstCaption,dst);
   const depthField=document.createElement('div');depthField.className='p3-route-field p3-route-depth';
   const depthCaption=document.createElement('span');depthCaption.className='p3-route-field-label';depthCaption.textContent='DEPTH';
   const depthControls=document.createElement('div');depthControls.className='p3-route-depth-controls';
   const amount=document.createElement('input');amount.type='range';amount.min='-1';amount.max='1';amount.step='.01';amount.setAttribute('aria-label','Route '+(i+1)+' depth');amount.className='p3-overture-slider';
   const val=document.createElement('output');val.className='p3-route-value';val.setAttribute('aria-live','off');
   depthControls.append(amount,val);depthField.append(depthCaption,depthControls);
   const update=()=>{const depth=Number(amount.value);this.patch.modRoutes[i]={source:src.value,destination:dst.value,amount:depth};renderDepth({amount,val},depth);this.postPatch();};
   src.addEventListener('change',update);dst.addEventListener('change',update);amount.addEventListener('input',update);
   route.append(num,srcField,dstField,depthField);rowsEl.appendChild(route);this.matrixRows.push({src,dst,amount,val});
  }
  this.refreshMatrix=()=>this.matrixRows.forEach((row,i)=>{const r=this.patch.modRoutes[i];row.src.value=r.source;row.dst.value=r.destination;row.amount.value=String(r.amount);renderDepth(row,r.amount);});
  document.body.appendChild(this.matrixDialog);

  this.syncHardware=()=>{
   this.hwControls.knobs.forEach(({key,control})=>control.setValue(this.patch[key],true));
   this.hwControls.faders.forEach(({key,control})=>control.setValue(this.patch[key],true));
   this.hwControls.buttons.forEach(({key,control})=>{if(this.patch[key]!==undefined)control.setValue(this.patch[key],true);});
   this.hwControls.selects.forEach(({key,control})=>control.setValue(this.patch[key]));
   this.seqPage=Math.max(0,['A','B','C','D'].indexOf(this.patch.seqPhrase||'A'));
   this.renderSteps();this.refreshMatrix?.();this.updateOledStatus();
  };
  this.refreshHardwarePresetList('f:0');this.syncHardware();
  if(!this._hardwareMidiCleanup)this._hardwareMidiCleanup=registerMidiTargetProvider(()=>this.hwControls.all.map(control=>{
   const m=control.el?._oiMidi||control._oiMidi;if(!m)return null;
   return {id:m.id,label:m.label,group:m.group||'HARDWARE PANEL',get:m.get,set:m.set,el:control.el||null};
  }).filter(Boolean));
 }
}
new Pro3App();
