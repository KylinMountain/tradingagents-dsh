import React from 'react'
import {askToNotify,autoStore,useNotifyPermission} from './auto-store'
import {PageAlert} from './PageAlert'
import {createScreenAutoClient,screenAlert,screenNotification} from './screen-auto'
import {checkedAt} from './watch-auto'

const client=createScreenAutoClient()
const store=autoStore({name:'screen-auto',read:client.read,seen:client.seen,note:screenNotification})
export const markScreensSeen=store.markSeen, useScreenAuto=store.use, screenAutoNews=store.news, wantScreens=store.want, useScreensWanted=store.useWanted

/** Beside a daily run while the browser does not let its news through: one turned on in the conversation was never pressed for. */
export function AllowNotices(){
  const state=useNotifyPermission()
  return state==='default'?<button type="button" className="screen-allow" onClick={askToNotify}>允许系统通知</button>:state==='denied'?<small>系统通知未允许</small>:null
}

/** Above every page until it is opened or put away: a rule run by itself has something to tell. */
export function ScreenAlert({open}:{open:()=>void}){
  const said=screenAlert(useScreenAuto())
  return said&&<PageAlert label="自动筛选" at={said.at} time={checkedAt(said.at)} name={said.name} text={said.text} open={open} seen={()=>void markScreensSeen(said.at)}/>
}
