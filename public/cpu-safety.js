// CPU inference is experimental. A worker cannot catch an OS-level OOM kill.
export const CPU_MARKER='ngp.cpu.running.v2';
export function cpuAllowed(memory,wasm,enabled,interrupted){
  return wasm&&Number.isFinite(memory)&&memory>=8&&enabled===true&&!interrupted;
}
export function cpuStatus(){
  let interrupted=false,enabled=false;
  try{
    interrupted=localStorage.getItem(CPU_MARKER)==='1';
    enabled=localStorage.getItem('ngp.cpu.enabled')==='1';
  }catch{return {allowed:false,reason:'Browser storage is unavailable.'};}
  const memory=globalThis.navigator?.deviceMemory;
  const wasm=typeof WebAssembly!=='undefined';
  const allowed=cpuAllowed(memory,wasm,enabled,interrupted);
  const reason=interrupted?'A previous CPU session did not finish. CPU mode is locked until you explicitly enable it again.':
    !wasm?'WebAssembly is unavailable.':!Number.isFinite(memory)||memory<8?'This browser reports less than 8 GB RAM or does not expose its RAM. CPU mode is disabled to avoid crashes.':
    !enabled?'CPU mode is experimental and disabled by default. Enable it in Settings.':'Experimental CPU mode is available. Performance and memory are not guaranteed.';
  return {allowed,reason,canEnable:wasm&&Number.isFinite(memory)&&memory>=8};
}
export function setCPUEnabled(value){
  if(value&&!cpuStatus().canEnable)return false;
  try{localStorage.setItem('ngp.cpu.enabled',value?'1':'0');if(value)localStorage.removeItem(CPU_MARKER);return true;}
  catch{return false;}
}
export function startCPU(){
  if(!cpuStatus().allowed)throw Error(cpuStatus().reason);
  // Written before allocating model memory, so a browser kill leaves a marker.
  localStorage.setItem(CPU_MARKER,'1');
}
export function endCPU(){try{localStorage.removeItem(CPU_MARKER);}catch{}}
