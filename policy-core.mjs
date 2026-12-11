// Browser translation of the released GNN-MAD inference path. Weights are exported
// directly from FurieriLuca/GNN-MAD artifacts/model.pt; training is not reproduced here.
export function rolloutPolicy(model, starts, targets, horizon=260){
  const cfg=model.config, weights=Object.fromEntries(Object.entries(model.weights).map(([name,w])=>[name,{shape:w.shape,data:Float32Array.from(w.data)}]));
  const n=starts.length, positions=starts.map(p=>p.slice()), velocities=starts.map(()=>[0,0]);
  const radius=cfg.communication_radius, radius2=radius*radius;
  const tanh=v=>v.map(Math.tanh);
  const linear=(name,input)=>{
    const weight=weights[name+'.weight'],bias=weights[name+'.bias'];
    const output=new Array(weight.shape[0]),width=weight.shape[1],data=weight.data;
    for(let o=0;o<output.length;o++){
      let sum=bias?bias.data[o]:0,offset=o*width;
      for(let i=0;i<width;i++)sum+=data[offset+i]*input[i];
      output[o]=sum;
    }
    return output;
  };
  const twoLayer=(prefix,input)=>tanh(linear(prefix+'.2',tanh(linear(prefix+'.0',input))));
  const features=()=>positions.map((p,i)=>{
    const v=velocities[i],g=targets[i],dx=g[0]-p[0],dy=g[1]-p[1];
    return [v[0]/2,v[1]/2,p[0]/4,p[1]/4,g[0]/4,g[1]/4,dx/4,dy/4,Math.hypot(dx,dy)/4];
  });
  const encode=(prefix,input)=>{
    const node=input.map(x=>twoLayer(prefix+'.node',x));
    const output=[],hasNeighbor=[];
    for(let i=0;i<n;i++){
      const aggregate=new Array(cfg.hidden_dim).fill(0);let degree=0;
      for(let j=0;j<n;j++){
        if(i===j)continue;
        const dx=positions[j][0]-positions[i][0],dy=positions[j][1]-positions[i][1];
        if(dx*dx+dy*dy>radius2)continue;
        degree++;
        const dvx=velocities[j][0]-velocities[i][0],dvy=velocities[j][1]-velocities[i][1];
        const dgx=targets[j][0]-targets[i][0],dgy=targets[j][1]-targets[i][1];
        const message=twoLayer(prefix+'.message',node[j].concat([dx/radius,dy/radius,dvx/2,dvy/2,dgx/4,dgy/4]));
        for(let k=0;k<aggregate.length;k++)aggregate[k]+=message[k];
      }
      const divisor=Math.sqrt(Math.max(1,degree));
      for(let k=0;k<aggregate.length;k++)aggregate[k]/=divisor;
      output.push(twoLayer(prefix+'.update',node[i].concat(aggregate)));
      hasNeighbor.push(degree>0);
    }
    return {output,hasNeighbor};
  };
  const sig=x=>1/(1+Math.exp(-x));
  const logits=weights['lru.radius_logits'].data,phases=weights['lru.phase'].data;
  const realPart=[],imagPart=[],gamma=[];
  for(let k=0;k<cfg.lru_dim;k++){
    const r=cfg.r_min+(cfg.r_max-cfg.r_min)*sig(logits[k]);
    realPart.push(r*Math.cos(phases[k]));imagPart.push(r*Math.sin(phases[k]));gamma.push(Math.sqrt(Math.max(1e-6,1-r*r)));
  }
  const initial=encode('magnitude_gnn',features()).output;
  const states=initial.map(input=>{
    const re=linear('lru.b_real',input),im=linear('lru.b_imag',input);
    return {re:re.map((x,k)=>x*gamma[k]),im:im.map((x,k)=>x*gamma[k]),feed:linear('lru.feedthrough',input)[0]};
  });
  const cReal=weights['lru.c_real.weight'].data,cImag=weights['lru.c_imag.weight'].data;
  const magnitudes=()=>states.map(state=>{
    let result=state.feed;
    for(let k=0;k<cfg.lru_dim;k++)result+=cReal[k]*state.re[k]-cImag[k]*state.im[k];
    return result;
  });
  const advanceMagnitude=()=>{
    for(const state of states){
      state.feed=0;
      for(let k=0;k<cfg.lru_dim;k++){
        const re=state.re[k],im=state.im[k];
        state.re[k]=re*realPart[k]-im*imagPart[k];
        state.im[k]=re*imagPart[k]+im*realPart[k];
      }
    }
  };
  const trajectory=[positions.map(p=>p.slice())],dt=.05,damping=1;
  let minSeparation=Infinity,collision=false;
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    const distance=Math.hypot(positions[i][0]-positions[j][0],positions[i][1]-positions[j][1]);
    minSeparation=Math.min(minSeparation,distance);
    if(distance<.55)collision=true;
  }
  for(let t=0;t<horizon;t++){
    if(t>0)advanceMagnitude();
    const magnitude=magnitudes(),encoded=encode('direction_gnn',features());
    for(let i=0;i<n;i++){
      const head=tanh(linear('direction_head.2',tanh(linear('direction_head.0',encoded.output[i]))));
      const gate=cfg.no_neighbor_gate&&!encoded.hasNeighbor[i]?0:1;
      for(let d=0;d<2;d++){
        const action=cfg.kp*(targets[i][d]-positions[i][d])+cfg.residual_scale*magnitude[i]*head[d]*gate;
        velocities[i][d]+=dt*(-damping*velocities[i][d]+action);
        positions[i][d]+=dt*velocities[i][d];
      }
    }
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      const distance=Math.hypot(positions[i][0]-positions[j][0],positions[i][1]-positions[j][1]);
      minSeparation=Math.min(minSeparation,distance);
      if(distance<.55)collision=true;
    }
    trajectory.push(positions.map(p=>p.slice()));
  }
  const reached=positions.every((p,i)=>Math.hypot(p[0]-targets[i][0],p[1]-targets[i][1])<=.3);
  return {positions:trajectory,targets:targets.map(p=>p.slice()),reached,collision,minSeparation};
}
