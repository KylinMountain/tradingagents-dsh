import React from 'react'
import {autoStore} from './auto-store'
import {PageAlert} from './PageAlert'
import {createScreenAutoClient,screenAlert,screenNotification} from './screen-auto'
import {checkedAt} from './watch-auto'

const client=createScreenAutoClient()
const store=autoStore({name:'screen-auto',read:client.read,seen:client.seen,note:screenNotification})
export const markScreensSeen=store.markSeen, useScreenAuto=store.use, screenAutoNews=store.news, wantScreens=store.want, useScreensWanted=store.useWanted

/** Above every page until it is opened or put away: a rule run by itself has something to tell. */
export function ScreenAlert({open}:{open:()=>void}){
  const said=screenAlert(useScreenAuto())
  return said&&<PageAlert label="自动筛选" at={said.at} time={checkedAt(said.at)} name={said.name} text={said.text} open={open} seen={()=>void markScreensSeen(said.at)}/>
}
