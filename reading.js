/* Navigation remembers opened chapters on this device, never claims completion. */
(() => {
 const topics=['adapt','predict','learn','optimize'];
 const questions={adapt:'How can control adapt before the network is fully identified?',predict:'When does sharing more forecasts stop helping?',learn:'Can a learned policy preserve stability?',optimize:'Can we learn faster updates that still converge?'};
 const current=location.pathname.split('/').pop().replace('.html','');
 let visited=[];try{const v=JSON.parse(localStorage.getItem('slc-opened')||'[]');if(Array.isArray(v))visited=v.filter(x=>topics.includes(x));if(topics.includes(current)&&!visited.includes(current))visited.push(current);localStorage.setItem('slc-opened',JSON.stringify(visited));}catch{}
 document.querySelectorAll('[data-topic],.gateway').forEach(a=>{const name=a.dataset.topic||a.getAttribute('href').replace('.html','');if(visited.includes(name)){a.classList.add('was-opened');a.title='Previously opened on this device';}});
 function revealHash(){let target=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(!target)return;for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;}
 addEventListener('hashchange',revealHash);revealHash();
 const next=document.querySelector('.next-chapter');if(next){const preferred=next.dataset.nextTopic;const selected=!visited.includes(preferred)?preferred:topics.find(t=>t!==current&&!visited.includes(t))||preferred;next.href=selected+'.html';next.querySelector('.next-label').textContent=(visited.includes(selected)?'Revisit · ':'Next · ')+selected[0].toUpperCase()+selected.slice(1);next.querySelector('strong').textContent=questions[selected];}
})();
