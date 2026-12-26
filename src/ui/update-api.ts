// A newer version of the plugin. The Host asks an npm registry about once an hour
// and says which version runs and whether a newer one can be installed; the
// panel reads that and marks it in the bar.
import {DataRefusal,parseUpdate,type UpdateState} from './data-api.ts'

/** How a plugin is updated: there is no button for it, so the steps are spelled out as the README does. */
export const updateSteps='桌面版：侧边栏「插件」→ 移除本插件 →「添加插件」→ 输入 tradingagents-dsh →「安装」→「立即启用」；已有研究不会丢。'

export function createUpdateClient(request:typeof fetch=(url,options)=>fetch(url,options)) {
  return {
    /** Nothing when the Host does not know its version, or is one from before it looked for newer ones. */
    async read(signal?:AbortSignal):Promise<UpdateState|undefined> {
      const deadline=AbortSignal.timeout(12_000)
      const response=await request('/api/tradingagents/data?update=1',{credentials:'same-origin',cache:'no-store',
        signal:signal?AbortSignal.any([signal,deadline]):deadline})
      if(response.status===401||response.status===403)throw new DataRefusal(response.status===401?'UNAUTHORIZED':'FORBIDDEN')
      const raw=await response.json().catch(()=>null)
      if(!response.ok||raw?.ok!==true)throw Error('暂时读不到版本信息。')
      return parseUpdate(raw.update)
    },
  }
}
