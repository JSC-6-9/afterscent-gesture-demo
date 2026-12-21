const el=id=>document.getElementById(id)
export function interfaceControls(settings,refresh,layout){
 const panel=el('panel'),quality=el('quality'),gear=el('settings')
 const defaults=[['light','顶部主光',0,200,100],['exposure','曝光',40,160,100],
 ['gas','臭气浓度',0,300,100],['beam','丁达尔光束',0,200,100],['flies','苍蝇数量',0,6,6]]
 const sliders=defaults.map(([key,label,min,max,initial])=>{
  const line=document.createElement('label')
  line.innerHTML='<b></b>'+label+'<input type="range" min="'+min+'" max="'+max+'" value="'+initial+'" aria-label="'+label+'">'
  el('sliders').append(line)
  const input=line.querySelector('input')
  function update(){
   const n=input.valueAsNumber
   line.querySelector('b').textContent=n+(key==='flies'?'':'%')
   input.style.setProperty('--pct',100*(n-min)/(max-min)+'%')
   settings[key].value=key==='flies'?n:n/100
   refresh(key)
  }
  input.oninput=update;update()
  return ()=>{input.value=initial;update()}
 })
 function reveal(open){
  panel.hidden=!open;gear.setAttribute('aria-expanded',open)
  layout()
 }
 const narrow=matchMedia('(max-width:940px),(max-height:580px)')
 narrow.addEventListener('change',()=>reveal(!narrow.matches))
 gear.onclick=()=>reveal(panel.hidden)
 reveal(!narrow.matches)
 let previous='balanced'
 function sync(){
  const ray=quality.value==='ray'
  if(!ray)previous=quality.value
  el('trace').setAttribute('aria-pressed',ray)
  el('live').setAttribute('aria-pressed',!ray)
  el('reflect').disabled=ray
 }
 function choose(value){
  if(quality.value===value)return
  quality.value=value;quality.dispatchEvent(new Event('change'))
 }
 quality.addEventListener('change',sync);sync()
 el('trace').onclick=()=>choose('ray')
 el('live').onclick=()=>choose(previous)
 el('reflect').onchange=()=>{settings.reflections.value=el('reflect').checked;refresh('reflections')}
 el('reset').onclick=()=>{
  sliders.forEach(reset=>reset());el('reflect').checked=true;el('reflect').onchange()
  choose('balanced')
 }
 window.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return
  if(e.code==='KeyH'){document.body.classList.toggle('clean');layout()}
  if(e.key==='Escape'&&narrow.matches)reveal(false)
 })
}
