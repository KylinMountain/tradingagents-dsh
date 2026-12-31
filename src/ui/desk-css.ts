/** The colour of each seat's icon, wherever the seats are drawn. */
export const roleColours=`.role-icon{--r:var(--accent);color:var(--r);background:color-mix(in srgb,var(--r) 18%,transparent)}
  .role-icon[data-role=desk_analyst]{--r:var(--flow)}.role-icon[data-role=bull_researcher]{--r:var(--up)}.role-icon[data-role=bear_researcher]{--r:var(--down)}
  .role-icon[data-role=research_manager]{--r:var(--val)}.role-icon[data-role=trader]{--r:var(--market)}.role-icon[data-role=aggressive_analyst]{--r:var(--up)}
  .role-icon[data-role=neutral_analyst]{--r:var(--muted)}.role-icon[data-role=conservative_analyst]{--r:var(--market)}.role-icon:is([data-role=risk_judge],[data-role=reviewer]){--r:var(--fin)}`
export const deskCss = `
.ta-terminal .desk-space{
  background:radial-gradient(110% 460px at 50% 0,var(--glow),transparent),var(--paper);color:var(--ink);
  scrollbar-color:var(--zero) transparent;
  [data-tone=up]{color:var(--up)}[data-tone=down]{color:var(--down)}
  [data-family=flow]{--c:var(--flow)}[data-family=market]{--c:var(--market)}[data-family=fin]{--c:var(--fin)}
  ${roleColours}
  [data-family=val]{--c:var(--val)}[data-family=news]{--c:var(--news)}[data-family=brd]{--c:var(--brd)}[data-family=hold]{--c:var(--hold)}
}
.ta-terminal .desk{
  container:desk/inline-size;min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;padding:10px clamp(10px,1vw,18px) 20px;font-variant-numeric:tabular-nums;
  button{border-radius:4px;background:transparent}
  .desk-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 18px;padding:2px 4px 10px;color:var(--muted);font-size:13px}
  .desk-head h1{font:700 26px/1.1 var(--mono);color:var(--ink);letter-spacing:0}
  .desk-head button{margin-left:auto;border-color:transparent;color:var(--accent);padding-inline:0}
  .desk-ask{position:sticky;top:-10px;z-index:3;display:flex;align-items:center;gap:10px;padding:0 12px;margin-bottom:8px;background:var(--head);border:1px solid var(--line);border-radius:5px;font-family:var(--mono)}
  .desk-ask:focus-within{border-color:var(--accent)}
  .desk-ask>span{color:var(--accent);font-weight:700;font-size:16px}
  .desk-ask input:not([type=radio],[type=checkbox]){flex:1;border:0;background:none;box-shadow:none;outline:0;padding:0;min-height:46px;font-size:16px}
  .desk-ask input::placeholder{color:var(--muted)}
  .desk-ask button{border-color:transparent;color:var(--accent);font-weight:700;min-height:44px}
  .desk-stale{margin-bottom:8px;color:var(--warning);font-size:13px}.desk-stale button{padding:4px 10px;color:var(--ink)}
  .desk-grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px}
  .panel{--c:var(--accent);grid-column:span 4;min-width:0;display:flex;flex-direction:column;background:var(--surface);border:1px solid var(--line);border-radius:5px;overflow:hidden;scroll-margin:60px;transition:border-color .3s,box-shadow .3s}
  .panel[data-family=flow]{--c:var(--flow)}.panel[data-family=fin]{--c:var(--fin)}.panel[data-family=val]{--c:var(--val)}.panel[data-family=news]{--c:var(--news)}.panel[data-family=brd]{--c:var(--brd)}.panel[data-family=hold]{--c:var(--hold)}
  .panel[data-family]>header{background:linear-gradient(90deg,var(--c),transparent 75%) 0 100%/100% 2px no-repeat,var(--head)}
  .panel[data-lit]{border-color:var(--c);box-shadow:0 0 0 1px var(--c),0 0 32px color-mix(in srgb,var(--c) 38%,transparent)}
  .panel[data-panel=GP],.panel[data-panel=TEAM]{grid-column:span 8}
  .panel[data-panel=TEAM]{grid-row:span 2}.panel[data-panel=HLD]{grid-column:1/-1}
  .desk-grid[data-empty] .panel{grid-column:1/-1}
  .panel>header{display:flex;align-items:center;gap:10px;min-height:34px;background:var(--head);padding-right:12px}
  .panel>header>b{align-self:stretch;padding:0 9px;font:700 12.5px/34px var(--mono);background:var(--c);color:var(--on)}
  .panel h2{font-size:14.5px;font-weight:600;letter-spacing:0;white-space:nowrap}
  .panel>header>span{margin-left:auto;font-size:12px;color:var(--muted);text-align:right}
  .panel-body{flex:1;display:flex;flex-direction:column;gap:10px;padding:11px 12px 12px}
  .asked{color:var(--muted);font-family:var(--mono);font-size:13px;overflow-wrap:anywhere}.asked::before{content:"> ";color:var(--accent)}
  .answer{font-size:16px;line-height:1.7;overflow-wrap:anywhere;max-height:360px;overflow:auto}
  .answer[data-live]>:last-child::after{content:"";display:inline-block;width:8px;height:1em;margin-left:3px;vertical-align:-2px;background:var(--accent);animation:ta-caret 1s step-end infinite}
  .step{color:var(--muted);font-size:13px}.step:last-of-type{color:var(--ink)}
  .ticker{margin:0;border-radius:4px}
  .desk-examples{display:flex;flex-wrap:wrap;gap:8px}.desk-examples button{padding:10px 14px}
  .tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:auto}
  .tags button{font-size:12.5px;padding:4px 8px;border-color:color-mix(in srgb,var(--c) 45%,transparent);color:var(--muted);transition:background .3s,color .3s}
  .tags button[data-lit]{background:var(--c);color:var(--on);font-weight:650;border-color:var(--c)}
  .desk-foot{padding:12px 4px 0;font-size:12px;color:var(--muted)}
}
.ta-terminal :is(.desk,.stream,.quote){
  font-variant-numeric:tabular-nums;
  button{border-radius:4px;background:transparent}
  .source{border:0;padding:6px 0;color:var(--muted);font-size:12px}
  .desk-chart{display:grid;gap:6px;flex:1;grid-template-rows:auto minmax(270px,1fr) auto}
  .desk-read{display:flex;flex-wrap:wrap;gap:2px 14px;font:12.5px/1.6 var(--mono);color:var(--muted)}
  .desk-read i{display:inline-block;width:12px;height:3px;margin-right:5px;vertical-align:3px;background:var(--market)}.desk-read i[data-line=b]{background:var(--fin)}.desk-read i[data-line=c]{background:var(--val)}
  .desk-plot{position:relative;min-width:0;min-height:0}.desk-plot svg{position:absolute;inset:0;display:block;touch-action:pan-y;animation:desk-draw .9s ease-out both}
  .desk-plot text{fill:var(--muted);font:11.5px var(--mono)}
  .desk-plot path{fill:none}.desk-plot .grid{stroke:var(--grid)}.desk-plot .cross{stroke:var(--ink);stroke-dasharray:2 3;opacity:.7}
  .desk-plot g[data-tone]{stroke:currentColor;fill:currentColor}.desk-plot rect{stroke:none}.desk-plot .volume{opacity:.45}
  .desk-plot .average{stroke:var(--market);stroke-width:1.8;stroke-linejoin:round}.desk-plot .average[data-line=b]{stroke:var(--fin)}.desk-plot .average[data-line=c]{stroke:var(--val)}
  .desk-plot .close path{stroke-dasharray:3 3;opacity:.75}.desk-plot .close text{fill:var(--on);stroke:none;font-weight:700}
  .desk-team{position:relative;flex:1;display:flex;justify-content:space-between;gap:clamp(12px,3.4cqi,60px);min-height:380px}
  .desk-team canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .team-col{position:relative;flex:1 1 0;min-width:0;max-width:156px;display:flex;flex-direction:column;justify-content:space-evenly;gap:6px}
  .team-col[data-column=evidence]{flex:0 0 100px}
  .kind,.team-col button{display:flex;align-items:center;flex-wrap:wrap;gap:0 6px;min-height:36px;padding:5px 9px;border:1px solid var(--line);border-radius:4px;background:var(--head);text-align:left;font-size:13px;line-height:1.35;transition:opacity .3s,border-color .3s}
  .kind{border-right:5px solid var(--c);font-weight:600}.kind[data-off]{opacity:.35}
  .kind[data-uncited]{color:var(--muted);border-style:dashed;border-right-style:solid;border-right-color:var(--line)}.kind small{font-size:11px;font-weight:400}
  .team-col button strong{font-weight:600;flex:1;min-width:0}
  .team-col .role-icon{width:24px;height:24px;border-radius:6px}.team-col .role-icon svg{width:15px;height:15px}
  .kind-icon{display:grid;color:var(--c)}.kind-icon svg{width:15px;height:15px}
  .team-col button{position:relative;padding-inline:8px}.team-col button em{position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:var(--muted);opacity:.5}
  .team-col button[data-state=done] em{background:var(--down);opacity:1}
  .team-col button[data-state=live]{border-color:var(--accent);animation:ta-breathe 1.8s ease-in-out infinite}
  .team-col button[data-state=live] em{background:var(--accent);opacity:1;animation:ta-pulse 1.2s ease-in-out infinite}
  .team-col button[data-state=wait] strong{color:var(--muted)}
  .team-col button[data-state=stopped]{border-style:dashed;border-color:var(--zero);background:var(--surface);color:var(--muted)}.team-col button[data-state=stopped] em{background:none;border:1.5px solid var(--muted);opacity:1}
  .team-col button small{flex-basis:100%;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;font-size:11.5px}
  .team-col:not([data-column=analysts]) button{min-height:88px;align-content:center}.team-col:not([data-column=analysts]) button small{-webkit-line-clamp:3}
  .balance,.facts{margin:0;display:grid;gap:11px}.balance dd,.facts dd{margin:0}
  .balance div{display:grid;grid-template-columns:78px minmax(0,1fr) 86px;gap:8px;align-items:center;font-size:13px}
  .balance dd:nth-of-type(1){position:relative;height:14px;background:linear-gradient(90deg,transparent calc(50% - .5px),var(--zero) 0 calc(50% + .5px),transparent 0),var(--track);border-radius:2px}
  .balance i{position:absolute;inset-block:0;border-radius:2px;background:currentColor;transition:width .8s,left .8s}
  .balance dd:nth-of-type(2){text-align:right;font:12.5px var(--mono)}
  .range p{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.range p:first-child{justify-content:start;color:var(--muted);font-size:12.5px}
  .range b,.breadth b{font-size:26px;line-height:1.1;color:var(--ink)}
  .range-bar{position:relative;height:14px;margin:12px 6px 8px;border-radius:3px;background:linear-gradient(90deg,color-mix(in srgb,var(--val) 25%,var(--track)),var(--val))}
  .range-bar i{position:absolute;top:-4px;width:6px;height:22px;margin-left:-3px;border-radius:2px;background:var(--ink);box-shadow:0 0 0 2px var(--surface)}
  .facts{grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr));gap:5px 18px;font-size:13px}.facts div{display:flex;justify-content:space-between;gap:8px;border-top:1px solid var(--grid);padding-top:5px}
  /* A range of prices is twice as long as a figure. */
  .facts[data-ranges]{grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}
  .facts dt{color:var(--muted);white-space:nowrap}.facts dd{font-family:var(--mono);white-space:nowrap}
  [data-bar]{background:var(--fin)}[data-bar=profit]{background:var(--pale)}
  header [data-bar]{display:inline-block;width:9px;height:9px;border-radius:2px;margin:0 4px 0 8px}
  .growth{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:4px}
  .growth button{border-color:transparent;padding:4px 0;display:grid;gap:4px;justify-items:center;font-size:12.5px}.growth strong{font-weight:500;color:var(--muted)}
  .growth-bars{display:flex;justify-content:center;gap:3px;width:100%;height:124px;background:linear-gradient(var(--zero),var(--zero)) 0 50%/100% 1px no-repeat}
  .growth-bars>span{flex:0 1 44px;min-width:0;display:flex;flex-direction:column-reverse;align-items:center;height:62px;gap:2px}
  .growth-bars>span[data-sign=down]{flex-direction:column;margin-top:62px}
  .growth-bars i{width:62%;border-radius:2px;flex:none}.growth-bars small{font:11px var(--mono);color:var(--ink);white-space:nowrap}
  .breadth p{font-size:13px;color:var(--muted)}.breadth div{height:10px;margin-top:6px;border-radius:2px;overflow:hidden;background:var(--down)}.breadth div i{display:block;height:100%;background:var(--up);border-right:2px solid var(--surface)}
  .boards{display:flex;flex-wrap:wrap;gap:6px}.boards button{font-size:12.5px;padding:4px 8px;border-color:color-mix(in srgb,var(--brd) 45%,transparent)}
  .news{display:grid;gap:7px}.news button{text-align:left;border:0;border-left:3px solid var(--c);border-radius:0;padding:4px 0 4px 10px;font-size:13.5px}
  .balance dt small{display:block;font-size:11px}
  .chips{list-style:none;margin:12px 0;padding:0;display:grid;gap:2px;font:12px var(--mono)}
  .chips li{display:grid;grid-template-columns:118px minmax(0,1fr) 44px;gap:8px;align-items:center;color:var(--muted)}
  .chips b{height:9px;background:var(--track);border-radius:2px;overflow:hidden}.chips i{display:block;height:100%;background:currentColor;border-radius:2px}
  .chips em{font-style:normal;text-align:right;color:var(--ink)}.chips span{text-align:right;white-space:nowrap}
  .chips li[data-tone=up] i{background:var(--up)}.chips li[data-tone=down] i{background:var(--down)}
  .chips li[data-close]{color:var(--ink)}.chips li[data-close] span::after{content:' ◂ 收盘';color:var(--muted);font-family:inherit}
  .breadth[data-chips] div{background:var(--track)}
  .indices{width:100%;border-collapse:separate;border-spacing:2px;font-size:12.5px}.indices th{font-weight:500;text-align:left;white-space:nowrap}.indices thead th{color:var(--muted);font-size:11.5px}
  .indices :is(td,thead th:not(:first-child)){text-align:right;padding:4px 6px}.indices td{font-family:var(--mono);white-space:nowrap;border-radius:3px}
  .indices [data-heat=up]{background:color-mix(in srgb,var(--up) var(--heat),transparent)}.indices [data-heat=down]{background:color-mix(in srgb,var(--down) calc(var(--heat)*.8),transparent)}
  .traded{display:grid;gap:7px;min-width:0;border-top:1px solid var(--line);padding-top:10px}.traded:first-child{border-top:0;padding-top:0}
  .traded header{display:flex;align-items:baseline;gap:8px}.traded h4{margin:0;font-size:13px;font-weight:600}.traded small{font-size:11.5px;color:var(--muted);font-weight:400}.traded header .source{margin-left:auto;padding:0}
  .traded ul{list-style:none;margin:0;padding:0;display:grid;gap:7px}.traded li{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:10px;align-items:baseline;font-size:13px}
  .traded li+li{border-top:1px solid var(--grid);padding-top:7px}.traded li p{margin:0;overflow-wrap:anywhere;line-height:1.5}.traded li p small{display:block;line-height:1.55}.traded time{font:12px var(--mono);color:var(--muted)}
  .traded li b{font:500 12.5px var(--mono);white-space:nowrap;text-align:right}.traded li b small{display:block}.traded em{font-style:normal;margin-left:10px}.traded li p span{display:inline-block;margin-right:12px}
  .traded .facts{grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr))}
  .traded footer{display:flex;align-items:baseline;gap:10px}.traded-now{display:flex;align-items:baseline;gap:9px;margin:0}.traded-now b{font-size:20px;line-height:1.1}
  .traded figure{margin:0;min-width:0}.traded svg{display:block;width:100%;height:54px;overflow:visible}.traded path{fill:none;stroke:var(--c);stroke-width:1.8;stroke-linejoin:round;vector-effect:non-scaling-stroke}
  .traded figcaption{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 10px;margin-top:5px;font:11.5px var(--mono);color:var(--muted)}
  .holders{width:100%;border-collapse:collapse;font-size:13px}.holders thead th{color:var(--muted);font-size:11.5px}.holders tr+tr :is(th,td),.holders tbody tr:first-child :is(th,td){border-top:1px solid var(--grid)}
  .holders :is(th,td){padding:5px 0 5px 10px;font-weight:400;text-align:right;white-space:nowrap}.holders td{font-family:var(--mono);font-size:12.5px}.holders :is(th):first-child{padding-left:0;width:99%;text-align:left;white-space:normal;overflow-wrap:anywhere;line-height:1.4}
  .holders mark{display:inline-block;margin-left:6px;padding:0 5px;border-radius:3px;font-size:11px;line-height:17px;white-space:nowrap;color:var(--ink);background:color-mix(in srgb,var(--c) 34%,transparent)}
  .holders tr[data-left]{color:var(--muted)}.holders tr[data-left] mark{color:var(--muted);background:none;box-shadow:inset 0 0 0 1px var(--line)}
  .breadth[data-holders] div{background:var(--track)}.breadth[data-holders] div i{background:var(--c)}
  .holder-counts p{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 10px;font-size:13px;color:var(--muted)}.holder-counts b{font-size:19px;color:var(--ink)}
  .holder-counts ol{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:6px;height:64px;align-items:end}
  .holder-counts li{display:grid;gap:3px;justify-items:center;font:11px var(--mono);color:var(--muted)}.holder-counts i{width:min(100%,34px);border-radius:2px 2px 0 0;background:color-mix(in srgb,var(--c) 55%,var(--track))}.holder-counts li:last-child i{background:var(--c)}
  .plain{margin:0;padding:0;list-style:none;display:grid;gap:4px;font-size:12.5px;color:var(--muted)}
  .news p{border-left:3px solid var(--c);padding:4px 0 4px 10px;font-size:13.5px}
}
.ta-terminal .desk-space .figure{display:inline;font-weight:600;padding:0 3px;border:0;border-radius:3px;border-bottom:2px solid var(--c);background:color-mix(in srgb,var(--c) 28%,transparent);color:var(--ink)}
.ta-terminal .desk-space textarea::placeholder{color:var(--muted)}
.ta-terminal:not([data-narrow=true]) .desk-space :is(.conversation,.composer-inner){width:min(100% - 56px,1120px)}
.ta-terminal[data-narrow=true] .desk-space .assistant>.mark{display:none}
.ta-terminal .desk-space [data-evidence-gaps]{margin-top:10px}
.ta-terminal .stream{
  container:stream/inline-size;display:grid;gap:12px;margin-top:12px;
  .stream-card,.speech{background:var(--surface);border:1px solid var(--line);border-radius:6px;overflow:hidden;animation:stream-in .5s cubic-bezier(.2,.7,.2,1) both}
  .stream-card>header{display:flex;align-items:center;gap:10px;min-height:36px;padding-right:12px;background:var(--head)}
  .stream-card>header>b{align-self:stretch;padding:0 10px;font:700 12.5px/36px var(--mono);background:var(--c,var(--accent));color:var(--on)}
  .stream-card[data-family]>header{background:linear-gradient(90deg,var(--c),transparent 75%) 0 100%/100% 2px no-repeat,var(--head)}
  .stream-card h3{font-size:15px;font-weight:600;letter-spacing:0;white-space:nowrap}.stream-card>header>span{margin-left:auto;font-size:12px;color:var(--muted);text-align:right}
  .stream-card>header>em,.note-by em{flex:none;font-size:11px;font-style:normal;line-height:18px;padding:0 6px;border-radius:3px;border:1px solid color-mix(in srgb,var(--c,var(--accent)) 60%,transparent);color:var(--ink)}
  .shelf{font-size:13px;color:var(--muted)}p.shelf{display:flex;flex-wrap:wrap;align-items:center;gap:7px}
  .shelf b{font-weight:500;color:var(--ink);padding:2px 9px;border-radius:4px;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);animation:stream-in .4s ease-out both}
  .shelf summary{cursor:pointer;min-height:32px;line-height:32px}
  .stream-body{padding:12px}.stream-body[data-split]{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:18px}
  .stream-view{min-width:0;display:flex;flex-direction:column;gap:12px}.stream-notes{min-width:0;display:flex;flex-direction:column;gap:12px;border-left:1px solid var(--line);padding-left:18px}
  .original{max-height:240px;overflow:auto;display:grid;gap:12px;align-content:start;font-size:13px;line-height:1.65;color:var(--muted);overflow-wrap:anywhere}
  .note+.original{max-height:170px;border-top:1px solid var(--line);padding-top:12px}
  .original h4{margin:0 0 3px;font-size:12.5px;font-weight:600;color:var(--ink)}.original small{display:block;margin:0 0 3px;font-size:12px}.original p{margin:0;font-size:inherit;line-height:inherit;white-space:pre-line}.original summary{cursor:pointer}
  .original .evidence-facts{margin:0;padding:0;list-style:none;display:grid;gap:3px}.original a{color:var(--accent)}
  .stream-view :is(.news,.growth)>button[aria-pressed=true]:not(:only-child){background:color-mix(in srgb,var(--c,var(--accent)) 12%,transparent)}
  .desk-chart{grid-template-rows:auto 280px auto;flex:none}
  .note{animation:stream-in .4s ease-out both;font-size:14px;line-height:1.65}.note-by{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--muted);margin-bottom:3px}
  .note-by strong,.speech header strong{color:var(--ink);font-weight:600}.role-icon{width:20px;height:20px;border-radius:5px}.role-icon svg{width:13px;height:13px}
  :is(.note-by,.speech header)>span:not(.role-icon){color:var(--accent)}
  .draft{color:color-mix(in srgb,var(--ink) 74%,var(--surface))}.draft i{display:inline-block;width:7px;height:1em;margin-left:2px;vertical-align:-2px;background:var(--accent);animation:ta-caret 1s step-end infinite}
  .list-spans{display:flex;flex-wrap:wrap;gap:6px;button{padding:3px 10px;font-size:12.5px;border:1px solid var(--line);color:var(--muted)}button[aria-pressed=true]{color:var(--ink);border-color:var(--c)}}
  .list-sides{display:grid;gap:12px 28px}.list-sides[data-both]{grid-template-columns:repeat(2,minmax(0,1fr))}.list-sides p{margin:0 0 8px;font-size:12.5px}.list-sides .balance div{grid-template-columns:112px minmax(0,1fr) 78px}
  .stream-act>.eyebrow{margin:4px 0 7px}.stream-act[data-kind=debate]>div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .speech{padding:11px 14px 13px;font-size:14px;line-height:1.7;overflow-wrap:anywhere}.speech header{display:flex;align-items:center;gap:8px;margin-bottom:5px;font-size:12.5px}
  .speech[data-role=bull_researcher]{border-top:3px solid var(--up)}.speech[data-role=bear_researcher]{border-top:3px solid var(--down)}.speech .source{margin-left:auto}
  .speech[data-stopped]{border:1px dashed var(--zero);border-top-width:3px;background:none;color:var(--muted)}.speech[data-stopped] header :is(strong,span){color:var(--muted)}
  .speech ul{margin:8px 0 0;padding-left:17px;color:var(--muted);display:grid;gap:5px;font-size:13px}
}
@keyframes stream-in{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
@container stream (max-width:700px){.ta-terminal .stream{
  .stream-body[data-split],.list-sides[data-both],.stream-act[data-kind=debate]>div{grid-template-columns:minmax(0,1fr)}
  .stream-notes{border-left:0;border-top:1px solid var(--line);padding:12px 0 0}
  .stream-card[data-kind=team]>header>span{display:none}
  .holder-counts ol{gap:2px}.holder-counts li{font-size:10px}
  .indices :is(th,td):nth-child(6){display:none}.indices :is(td,thead th:not(:first-child)){padding-inline:3px}.indices{font-size:12px}
}}
@container stream (max-width:640px){.ta-terminal .stream{
  .desk-team{gap:12px}.team-col[data-column=evidence]{flex:0 0 58px}
  .kind,.team-col button{padding:4px 5px;font-size:12px;min-height:40px}.team-col button small{display:none}.kind-icon{display:none}.team-col .role-icon{width:20px;height:20px}.team-col button{padding:5px 4px}.team-col button strong{flex:1 0 100%;font-size:11.5px}.team-col button{position:relative}.team-col button em{position:absolute;top:4px;right:4px;width:6px;height:6px}
  .growth{gap:2px}.growth-bars{gap:1px}.growth-bars small{font-size:9px;letter-spacing:-.06em}
}}
@keyframes desk-draw{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}
@container desk (max-width:1080px){.ta-terminal .desk{
  .panel{grid-column:span 6}.panel[data-panel=ANS],.panel[data-panel=GP],.panel[data-panel=TEAM],.panel:is([data-panel=NEWS],[data-panel=HLD]){grid-column:1/-1}
}}
@container desk (max-width:640px){.ta-terminal .desk{
  .panel{grid-column:1/-1}.answer{max-height:none}.tags button{min-height:36px;padding:6px 10px}
  .desk-head{gap:2px 12px;font-size:12.5px}.desk-head h1{font-size:22px}
  .panel[data-panel=TEAM]>header>span{display:none}
  .desk-team{gap:12px}.team-col[data-column=evidence]{flex:0 0 58px}
  .kind,.team-col button{padding:4px 5px;font-size:12px;min-height:40px}.team-col button small{display:none}.kind-icon{display:none}.team-col .role-icon{width:20px;height:20px}.team-col button{padding:5px 4px}.team-col button strong{flex:1 0 100%;font-size:11.5px}
  .team-col button{position:relative}.team-col button em{position:absolute;top:4px;right:4px;width:6px;height:6px}
  .growth-bars small{font-size:10px}
}}
`
