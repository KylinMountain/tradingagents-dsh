import {bullBox,bullShapes} from './bull-path.ts'
import {reportFile} from './research-activity.ts'
import {palette,shareContent,shareLayout,shareScale,type ShareMark} from './share-layout.ts'
import type {TerminalRun} from './terminal-model.ts'

/** The report's picture on a canvas, and its two ways out: the clipboard and a file. */

function draw(ctx:CanvasRenderingContext2D,mark:ShareMark){
  switch(mark.kind){
    case 'cover':{
      const wash=ctx.createLinearGradient(mark.x,mark.y+mark.h*.1,mark.x+mark.w,mark.y+mark.h*.9)
      palette.cover.forEach((color,i)=>wash.addColorStop([0,.55,1][i],color))
      ctx.fillStyle=wash
      ctx.fillRect(mark.x,mark.y,mark.w,mark.h)
      break
    }
    case 'box':{
      const inset=mark.edge?.75:0
      ctx.beginPath()
      ctx.roundRect(mark.x+inset,mark.y+inset,mark.w-inset*2,mark.h-inset*2,mark.r)
      ctx.fillStyle=mark.color
      ctx.fill()
      if(mark.edge){ctx.strokeStyle=mark.edge;ctx.lineWidth=1.5;ctx.stroke()}
      break
    }
    case 'text':
      ctx.font=mark.font
      ctx.letterSpacing=(mark.spacing??0)+'px'
      ctx.fillStyle=mark.color
      ctx.fillText(mark.text,mark.x,mark.y)
      break
    case 'spark':{
      // The line comes out of the dark on its left, as it does on the page.
      const ink=ctx.createLinearGradient(mark.x,0,mark.x+mark.w,0), line=new Path2D()
      ink.addColorStop(0,palette.spark+'00');ink.addColorStop(.45,palette.spark)
      line.addPath(new Path2D(mark.path),new DOMMatrix([mark.w/100,0,0,mark.h/100,mark.x,mark.y]))
      ctx.globalAlpha=mark.alpha
      ctx.strokeStyle=ink;ctx.lineWidth=4;ctx.lineJoin='round'
      ctx.stroke(line)
      for(const [radius,color] of [[13,palette.dot+'40'],[6.5,palette.dot]] as const){
        ctx.beginPath()
        ctx.arc(mark.x+mark.w,mark.y+mark.h*mark.end/100,radius,0,Math.PI*2)
        ctx.fillStyle=color
        ctx.fill()
      }
      ctx.globalAlpha=1
      break
    }
    case 'bull':
      ctx.save()
      ctx.translate(mark.x,mark.y);ctx.scale(mark.size/bullBox.size,mark.size/bullBox.size);ctx.translate(-bullBox.x,-bullBox.y)
      ctx.fillStyle=palette.iconInk
      for(const shape of bullShapes)ctx.fill(new Path2D(shape))
      ctx.restore()
  }
}

/** The report as a PNG, drawn at twice its size so its text is sharp on a phone. */
export async function drawReport(run:TerminalRun):Promise<Blob>{
  const content=shareContent(run), canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{alpha:false})
  if(!content||!ctx)throw new Error('NO_PICTURE')
  const layout=shareLayout(content,(text,font)=>{ctx.font=font;return ctx.measureText(text).width})
  // Sizing a canvas clears it, and its scale with it.
  canvas.width=layout.width*shareScale;canvas.height=layout.height*shareScale
  ctx.scale(shareScale,shareScale)
  ctx.fillStyle=palette.sheet
  ctx.fillRect(0,0,layout.width,layout.height)
  for(const mark of layout.marks)draw(ctx,mark)
  const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/png'))
  if(!blob)throw new Error('NO_PICTURE')
  return blob
}

export function saveFile(blob:Blob,name:string){
  const url=URL.createObjectURL(blob), a=document.createElement('a')
  a.href=url;a.download=name
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
const copyImage=async(image:Promise<Blob>)=>navigator.clipboard.write([new ClipboardItem({'image/png':image})])

/**
 * One press: the picture goes to the clipboard where that is allowed, and to a file always.
 * The clipboard comes first and is handed the picture while it is still being drawn: it is
 * granted to the page in front, at the press, and saving may bring up a window of its own.
 */
export async function shareReport(run:TerminalRun,{draw=drawReport,copy=copyImage,save=saveFile}={}):Promise<string>{
  const image=draw(run), copied=await copy(image).then(()=>true,()=>false)
  try{save(await image,reportFile(run).replace(/\.md$/,'.png'))}catch{return '图片没有生成'}
  return copied?'图片已复制，已保存':'这里不能复制图片，已保存'
}
