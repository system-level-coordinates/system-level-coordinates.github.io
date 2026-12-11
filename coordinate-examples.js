import {directResponse,youlaResponse,slsResponse,slsController} from './coordinate-models.mjs';

const $=s=>document.querySelector(s);
const impulse=Array.from({length:19},(_,t)=>t===0?1:0);
const number=v=>v.toFixed(2).replace('-','−');

function plot(canvas,{x,u},limit=false,{horizon=18,highlights=[]}={}){
  const width=canvas.getBoundingClientRect().width;
  if(!width)return;
  const height=width*430/760, ratio=window.devicePixelRatio||1;
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);
  const mobile=width<450, margin={l:mobile?39:52,r:17,t:24,b:40};
  const raw=Math.max(1,...x.map(Math.abs),...u.map(Math.abs))*1.18;
  const bound=limit?Math.min(25,raw):raw;
  const X=t=>margin.l+t/horizon*(width-margin.l-margin.r);
  const Y=v=>margin.t+(bound-v)/(2*bound)*(height-margin.t-margin.b);
  ctx.fillStyle='#fcfcfa';ctx.fillRect(0,0,width,height);
  ctx.font='11px sans-serif';ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    const value=-bound+i*bound/2,py=Y(value);
    ctx.strokeStyle=value===0?'#a8b1b4':'#e4e7e5';ctx.beginPath();ctx.moveTo(X(0),py);ctx.lineTo(X(horizon),py);ctx.stroke();
    ctx.fillStyle='#657278';ctx.fillText(value.toFixed(1),4,py+4);
  }
  for(let t=0;t<=horizon;t+=horizon===6?1:3){ctx.fillStyle='#657278';ctx.fillText(String(t),X(t)-4,height-23);}
  ctx.fillText('time t',width/2-15,height-5);
  ctx.fillText('state / input',margin.l,14);
  ctx.save();ctx.beginPath();ctx.rect(margin.l,margin.t,width-margin.l-margin.r,height-margin.t-margin.b);ctx.clip();
  for(const [values,color,dashed] of [[u,'#b36549',true],[x,'#315f72',false]]){
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.setLineDash(dashed?[5,4]:[]);ctx.beginPath();
    values.forEach((v,t)=>{if(t===0)ctx.moveTo(X(t),Y(v));else ctx.lineTo(X(t),Y(v));});ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle=color;values.forEach((v,t)=>{ctx.beginPath();if(dashed)ctx.rect(X(t)-2.5,Y(v)-2.5,5,5);else ctx.arc(X(t),Y(v),3,0,Math.PI*2);ctx.fill();});
  }
  ctx.restore();
  for(const {t,color,label,active} of highlights){
    const px=X(t),py=Y(x[t]);
    ctx.save();ctx.fillStyle=color;ctx.globalAlpha=.14;ctx.beginPath();ctx.arc(px,py,active?15:11,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    const labelY=py<margin.t+28?py+28:py-20;
    ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(px,py+(labelY>py?9:-9));ctx.lineTo(px,labelY+(labelY>py?-10:5));ctx.stroke();
    ctx.font='600 12px Inter, sans-serif';ctx.textAlign='center';
    const labelWidth=ctx.measureText(label).width;ctx.fillStyle='#fcfcfa';ctx.fillRect(px-labelWidth/2-4,labelY-12,labelWidth+8,16);
    ctx.fillStyle=color;ctx.fillText(label,px,labelY);ctx.restore();
  }
  if(limit&&raw>25){ctx.fillStyle='#9b4834';ctx.fillText('Response exceeds the plotted range',margin.l+4,margin.t+14);}
}

function drawDirect(){
  const k=+$('#kSlider').value,pole=1+k;
  $('#kValue').textContent='k = '+number(k);$('#poleValue').textContent=number(pole);
  const stable=Math.abs(pole)<1-1e-10,marginal=Math.abs(Math.abs(pole)-1)<1e-10;
  $('#stabilityValue').textContent=stable?'stable':marginal?'marginal':'unstable';
  $('#stabilityValue').className=stable?'good':'bad';
  plot($('#scalarCanvas'),directResponse(k,impulse),true);
}
function drawYoula(){
  const q=+$('#qSlider').value,a=+$('#aSlider').value;
  $('#qValue').textContent='q = '+number(q);$('#aValue').textContent='a = '+number(a);
  $('#youlaPoleValue').textContent=number(a);
  $('#youlaController').innerHTML=`<mrow><mi>𝒦</mi><mo>(</mo><mi>z</mi><mo>)</mo><mo>=</mo><mfrac><mrow>${controllerPolynomial([-(1+q),a+q])}</mrow><mrow>${controllerPolynomial([1,-(a+q)])}</mrow></mfrac></mrow>`;
  plot($('#youlaCanvas'),youlaResponse(q,a,impulse));
}
function controllerPolynomial(coefficients){
  const terms=[];
  coefficients.forEach((coefficient,power)=>{
    if(Math.abs(coefficient)<1e-10)return;
    const sign=coefficient<0?'<mo>−</mo>':terms.length?'<mo>+</mo>':'';
    const value=Math.abs(coefficient).toFixed(2);
    const delay=power?`<msup><mi>z</mi><mn>−${power}</mn></msup>`:'';
    terms.push(`${sign}<mn>${value}</mn>${delay}`);
  });
  return terms.join('')||'<mn>0</mn>';
}
function drawSls(){
  const c=+$('#slsCSlider').value,d=+$('#slsDSlider').value;
  const response=slsResponse(c,d,impulse);
  $('#slsCValue').textContent='c = '+number(c);$('#slsDValue').textContent='d = '+number(d);
  const controller=slsController(c,d);
  $('#slsController').innerHTML=`<mrow><mi>𝒦</mi><mo stretchy="false">(</mo><mi>z</mi><mo stretchy="false">)</mo><mo>=</mo><mfrac><mrow>${controllerPolynomial(controller.numerator)}</mrow><mrow>${controllerPolynomial(controller.denominator)}</mrow></mfrac></mrow>`;
  $('#slsStateEnergy').textContent=number(response.x.reduce((sum,v)=>sum+v*v,0));
  $('#slsInputEnergy').textContent=number(response.u.reduce((sum,v)=>sum+v*v,0));
  $('#slsReading').textContent=`x₂ = ${number(c)}, x₃ = ${number(d)}. The corresponding inputs are u₁ = ${number(c-1)}, u₂ = ${number(d-c)}, u₃ = ${number(-d)}. Both trajectories are zero from time 4.`;
  plot($('#slsCanvas'),response,false,{horizon:6,highlights:[
    {t:2,color:'#007c91',label:'c = x₂',active:document.activeElement?.id==='slsCSlider'},
    {t:3,color:'#9c3f82',label:'d = x₃',active:document.activeElement?.id==='slsDSlider'}
  ]});
  $('#slsCanvas').setAttribute('aria-label',`SLS impulse response: highlighted state x2 equals c = ${number(c)}; highlighted state x3 equals d = ${number(d)}. State and input are zero from time 4.`);
}
$('#kSlider').addEventListener('input',drawDirect);
for(const id of ['#qSlider','#aSlider'])$(id).addEventListener('input',drawYoula);
for(const id of ['#slsCSlider','#slsDSlider']){for(const event of ['input','focus','blur'])$(id).addEventListener(event,drawSls);}
const observer=new ResizeObserver(()=>{drawDirect();drawYoula();drawSls();});
for(const id of ['#scalarCanvas','#youlaCanvas','#slsCanvas'])observer.observe($(id).parentElement);
drawDirect();drawYoula();drawSls();
