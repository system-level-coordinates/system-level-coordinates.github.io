(() => {
  const galleryRoot=document.querySelector('#simGalleryGrid');
  const galleryToggle=document.querySelector('#galleryToggle');
  const colors=['#3679a2','#c66b4d','#cb9a3f','#4b9a86','#8768a6','#cc8190','#547cba','#839653','#b978a4','#678d91','#ad8250','#7b729c'];
  let galleryCases=[];
  let galleryPlaying=true;
  let galleryFrame=0;
  let galleryVisible=false,lastTime=0,lastDraw=0;

  function fitBounds(points){
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    for(const p of points){xmin=Math.min(xmin,p[0]);xmax=Math.max(xmax,p[0]);ymin=Math.min(ymin,p[1]);ymax=Math.max(ymax,p[1])}
    return {cx:(xmin+xmax)/2,cy:(ymin+ymax)/2,span:Math.max(7.2,xmax-xmin,ymax-ymin)+1.3};
  }
  function prepare(canvas){
    const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.5);
    const width=Math.max(1,Math.round(rect.width*dpr)),height=Math.max(1,Math.round(rect.height*dpr));
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
    return {ctx,w:rect.width,h:rect.height};
  }
  function projection(w,h,bounds){
    const side=Math.min(w,h)-20,left=(w-side)/2,top=(h-side)/2;
    return {side,left,top,toScreen:p=>[left+side*(.5+(p[0]-bounds.cx)/bounds.span),top+side*(.5-(p[1]-bounds.cy)/bounds.span)]};
  }
  function interpolate(frames,frame){
    const a=Math.floor(Math.max(0,Math.min(frames.length-1,frame))),b=Math.min(frames.length-1,a+1),weight=frame-a;
    return frames[a].map((p,i)=>[p[0]*(1-weight)+frames[b][i][0]*weight,p[1]*(1-weight)+frames[b][i][1]*weight]);
  }
  function star(ctx,x,y,r,color){
    ctx.beginPath();
    for(let j=0;j<10;j++){
      const angle=-Math.PI/2+j*Math.PI/5,radius=j%2?r*.46:r;
      const px=x+Math.cos(angle)*radius,py=y+Math.sin(angle)*radius;
      if(!j)ctx.moveTo(px,py);else ctx.lineTo(px,py);
    }
    ctx.closePath();ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
  }
  function paint(canvas,frames,goals,frame,bounds){
    const {ctx,w,h}=prepare(canvas),map=projection(w,h,bounds),points=interpolate(frames,frame),n=points.length;
    const gradient=ctx.createLinearGradient(0,0,w,h);gradient.addColorStop(0,'#f9fcfa');gradient.addColorStop(1,'#eef5f2');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='rgba(106,141,139,.12)';ctx.lineWidth=1;
    for(let x=-8;x<=8;x++){
      const a=map.toScreen([x,-8]),b=map.toScreen([x,8]);ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
      const c=map.toScreen([-8,x]),d=map.toScreen([8,x]);ctx.beginPath();ctx.moveTo(...c);ctx.lineTo(...d);ctx.stroke();
    }
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const dist=Math.hypot(points[i][0]-points[j][0],points[i][1]-points[j][1]);
      if(dist>1.6)continue;
      const a=map.toScreen(points[i]),b=map.toScreen(points[j]);
      ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
      ctx.strokeStyle=`rgba(76,111,115,${.1+.28*(1-dist/1.6)})`;ctx.lineWidth=1.2;ctx.stroke();
    }
    const from=Math.max(0,Math.floor(frame)-26),to=Math.floor(frame);
    for(let i=0;i<n;i++){
      for(let t=from;t<to;t++){
        const a=map.toScreen(frames[t][i]),b=map.toScreen(frames[t+1][i]);
        ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=colors[i%colors.length];
        ctx.globalAlpha=.06+.36*(t-from+1)/Math.max(1,to-from);ctx.lineWidth=1.6;ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
    for(let i=0;i<n;i++){
      const color=colors[i%colors.length],target=map.toScreen(goals[i]);
      ctx.beginPath();ctx.arc(target[0],target[1],9,0,2*Math.PI);ctx.fillStyle=color;ctx.globalAlpha=.11;ctx.fill();ctx.globalAlpha=1;
      star(ctx,target[0],target[1],6.5,color);
    }
    const sampled=frames[Math.min(frames.length-1,Math.floor(frame))];
    for(let i=0;i<n;i++){
      const point=map.toScreen(points[i]),color=colors[i%colors.length];
      const collision=sampled.some((p,j)=>j!==i&&Math.hypot(sampled[i][0]-p[0],sampled[i][1]-p[1])<.55);
      if(collision){ctx.beginPath();ctx.arc(point[0],point[1],10,0,2*Math.PI);ctx.strokeStyle='#c14037';ctx.lineWidth=2.4;ctx.stroke()}
      ctx.beginPath();ctx.arc(point[0],point[1],6,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
      ctx.strokeStyle='#fff';ctx.lineWidth=1.8;ctx.stroke();
    }
  }
  function galleryName(item){return `${item.agents} agents · ${item.kind==='random_targets'?'open field':'cluttered targets'}`}
  function createGallery(items){
    galleryRoot.innerHTML='';
    galleryCases=items.map(item=>{
      const figure=document.createElement('figure');figure.className='sim-card';
      const canvas=document.createElement('canvas');canvas.width=300;canvas.height=245;
      canvas.setAttribute('aria-label',`${galleryName(item)}: ${item.collision_free?'no sampled collision':'sampled collision'}`);
      const caption=document.createElement('figcaption');
      const outcome=item.collision_free?'No collision':'Collision';
      caption.innerHTML=`<div><strong>${galleryName(item)}</strong><span>min. distance ${item.min_separation.toFixed(2)}</span></div><span class="outcome ${item.collision_free?'':'failure'}">${outcome}</span>`;
      figure.append(canvas,caption);galleryRoot.append(figure);
      return {...item,canvas,bounds:fitBounds(item.positions.flat().concat(item.targets))};
    });
    galleryToggle.textContent=galleryPlaying?'Pause all':'Play all';
    drawGallery();
  }
  function drawGallery(){for(const item of galleryCases)paint(item.canvas,item.positions,item.targets,galleryFrame,item.bounds)}
  galleryToggle.addEventListener('click',()=>{galleryPlaying=!galleryPlaying;galleryToggle.textContent=galleryPlaying?'Pause all':'Play all';drawGallery()});
  new IntersectionObserver(entries=>{galleryVisible=entries[0].isIntersecting;if(galleryVisible)drawGallery()},{rootMargin:'150px'}).observe(document.querySelector('#learn-player'));
  function animate(now){
    const delta=lastTime?Math.min(80,now-lastTime):0;lastTime=now;
    if(!document.hidden){
      if(galleryPlaying&&galleryVisible&&galleryCases.length)galleryFrame=(galleryFrame+delta*1.3/(1000*trajectories.dt))%galleryCases[0].positions.length;
      if(now-lastDraw>27){if(galleryVisible&&galleryCases.length)drawGallery();lastDraw=now}
    }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
  window.addEventListener('resize',drawGallery);
  const trajectories = JSON.parse(document.getElementById('learn-trajectories').textContent);
  createGallery(trajectories.cases);
})();
