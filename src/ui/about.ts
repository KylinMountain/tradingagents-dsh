/** Who keeps the plugin, where it lives and where to say what went wrong. Each link opens outside the app. */
export const aboutLinks:readonly {name:string;note:string;links:readonly {text:string;href:string}[]}[]=[
  {name:'官网',note:'',links:[{text:'ta.xiruistar.cn',href:'https://ta.xiruistar.cn/'}]},
  {name:'项目主页',note:'开源，非商业用途免费',links:[{text:'github.com/KylinMountain/tradingagents-dsh',href:'https://github.com/KylinMountain/tradingagents-dsh'}]},
  {name:'维护者',note:'',links:[
    {text:'kose2livs@gmail.com',href:'mailto:kose2livs@gmail.com'},
    {text:'github.com/KylinMountain',href:'https://github.com/KylinMountain'},
  ]},
  {name:'反馈问题',note:'写上插件版本，贴上「研究过程」的最后几行，更容易查到原因',links:[{text:'在 GitHub 提一个 issue',href:'https://github.com/KylinMountain/tradingagents-dsh/issues/new'}]},
]
/** The users' QQ group: its number and the link its code holds. */
export const qqGroup={number:'895962111',href:'https://qm.qq.com/q/NX9AcspY8E'} as const
