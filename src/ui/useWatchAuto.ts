import {askToNotify,autoStore} from './auto-store'
import {autoNotification,createAutoClient} from './watch-auto'

const client=createAutoClient()
const store=autoStore({name:'watch-auto',read:client.read,seen:client.seen,note:autoNotification})
/** Turns the check on or off. */
export function turnAuto(enabled:boolean){
  if(enabled)askToNotify()
  return store.set(()=>client.turn(enabled))
}
export const markAutoSeen=store.markSeen, useWatchAuto=store.use, watchAutoNews=store.news, wantWatchlist=store.want, useWatchlistWanted=store.useWanted
