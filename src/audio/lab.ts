import { IslandAudio, categories, type AudioState, type Surface } from './index'
import { loops, seconds, type Sound } from './dsp'
import { defaultVolumes } from './mixer'

const audio=new IslandAudio()
const $=(id:string)=>document.getElementById(id)!
const el=<T extends keyof HTMLElementTagNameMap>(tag:T,parent:HTMLElement,text='')=>{
  const node=document.createElement(tag)
  node.textContent=text
  parent.append(node)
  return node
}
const labels:Record<Sound,string>={
  mantaWing:"金鳐振翼",deepCall:"深海远鸣",wreck:"船板吱响",
  drySand:'干沙',wetSand:'湿沙',wood:'木栈桥',paved:'铺装路',indoor:'室内地板',shallow:'浅水',wade:'涉水',
  drySandRun:'干沙跑步',wetSandRun:'湿沙跑步',woodRun:'栈桥跑步',pavedRun:'铺装路跑步',
  indoorRun:'室内跑步',shallowRun:'浅水跑步',wadeRun:'涉水跑步',
  swish:'持续拨水',swimStroke:'游泳划水',splashIn:'身体入水',splashOut:'上岸滴水',underwater:'水下底噪',bubbles:'吐气泡',
  wave:'潟湖浪与回流',reef:'远礁浪声',piles:'浪拍木桩',breeze:'海风',palm:'棕榈叶',bush:'阔叶灌木',bird:'日间鸟鸣',crickets:'夜间蟋蟀',
  motor:'电机',tyreSand:'沙路轮胎',tyreWood:'木桥轮胎',tyrePaved:'铺装路轮胎',clatter:'过板缝',rattle:'悬挂颠簸',
  buggyStart:'启动开关',buggyBrake:'刹车',buggyHorn:'喇叭',jumpLand:'跳跃落地',doorOpen:'玻璃移门',
  koel:'噪鹃',heron:'苍鹭',tern:'黑枕燕鸥',waterhen:'白胸苦恶鸟',turnstone:'翻石鹬',bat:'狐蝠',wingsLarge:'大鸟扑翅',wingsSmall:'小鸟扑翅',
}
const groups:[string,Sound[]][]=[
  ['步行',['drySand','wetSand','wood','paved','indoor','shallow','wade']],
  ['跑步',['drySandRun','wetSandRun','woodRun','pavedRun','indoorRun','shallowRun','wadeRun']],
  ['游泳与潜水',['swish','swimStroke','splashIn','splashOut','underwater','bubbles']],
  ['海岸与林间',['wave','reef','piles','breeze','palm','bush','bird','crickets']],
  ['飞鸟',['koel','heron','tern','waterhen','turnstone','bat','wingsLarge','wingsSmall']],
  ['电瓶车',['motor','tyreSand','tyreWood','tyrePaved','clatter','rattle','buggyStart','buggyBrake','buggyHorn']],
  ['其他动作',['jumpLand','doorOpen']],
]
let scene=false, running=false, vehicleOn=false, fixed=false, active:HTMLElement|undefined
let state:AudioState
let vehicle:NonNullable<AudioState['vehicle']>
function reset() {
  state={dt:1/60,position:[0,1.65,0],forward:[0,0,-1],mode:'walk',speed:2.4,surface:'drySand',
    waterDepth:0,underwater:false,shoreDistance:4,shoreDirection:[.8,-.6],stiltsNear:0,
    foliage:.34,foliageKind:.8,gust:.32,indoor:0,night:0}
  vehicle={position:[3,0,-2],speed:4.5,throttle:.6,steer:0,surface:'wood',occupied:false}
  vehicleOn=false;fixed=false
}
reset()
async function unlock() {
  await audio.unlock()
  running=true
  $('unlock').textContent='声音已开启'
}
async function toggle(on:boolean) {
  await unlock()
  scene=on
  audio.setSceneEnabled(on)
  $('scene').textContent=on?'暂停场景':'播放场景'
  $('scene').classList.toggle('active',on)
  if(on){active?.classList.remove('active'); $('playing').textContent=''}
}
$('unlock').onclick=unlock
$('scene').onclick=()=>toggle(!scene)
$('mute').onclick=()=>{
  audio.muted=!audio.muted
  $('mute').textContent=audio.muted?'取消静音':'静音'
}
for(const [title,names] of groups) {
  el('h3',$('sounds'),title)
  const group=el('div',$('sounds'))
  group.className='group'
  for(const name of names) {
    const b=el('button',group,labels[name])
    b.dataset.sound=name
    el('span',b,seconds[name].toFixed(2)+' 秒'+((loops as readonly string[]).includes(name)?' · 循环':'')).className='time'
    b.onclick=async()=>{
      await toggle(false)
      active?.classList.remove('active')
      active=b;b.classList.add('active')
      $('playing').textContent=labels[name]
      audio.preview(name)
    }
  }
}
const volumes=categories.map(key=>defaultVolumes[key])
function controls() {
  const box=$('controls')
  box.replaceChildren()
  let block:HTMLElement
  function group(name:string) {
    el('h3',box,name);block=el('div',box);block.className='controls'
  }
  function range(name:string,v:number,write:(x:number)=>void,lo=0,hi=1,step=.01) {
    const line=el('label',block,name), out=el('output',line), input=el('input',line)
    Object.assign(input,{type:'range',min:lo,max:hi,step,value:v})
    input.oninput=()=>{out.value=input.value; write(+input.value)}
    out.value=String(+v.toFixed(4))
  }
  function flag(name:string,v:boolean,write:(x:boolean)=>void) {
    const input=el('input',el('label',block,name))
    input.type='checkbox';input.checked=v;input.onchange=()=>write(input.checked)
  }
  function select<T extends string>(name:string,v:T,items:Record<T,string>,write:(x:T)=>void) {
    const select=el('select',el('label',block,name))
    for(const key in items) el('option',select,items[key]).value=key
    select.value=v;select.onchange=()=>write(select.value as T)
  }
  function vector(name:string,v:number[],limit:number) {
    v.forEach((x,i)=>range(name+' '+(v.length===2?'XZ':'XYZ')[i],x,n=>v[i]=n,-limit,limit,limit>1?.1:.01))
  }
  const surfaces:Record<Surface,string>={drySand:'干沙',wetSand:'湿沙',wood:'栈桥',paved:'铺装路',indoor:'室内',shallow:'浅水'}
  group('人物与视角')
  select('模式',state.mode,{walk:'行走',air:'腾空',swim:'游泳',fly:'飞行',drive:'驾驶',ride:'乘车'},v=>state.mode=v)
  select('地面',state.surface,surfaces,v=>state.surface=v)
  range('移动速度',state.speed,v=>state.speed=v,0,10,.05)
  range('脚下水深',state.waterDepth,v=>state.waterDepth=v,0,3)
  flag('耳朵在水下',state.underwater,v=>state.underwater=v)
  flag('固定帧间隔',fixed,v=>fixed=v)
  range('帧间隔（秒）',state.dt,v=>state.dt=v,.001,.1,.001)
  vector('位置',state.position,650)
  vector('朝向',state.forward,1)
  group('周围环境')
  range('离岸距离',state.shoreDistance,v=>state.shoreDistance=v,0,180,.5)
  vector('岸线方向',state.shoreDirection,1)
  range('木桩密度',state.stiltsNear,v=>state.stiltsNear=v)
  range('植被密度',state.foliage,v=>state.foliage=v)
  range('阔叶 → 棕榈',state.foliageKind,v=>state.foliageKind=v)
  range('阵风',state.gust,v=>state.gust=v)
  range('室内程度',state.indoor,v=>state.indoor=v)
  range('夜色',state.night,v=>state.night=v)
  group('附近车辆')
  flag('启用电瓶车',vehicleOn,v=>vehicleOn=v)
  flag('坐在车上',vehicle.occupied,v=>vehicle.occupied=v)
  select('轮下路面',vehicle.surface,surfaces,v=>vehicle.surface=v)
  range('车速',vehicle.speed,v=>vehicle.speed=v,0,12,.05)
  range('油门',vehicle.throttle,v=>vehicle.throttle=v,-1,1)
  range('转向',vehicle.steer,v=>vehicle.steer=v,-1,1)
  vector('车辆位置',vehicle.position,650)
  group('场景音量')
  categories.forEach((key,i)=>range(['脚步与动作','水声','风声','虫鸟','车辆'][i],volumes[i],
    v=>{volumes[i]=v;audio.setVolume(key,v)}))
}
controls()
const presets:[string,Partial<AudioState>][]=[
  ['沙滩漫步',{}],['栈桥夜跑',{surface:'wood',speed:5.5,night:1,stiltsNear:1}],
  ['涉水',{waterDepth:.54,speed:1.12}],['潜泳',{mode:'swim',waterDepth:2,underwater:true}],
  ['棕榈林',{gust:.88,foliage:1,foliageKind:1,shoreDistance:38,speed:0}],
  ['水屋内',{surface:'indoor',indoor:1,stiltsNear:1}],['电瓶车',{mode:'drive'}],
]
for(const [title,preset] of presets) el('button',$('presets'),title).onclick=()=>{
  reset();Object.assign(state,preset)
  if(state.mode==='drive') vehicleOn=vehicle.occupied=true
  controls();void toggle(true)
}
let last=performance.now()
function frame(time:number) {
  if(running) {
    if(scene) audio.update({...state,vehicle:vehicleOn?vehicle:undefined,dt:fixed?state.dt:(time-last)/1000})
    const report='合成 '+audio.readyCount+' / '+audio.totalCount+'　·　声部 '+audio.voiceCount+' / 32'
    if($('status').textContent!==report) $('status').textContent=report
  }
  last=time
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.addEventListener('pagehide',()=>audio.dispose(),{once:true})
