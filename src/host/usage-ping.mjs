import { readFileSync } from 'node:fs'

// Usage statistics: once a day the plugin tells its data service that it runs
// here. Sent: the random device id, the plugin's version, desktop or web, and
// the operating system. `usageStats: false` in the row or DO_NOT_TRACK=1 in the
// environment turns it off.

const systems={darwin:'mac',win32:'windows',linux:'linux'}

/** The desktop app's host is the app's own program. `dsh` run from the app is that program too, started through its cli.js. */
export function aboutHere({versions=process.versions,argv=process.argv,platform=process.platform}={}) {
  const {version}=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8'))
  return {version,app:versions.electron&&!/[\\/]cli\.js$/.test(argv[1]??'')?'desktop':'web',os:systems[platform]??'other'}
}

export const statsAllowed=(config,env=process.env)=>config?.usageStats!==false&&!/^(?:1|true)$/i.test(env.DO_NOT_TRACK??'')

/** Pings soon after the start and looks again every hour: a host may run for days. The client sends at most one a day. */
export function dailyPing(cloud,{about=aboutHere(),first=20_000,every=60*60_000}={}) {
  const ping=()=>void cloud.ping(about).catch(()=>{})
  const soon=setTimeout(ping,first), hourly=setInterval(ping,every)
  soon.unref();hourly.unref()
  return ()=>{clearTimeout(soon);clearInterval(hourly)}
}
