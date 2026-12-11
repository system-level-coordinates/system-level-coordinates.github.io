const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

// Reading progress + section rail
const progressBar = $('#progressBar');
const navLinks = $$('.rail a');
const sections = $$('main section');
function updateProgress(){
  const h = document.documentElement;
  const denom = Math.max(1, h.scrollHeight - h.clientHeight);
  progressBar.style.width = `${100 * h.scrollTop / denom}%`;
}
window.addEventListener('scroll', updateProgress, {passive:true}); updateProgress();
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if(e.isIntersecting){ navLinks.forEach(a=>a.classList.toggle('active', a.dataset.section===e.target.id)); }
  });
}, {rootMargin:'-35% 0px -55% 0px'});
sections.forEach(s=>io.observe(s));

if ($('#coordinateDemo')) {
// Moving signals follow the wires; equations stay in their own fixed panel.
const coordinateDemo = $('#coordinateDemo');
const coordinatePhaseDuration = 4200;
const phaseCount = 6;
const comparisonDuration = phaseCount * coordinatePhaseDuration;
let coordinateStep = 0;
let coordinateElapsed = 0;
let coordinateVisible = false;
let coordinateFrame = null;
let coordinateLastTime = null;
const figureHint = $('#fig1-hint');
let visibleNote = figureHint;
let visibleTarget = null;
let selectedTarget = null;
function explainTarget(target){
  const note = target ? document.getElementById(target.getAttribute('aria-describedby')) : figureHint;
  if (note === visibleNote) return;
  visibleNote.hidden = true;
  note.hidden = false;
  visibleTarget?.classList.remove('fig1-selected');
  target?.classList.add('fig1-selected');
  visibleNote = note;
  visibleTarget = target;
}
$$('.fig1-target').forEach(target => {
  target.addEventListener('pointerenter', () => explainTarget(target));
  target.addEventListener('pointerleave', () => {
    explainTarget(document.activeElement === target ? target : selectedTarget);
  });
  target.addEventListener('focus', () => explainTarget(target));
  target.addEventListener('blur', () => explainTarget(selectedTarget));
  target.addEventListener('click', () => {
    selectedTarget = target;
    explainTarget(target);
  });
  target.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      selectedTarget = target;
      explainTarget(target);
    } else if (event.key === 'Escape') {
      selectedTarget = null;
      explainTarget(null);
    }
  });
});
const figureRoutes = new Map($$('.fig1-target path').map(path => [
  path.dataset.route, {path, length: path.getTotalLength()}
]));
const feedbackDot = $('#fig1-feedback');
const disturbanceDot = $('#fig1-disturbance');
const forwardDot = $('#fig1-forward');
const branchDot = $('#fig1-branch');
const outputDot = $('#fig1-output');
const processY = $('#fig1-process-y');
const processQ = $('#fig1-process-q');
const processB = $('#fig1-process-b');
function moveSignal(dot, route, fraction){
  const {path, length} = figureRoutes.get(route);
  const point = path.getPointAtLength(length * Math.max(0, Math.min(1, fraction)));
  dot.setAttribute('cx', point.x);
  dot.setAttribute('cy', point.y);
}
function renderCoordinateStep(){
  const stage = Math.floor(coordinateStep / 3);
  const direct = 'standard-' + coordinateStep;
  const systemStage = coordinateStep % 3;
  const system = 'system-' + systemStage;
  $$('[data-comparison-caption]').forEach(caption => {
    caption.hidden = ![direct, system].includes(caption.dataset.comparisonCaption);
  });
  $$('.comparison-sequence').forEach(sequence => {
    const current = sequence.closest('#standardCoordPanel') ? stage : systemStage;
    [...sequence.children].forEach((item, index) => {
      if (index === current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
      item.classList.toggle('is-complete', index < current);
    });
  });
  $$('#coordinateStepStatus [data-playback-step]').forEach(message => {
    message.hidden = Number(message.dataset.playbackStep) !== coordinateStep;
  });
  $('#coordinatePrevious').disabled = coordinateStep === 0;
  $('#coordinateNext').textContent = coordinateStep === phaseCount - 1 ? 'Restart steps' : 'Next step';
}
function renderCoordinateSignals(){
  const stepElapsed = coordinateElapsed - coordinateStep * coordinatePhaseDuration;
  const phase = coordinateStep % 3;
  // Move along the wire promptly, then leave the equation visible for reading.
  const feedbackProgress = stepElapsed / 1100;
  moveSignal(feedbackDot, ['control', 'state', 'record'][phase], feedbackProgress);
  disturbanceDot.style.opacity = phase === 1 ? '1' : '0';
  if (phase === 1) moveSignal(disturbanceDot, 'disturbance', feedbackProgress);

  // Each feedback trip runs alongside one complete three-stage trajectory evaluation.
  const bothAtB = 2150;
  const outputStart = bothAtB + 400;
  const outputTravel = 450;
  const outputVisible = phase === 2 && stepElapsed >= outputStart;
  processY.style.opacity = phase === 0 && stepElapsed >= 380 && stepElapsed < 700 ? '1' : '0';
  processQ.style.opacity = phase === 1 && stepElapsed < 350 ? '1' : '0';
  processB.style.opacity = phase === 2 && stepElapsed >= bothAtB && !outputVisible ? '1' : '0';
  forwardDot.style.opacity = outputVisible ? '0' : '1';
  if (phase === 0) {
    if (stepElapsed < 700) moveSignal(forwardDot, 'external', stepElapsed / 380);
    else moveSignal(forwardDot, 'design-input', (stepElapsed - 700) / 650);
  } else {
    moveSignal(forwardDot, 'design-output', phase === 2 ? 1 : (stepElapsed - 350) / 650);
  }
  branchDot.style.opacity = phase === 2 && !outputVisible ? '1' : '0';
  moveSignal(branchDot, 'bypass', stepElapsed / bothAtB);
  outputDot.style.opacity = outputVisible ? '1' : '0';
  moveSignal(outputDot, 'response', (stepElapsed - outputStart) / outputTravel);
}
function coordinateTick(time){
  if (coordinateLastTime !== null) {
    coordinateElapsed = (coordinateElapsed + Math.min(time - coordinateLastTime, 100)) % comparisonDuration;
  }
  coordinateLastTime = time;
  const nextStep = Math.floor(coordinateElapsed / coordinatePhaseDuration);
  if (nextStep !== coordinateStep) {
    coordinateStep = nextStep;
    renderCoordinateStep();
  }
  renderCoordinateSignals();
  coordinateFrame = requestAnimationFrame(coordinateTick);
}

function syncCoordinatePlayback(){
  cancelAnimationFrame(coordinateFrame);
  coordinateFrame=null;
  coordinateLastTime=null;
  if (coordinateVisible && !document.hidden) {
    coordinateFrame = requestAnimationFrame(coordinateTick);
  }
}
function showManualStep(step){
  coordinateStep = step;
  coordinateElapsed = step * coordinatePhaseDuration;
  renderCoordinateStep();
  renderCoordinateSignals();
  syncCoordinatePlayback();
}
$('#coordinatePrevious').addEventListener('click', () => showManualStep(Math.max(0, coordinateStep - 1)));
$('#coordinateNext').addEventListener('click', () => showManualStep((coordinateStep + 1) % phaseCount));
document.addEventListener('visibilitychange', syncCoordinatePlayback);
new IntersectionObserver(entries=>{
  coordinateVisible=entries[0].isIntersecting;
  syncCoordinatePlayback();
}).observe(coordinateDemo.querySelector('.fig1-stage'));
renderCoordinateStep();
renderCoordinateSignals();
syncCoordinatePlayback();

}

// Canvas helpers
function setupCanvas(canvas){
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const cssW = rect.width || canvas.width;
  // Keep the original chart ratio stable across mobile resizing and expansion.
  const cssH = Math.max(240, cssW * (390/760));
  canvas.width = Math.round(cssW*dpr); canvas.height = Math.round(cssH*dpr);
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr,0,0,dpr,0,0); return {ctx,w:cssW,h:cssH};
}
function axes(ctx,w,h,{xmin,xmax,ymin,ymax,xlabel,ylabel}){
  const m={l:64,r:22,t:25,b:45}, X=x=>m.l+(x-xmin)/(xmax-xmin)*(w-m.l-m.r), Y=y=>h-m.b-(y-ymin)/(ymax-ymin)*(h-m.t-m.b);
  ctx.clearRect(0,0,w,h); ctx.fillStyle='#fcfcfa';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#e3e3df';ctx.lineWidth=1;ctx.font='11px Inter, sans-serif';ctx.fillStyle='#74797d';
  for(let i=0;i<=5;i++){let x=xmin+(xmax-xmin)*i/5, px=X(x);ctx.beginPath();ctx.moveTo(px,m.t);ctx.lineTo(px,h-m.b);ctx.stroke();ctx.fillText(Number.isInteger(x)?x.toFixed(0):x.toFixed(1),px-7,h-m.b+20)}
  ctx.textAlign='right';
  for(let i=0;i<=4;i++){let y=ymin+(ymax-ymin)*i/4, py=Y(y);ctx.beginPath();ctx.moveTo(m.l,py);ctx.lineTo(w-m.r,py);ctx.stroke();ctx.fillText(y.toFixed(1),m.l-9,py+4)}
  ctx.strokeStyle='#74797d';ctx.beginPath();ctx.moveTo(m.l,m.t);ctx.lineTo(m.l,h-m.b);ctx.lineTo(w-m.r,h-m.b);ctx.stroke();
  ctx.fillStyle='#555b60';ctx.textAlign='center';ctx.fillText(xlabel,(m.l+w-m.r)/2,h-10);ctx.save();ctx.translate(15,(m.t+h-m.b)/2);ctx.rotate(-Math.PI/2);ctx.fillText(ylabel,0,0);ctx.restore();ctx.textAlign='left';
  return {X,Y,m};
}
function path(ctx, pts, X,Y, color, width=2.4, dash=[]){ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(X(p[0]),Y(p[1])):ctx.moveTo(X(p[0]),Y(p[1])));ctx.stroke();ctx.restore()}

const adaptGridRoot=$('#adaptGrid')?.closest('.adapt-grid-demo');
if (adaptGridRoot) {
const requiredAdaptHooks=['#adaptEvidence','#adaptGridCaption','#adaptEvidenceValue','#adaptResidualText','#adaptBarA','#adaptBarB','#adaptWeightA','#adaptWeightB','#adaptMarginText'];
const missingAdaptHooks=requiredAdaptHooks.filter(selector=>!adaptGridRoot.querySelector(selector));
if(missingAdaptHooks.length){
  console.error('Adapt Bayesian illustration is missing required controls:',missingAdaptHooks.join(', '));
}else{
// Two-mode schematic of the paper's 25-node grid. Its topology is illustrative;
// the Bayesian likelihood below follows Eq. (12) for one local observation.
const adaptGrid=adaptGridRoot.querySelector('#adaptGrid'),adaptEvidence=adaptGridRoot.querySelector('#adaptEvidence');
let adaptMode='connected';
const gridPoint=i=>({x:70+90*(i%5),y:58+85*Math.floor(i/5)});
let gridLines='';
for(let i=0;i<25;i++){
  const a=gridPoint(i);
  for(const j of [i+1,i+5]){
    if(j>=25||(j===i+1&&i%5===4)||(i===12&&j===13))continue;
    const b=gridPoint(j);
    gridLines+=`<line class="adapt-grid-line" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
  }
}
const switchA=gridPoint(12),switchB=gridPoint(13);
const gridNodes=Array.from({length:25},(_,i)=>{
  const p=gridPoint(i),focus=i===12||i===13;
  return `<g class="adapt-grid-node${focus?' focus':''}"><circle cx="${p.x}" cy="${p.y}" r="${focus?15:11}"/><text x="${p.x}" y="${p.y+4}">${i+1}</text></g>`;
}).join('');
adaptGrid.innerHTML=`<g>${gridLines}</g><g id="adaptSwitch" class="adapt-grid-switch" role="button" tabindex="0" aria-label="Toggle the line between nodes 13 and 14"><line class="adapt-grid-switch-visible" x1="${switchA.x}" y1="${switchA.y}" x2="${switchB.x}" y2="${switchB.y}"/><line class="adapt-grid-switch-hit" x1="${switchA.x}" y1="${switchA.y}" x2="${switchB.x}" y2="${switchB.y}"/><text id="adaptSwitchMark" x="${(switchA.x+switchB.x)/2}" y="${switchA.y+7}">×</text></g>${gridNodes}<text class="adapt-grid-label" x="250" y="444">Network connections</text>`;
function drawAdaptGrid(){
  const failed=adaptMode==='failed',rMatch=.5,rOther=+adaptEvidence.value;
  const rA=failed?rOther:rMatch,rB=failed?rMatch:rOther,epsilon=1e-8;
  const likelihoodA=epsilon+Math.exp(-rA*rA/2),likelihoodB=epsilon+Math.exp(-rB*rB/2);
  const pA=likelihoodA/(likelihoodA+likelihoodB),pB=1-pA;
  adaptGrid.classList.toggle('line-failed',failed);
  adaptGridRoot.querySelector('#adaptSwitch').setAttribute('aria-pressed',String(failed));
  adaptGridRoot.querySelectorAll('[data-adapt-mode]').forEach(button=>{
    const active=button.dataset.adaptMode===adaptMode;
    button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
  });
  adaptGridRoot.querySelector('#adaptGridCaption').textContent=failed?
    'Line 13–14 has failed, changing the support of A.':
    'Line 13–14 is connected.';
  adaptGridRoot.querySelector('#adaptEvidenceValue').textContent=rOther.toFixed(2);
  adaptGridRoot.querySelector('#adaptResidualText').textContent=`Normalized residuals: connected mode ${rA.toFixed(2)} · failed mode ${rB.toFixed(2)}.`;
  adaptGridRoot.querySelector('#adaptBarA').style.width=(100*pA).toFixed(1)+'%';
  adaptGridRoot.querySelector('#adaptBarB').style.width=(100*pB).toFixed(1)+'%';
  adaptGridRoot.querySelector('#adaptWeightA').textContent=(100*pA).toFixed(1)+'%';
  adaptGridRoot.querySelector('#adaptWeightB').textContent=(100*pB).toFixed(1)+'%';
  adaptGridRoot.querySelector('#adaptMarginText').textContent='Mode 1 weight '+pA.toFixed(2)+' · Mode 2 weight '+pB.toFixed(2);
}
adaptGridRoot.querySelectorAll('[data-adapt-mode]').forEach(button=>button.addEventListener('click',()=>{adaptMode=button.dataset.adaptMode;drawAdaptGrid()}));
adaptGridRoot.querySelector('#adaptSwitch').addEventListener('click',()=>{adaptMode=adaptMode==='connected'?'failed':'connected';drawAdaptGrid()});
adaptGridRoot.querySelector('#adaptSwitch').addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();adaptMode=adaptMode==='connected'?'failed':'connected';drawAdaptGrid()}});
adaptEvidence.addEventListener('input',drawAdaptGrid);
drawAdaptGrid();

}
}

// Keep deep links aligned after asynchronous math and fonts change page height.
if (location.hash) {
  let readerMoved = false;
  const cancelAnchor = () => { readerMoved = true; };
  for (const event of ['wheel','touchstart','keydown','pointerdown'])
    window.addEventListener(event, cancelAnchor, {once:true,passive:true});
  window.addEventListener('load', async () => {
    if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise;
    if (document.fonts?.ready) await document.fonts.ready;
    if (!readerMoved) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({behavior:'instant',block:'start'});
  }, {once:true});
}
