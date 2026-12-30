import React,{useEffect,useRef,useState} from 'react'
import {savePicture,sharePicture,type SharedPicture} from './share-image'

/** A picture on its way out: shown as it will be seen, already on the clipboard where that is allowed, and saved only when asked. */
export function ShareDialog({picture,close}:{picture:SharedPicture;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null), pressedOutside=useRef(false), pressed=useRef(false)
  const [url,setUrl]=useState(''), [note,setNote]=useState('正在生成图片…'), [busy,setBusy]=useState(false)
  useEffect(()=>{const node=dialog.current;node?.showModal();return ()=>node?.close()},[])
  useEffect(()=>{
    let shown='',gone=false
    void picture.image.then(async image=>{
      if(gone)return
      setUrl(shown=URL.createObjectURL(image))
      setNote('正在复制…')
      const copied=await picture.copied
      // What was pressed meanwhile has an answer of its own.
      if(!gone&&!pressed.current)setNote(copied?'图片已复制，可以直接粘贴':'没能自动复制')
    }).catch(()=>{if(!gone)setNote('图片没有生成')})
    return ()=>{gone=true;if(shown)URL.revokeObjectURL(shown)}
  },[picture])
  async function run(work:()=>Promise<string>){
    pressed.current=true
    setBusy(true)
    setNote(await work())
    setBusy(false)
  }
  const copy=()=>run(async()=>await sharePicture(picture.name,picture.image).copied?'图片已复制，可以直接粘贴':'复制没成功，可以改用“保存图片”')
  return <dialog ref={dialog} className="share" aria-labelledby="ta-share" onClose={close}
    onPointerDown={e=>{pressedOutside.current=e.target===e.currentTarget}} onClick={e=>{if(pressedOutside.current&&e.target===e.currentTarget)close()}}>
    <header><h2 id="ta-share">分享</h2><button type="button" aria-label="关闭" onClick={close}>×</button></header>
    <div className="share-picture" tabIndex={0} aria-busy={!url}>{url&&<img src={url} alt={picture.name.replace(/\.png$/,'')}/>}</div>
    <footer><span role="status">{note}</span>
      <button type="button" disabled={!url||busy} onClick={()=>void run(()=>savePicture(picture))}>保存图片</button>
      <button type="button" className="primary" disabled={!url||busy} onClick={()=>void copy()}>复制图片</button></footer>
  </dialog>
}
