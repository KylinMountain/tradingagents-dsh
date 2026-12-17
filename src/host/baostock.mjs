import { mkdtemp, rm } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const runner = fileURLToPath(new URL('../../providers/baostock_runner.py', import.meta.url))
const maxOutput = 48_000

export function baoStockPort(getSubprocess, python) {
  return {
    configured: () => typeof python === 'string' && isAbsolute(python) && !!getSubprocess(),
    async fetch({symbol,start,asOf}, requestSignal) {
      const service=getSubprocess()
      const signal=AbortSignal.any([requestSignal,AbortSignal.timeout(18_000)])
      const dir=await mkdtemp(join(tmpdir(),'ta-baostock-'))
      let child
      try{
        signal.throwIfAborted()
        const env=Object.fromEntries(Object.keys(process.env).map(key=>[key,undefined]))
        Object.assign(env,{HOME:dir,USERPROFILE:dir,TMPDIR:dir,TMP:dir,TEMP:dir,
          XDG_CONFIG_HOME:dir,XDG_DATA_HOME:dir,XDG_CACHE_HOME:dir,LANG:'C.UTF-8'})
        child=service.spawn({
          argv:[python,'-I','-B',runner],cwd:dir,env,signal,graceMs:1000,
          stdio:{stdin:{data:JSON.stringify({symbol,start,end:asOf})+'\n'},
            stdout:{maxBytes:maxOutput},stderr:{maxBytes:2048}},
        })
        // The provider owns termination. The host owns the absolute request deadline.
        let onAbort
        const stopped=new Promise((_,reject)=>{
          onAbort=()=>reject(signal.reason)
          signal.addEventListener('abort',onAbort,{once:true})
          if(signal.aborted)onAbort()
        })
        let outcome
        try{outcome=await Promise.race([child.done,stopped])}
        finally{signal.removeEventListener('abort',onAbort)}
        if(outcome.exitCode!==0||outcome.signal)throw Error('BaoStock failed')
        const stdout=child.collected.stdout?.readFrom(0)
        if(!stdout||stdout.lossy||Buffer.byteLength(stdout.text)>maxOutput)throw Error('Invalid BaoStock reply')
        const data=JSON.parse(stdout.text)
        if(data?.version!==1)throw Error('Invalid BaoStock reply')
        if(Object.keys(data).sort().join()==='error,version'){
          if(data.error==='NO_BARS')return null
          if(data.error==='SDK_UNAVAILABLE')throw Object.assign(Error('BaoStock SDK not installed'),{code:'BAOSTOCK_SDK_UNAVAILABLE'})
        }
        if(Object.keys(data).sort().join()!=='bars,end,start,symbol,version'||data.symbol!==symbol||
          data.start!==start||data.end!==asOf||!Array.isArray(data.bars)||
          data.bars.some(bar=>!bar||typeof bar.date!=='string'||bar.date<start))
          throw Error('Invalid BaoStock reply')
        signal.throwIfAborted()
        return data.bars
      }finally{
        if(child){
          child.terminate()
          // Do not remove the dedicated cwd while a known child might still use it.
          if(await child.waitForExit(AbortSignal.timeout(2000)).catch(()=>false))
            await rm(dir,{recursive:true,force:true})
        }else await rm(dir,{recursive:true,force:true})
      }
    },
  }
}
