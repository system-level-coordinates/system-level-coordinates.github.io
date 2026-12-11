(() => {
 const root=document.getElementById('adaptMechanism');
 if(!root)return;
 const text=root.querySelector('#adaptMechanismText');
 const next=root.querySelector('#adaptMechanismNext');
 const play=root.querySelector('#adaptMechanismPlay');
 const stageButtons=[...root.querySelectorAll('[data-adapt-stage]')];
 const readings=[
  'Local observations update the uncertainty context Z_t. A bounded-noise model retains consistent candidates; a known noise distribution supports likelihood weights.',
  'The current context Z_t determines the candidate models and weights in the local synthesis problem. These weights prioritize model-mismatch margins; they do not blend separately designed controllers.',
  'Choose the response-design variable Q_t subject to locality, finite-horizon, and adaptation constraints. The two-stage design first limits weighted mismatch, then improves response performance under that bound.',
  'At each time, apply the response produced for the current context and update Z_t from new measurements. This walkthrough describes successive local designs; it does not by itself establish stability of the complete adaptive trajectory.'
 ];
 let stage=0,timer=null;
 function showStage(n){
  if(!Number.isInteger(n)||n<0||n>=readings.length)return;
  stage=n;
  if(text)text.textContent=readings[stage];
  stageButtons.forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.adaptStage)===stage)));
 }
 function stop(){
  clearInterval(timer);timer=null;
  if(play)play.textContent='▶ Play the construction';
 }
 stageButtons.forEach(button=>button.addEventListener('click',()=>{
  stop();showStage(Number(button.dataset.adaptStage));
 }));
 next?.addEventListener('click',()=>{stop();showStage((stage+1)%readings.length)});
 play?.addEventListener('click',()=>{
  if(timer){stop();return}
  showStage(0);play.textContent='Pause';
  timer=setInterval(()=>{
   if(stage===readings.length-1){stop();return}
   showStage(stage+1);
  },4200);
 });
 if(play||stageButtons.length)document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
})();

(() => {
 const root=document.getElementById('adaptEvidencePlayer');
 if(!root)return;
 const viewport=root.querySelector('#adaptTrialViewport');
 const cursor=root.querySelector('#adaptTimeCursor');
 const time=root.querySelector('#adaptTime');
 const timeValue=root.querySelector('#adaptTimeValue');
 const reading=root.querySelector('#adaptTrialReading');
 const replay=root.querySelector('#adaptReplay');
 if(!viewport||!cursor||!time||!timeValue||!reading||!replay)return;

 const figure=root.querySelector('#adaptTrialFigure');
 const title=root.querySelector('#adaptTrialTitle');
 const original=root.querySelector('#adaptOriginalFigure');
 const panelButtons=[...root.querySelectorAll('[data-adapt-panel]')];
 const trialButtons=[...root.querySelectorAll('[data-adapt-trial]')];
 const boxes={
  bayesian:{all:'0 0 907 698',state:'40 40 800 200',input:'40 250 800 200',mode:'40 465 800 210'},
  merged:{all:'0 0 908 700',state:'40 45 800 140',input:'40 195 800 140',mode:'40 500 800 180'}
 };
 let trial='bayesian',timer=null;
 let panel=typeof matchMedia==='function'&&matchMedia('(max-width:650px)').matches?'mode':'all';
 function panelView(){
  if(!boxes[trial][panel])panel='all';
  viewport.setAttribute('viewBox',boxes[trial][panel]);
  panelButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.adaptPanel===panel)));
  cursor.style.top=panel==='all'?'7.5%':'3%';
  cursor.style.bottom=panel==='all'?'11%':'18%';
 }
 function stop(){
  clearInterval(timer);timer=null;
  replay.textContent='▶ Follow time';
 }
 function draw(){
  const t=Number(time.value);
  timeValue.textContent='t = '+t;
  cursor.style.left=(panel==='all'?13+77.4*t/49:9.75+87.75*t/49)+'%';
  let heading,body;
  if(t<4){heading='Initial transient';body='Read the upper two panels together: the controller applies a substantial input as the initially displaced grid settles.';}
  else if(t<12){heading=trial==='bayesian'?'A wrong mode estimate, yet smaller states':'Local uncertainty after a mode change';body=trial==='bayesian'?'The true mode has changed, but the consensus estimate remains at the old mode. The state traces have nevertheless fallen from their initial peaks. The design is still accounting for multiple possible plants.':'The consistent-set sizes expand around the mode change, then shrink as new observations eliminate candidates. The state and input traces remain much smaller than their initial peaks.';}
  else if(t<19){heading='Identification and control have different time scales';body=trial==='bayesian'?'The true mode changes again near t = 12. Consensus catches up only later, around t = 18; the controller continues operating throughout.':'A second mode change briefly enlarges the local consistent sets. The consensus estimate soon matches the true mode again.';}
  else if(t<29){heading='Between switches';body='The state and input traces fluctuate under persistent disturbances. Regulation here does not mean that every state becomes identically zero.';}
  else if(t<36){heading='Another change of topology';body=trial==='bayesian'?'Near t = 29 the dashed true-mode line changes before the blue estimate follows. Inspect the state traces above during this interval.':'The set-size panel broadens around the next switch. Different nodes can retain different numbers of plausible modes before their sets narrow again.';}
  else{heading='A finite recorded trial';body='The response remains regulated through the displayed horizon. This sample illustrates the method; the table below summarizes 20 trials and preserves the separate noise settings.';}
  const strong=document.createElement('strong');
  strong.textContent=heading;
  reading.replaceChildren(strong,document.createTextNode(body));
 }
 panelButtons.forEach(button=>button.addEventListener('click',()=>{
  panel=button.dataset.adaptPanel;panelView();draw();
 }));
 trialButtons.forEach(button=>button.addEventListener('click',()=>{
  const selected=button.dataset.adaptTrial;
  if(!Object.hasOwn(boxes,selected))return;
  stop();trial=selected;
  const src='assets/adapt/algo'+(trial==='bayesian'?'4':'3')+'_sample.png';
  figure?.setAttribute('href',src);
  figure?.setAttribute('height',trial==='bayesian'?'698':'700');
  figure?.setAttribute('width',trial==='bayesian'?'907':'908');
  if(original)original.href=src;
  if(title)title.textContent=trial==='bayesian'
   ?'Published Bayesian grid trial: state, input and consensus versus true mode'
   :'Published merged-set grid trial: state, input, local consistent-set sizes and consensus versus true mode';
  trialButtons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
  panelView();draw();
 }));
 time.addEventListener('input',()=>{stop();draw()});
 replay.addEventListener('click',()=>{
  if(timer){stop();return}
  if(Number(time.value)>=49)time.value='0';
  replay.textContent='Pause';
  timer=setInterval(()=>{
   const t=Number(time.value);
   if(t>=49){stop();return}
   time.value=String(t+1);draw();
  },350);
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
 panelView();draw();
})();

(() => {
 const root=document.getElementById('adaptMjControl');
 if(!root)return;
 const diagram=root.querySelector('.adapt-mj-layout');
 const reading=root.querySelector('#adaptMjReading');
 if(!diagram||!reading)return;
 const buttons=[...root.querySelectorAll('[data-mj-mode]')];
 function show(mode){
  if(mode!=='connected'&&mode!=='failed')return;
  diagram.classList.toggle('connected',mode==='connected');
  diagram.classList.toggle('failed',mode==='failed');
  buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mjMode===mode)));
  const heading=document.createElement('strong');
  heading.textContent=mode==='connected'?'Link connected · illustrative mode A':'Link failed · illustrative mode B';
  const description=document.createElement('p');
  description.textContent=mode==='connected'
   ?'The current mode is measured. The synthesis still uses the probability that the next mode will become failed, rather than optimizing each topology as a separate LTI plant.'
   :'The failed-link response is optimized with predecessor modes weighted by the transition matrix. Its FIR coefficients remain localized, and the same disturbance history can be convolved with mode-dependent Φu coefficients.';
  reading.replaceChildren(heading,description);
 }
 buttons.forEach(button=>button.addEventListener('click',()=>show(button.dataset.mjMode)));
 if(buttons.length)show(buttons.find(button=>button.getAttribute('aria-pressed')==='true')?.dataset.mjMode||'connected');
})();

(() => {
 const root=document.getElementById('adaptNetworkPatterns');
 if(!root)return;
 const buttons=[...root.querySelectorAll('[data-network-pattern]')];
 const viewport=root.querySelector('#adaptPatternViewport');
 const number=root.querySelector('#adaptPatternNumber');
 const title=root.querySelector('#adaptPatternTitle');
 if(!viewport)return;
 buttons.forEach(button=>button.addEventListener('click',()=>{
  const n=Number(button.dataset.networkPattern);
  if(!Number.isInteger(n)||n<0||n>15)return;
  viewport.setAttribute('viewBox',`${[0,240,480,720][n%4]} ${[0,155,310,465][Math.floor(n/4)]} 215 160`);
  if(number)number.textContent=`${n+1} of 16`;
  if(title)title.textContent=`Connection pattern ${n+1} from the paper’s grid figure`;
  buttons.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
 }));
})();
