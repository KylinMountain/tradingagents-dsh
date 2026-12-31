/** The sheets: the daily digests and the research reports. One cover, titled sections, tinted slabs. */
export const sheetCss=`
.ta-terminal .sheet{
  container:sheet/inline-size;color:var(--ink);font-size:15px;line-height:1.75;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;
  [data-tone=up]{color:var(--up)}[data-tone=down]{color:var(--down)}
  [data-family=flow]{--c:var(--flow)}[data-family=market]{--c:var(--market)}[data-family=fin]{--c:var(--fin)}
  [data-family=val]{--c:var(--val)}[data-family=news]{--c:var(--news)}[data-family=brd]{--c:var(--brd)}[data-family=hold]{--c:var(--hold)}
  h4{margin:0 0 10px;font-size:16px;font-weight:700}
  ol,ul{margin:0;padding:0;list-style:none}
  .fig{font-weight:650;white-space:nowrap}
  .cover{position:relative;isolation:isolate;overflow:hidden;color:#fff;padding:clamp(22px,4cqi,40px) var(--side) clamp(20px,3cqi,30px);
    background:linear-gradient(104deg,#0b1830,#16345f 55%,#2b5b96);
    [data-tone=up]{color:#ffb0a4}[data-tone=down]{color:#86e2b4}}
  .cover[data-sky]::before{content:"";position:absolute;z-index:-1;left:0;top:0;width:clamp(300px,46cqi,620px);aspect-ratio:1;border-radius:50%;
    background:var(--sun);-webkit-mask:radial-gradient(closest-side,#000b,#0008 24%,#0004 54%,transparent);mask:radial-gradient(closest-side,#000b,#0008 24%,#0004 54%,transparent);
    transform:translate(var(--sx),var(--sy));transition:transform 1s cubic-bezier(.3,.7,.2,1),background .8s}
  .cover[data-sky=dawn]{--sun:#ffa75c;--sx:58cqi;--sy:12%;background:linear-gradient(104deg,#111a38,#3a3a68 55%,#a3604f)}
  .cover[data-sky=noon]{--sun:#8cc4ff;--sx:62cqi;--sy:-46%}
  .cover[data-sky=dusk]{--sun:#ff7a4d;--sx:70cqi;--sy:4%;background:linear-gradient(104deg,#101a36,#3b2f5f 55%,#94404c)}
  .cover[data-sky=night]{--sun:#b9c4ff;--sx:72cqi;--sy:-58%;background:linear-gradient(104deg,#080d20,#161c47 55%,#3a3474)}
  .cover-line{display:flex;align-items:center;flex-wrap:wrap;gap:6px 11px;font-size:15px;color:#dbe7fb;
    >i{width:11px;height:11px;border-radius:50%;background:#dca54a}>span:first-of-type{font-weight:700;color:#fff}}
  .cover button{border-color:#ffffff4d;background:#ffffff14;color:#fff;border-radius:999px;padding:4px 13px;font-size:12.5px}
  .cover button:hover:not(:disabled){border-color:#fff;background:#ffffff29}.cover button:focus-visible{outline-color:#fff}
  .cover-line>button,.cover-actions,.report-actions{margin-left:auto}.cover-actions{display:flex;gap:7px}.report-actions{display:flex;align-items:center;gap:7px;font-size:12.5px}
  .cover h2{margin:10px 0 8px;font-size:clamp(38px,8.4cqi,80px);line-height:1.12;font-weight:800;letter-spacing:-.01em;-webkit-text-stroke:.016em currentColor;paint-order:stroke fill;text-shadow:0 2px 18px #0000003d}
  .cover h2 time{font-size:.52em;font-weight:500;letter-spacing:0;-webkit-text-stroke:0;color:#dbe7fb;margin-left:.12em}
  .cover-sub{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:16px;font-weight:600;color:#c3daff}
  .cover-note{font-size:16px;font-weight:700}
  .editions{display:flex;flex-wrap:wrap;gap:8px 22px;margin-top:20px;>div{display:flex;flex-wrap:wrap;align-items:center;gap:7px}small{color:#dbe7fb;margin-right:2px}}
  .cover .editions button[aria-pressed=true]{background:#fff;border-color:#fff;color:#14264a;font-weight:600}
  .cover-chart{position:absolute;z-index:-1;inset:24% 34px 26% 38%;
    svg{display:block;width:100%;height:100%;overflow:visible;-webkit-mask:linear-gradient(90deg,transparent,#000 45%);mask:linear-gradient(90deg,transparent,#000 45%);animation:desk-draw 1.2s ease-out both}
    .area{fill:#7fb4ff1f}.line{fill:none;stroke:#8fc0ff;stroke-width:2.2;stroke-linejoin:round;opacity:.75}
    i{position:absolute;right:-4px;width:9px;height:9px;margin-top:-4.5px;border-radius:50%;background:#dca54a;box-shadow:0 0 0 5px #dca54a40}
    small{position:absolute;right:0;bottom:-30px;font-size:11.5px;color:#c3daff}}
  .cover-facts{display:flex;flex-wrap:wrap;gap:12px clamp(18px,3.4cqi,38px);margin:22px 0 0;
    dt{font-size:12.5px;color:#c3daff}dd{margin:0;font-size:clamp(18px,2.4cqi,23px);font-weight:700;line-height:1.35;white-space:nowrap}}
  .sheet-body{display:grid;grid-template-columns:minmax(0,1fr);gap:28px;padding:26px var(--side) 28px}
  .digest{display:grid;gap:30px}
  .sheet-section{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;
    >header{display:flex;flex-wrap:wrap;align-items:center;gap:2px 11px;padding-left:16px;position:relative}
    >header::before{content:"";position:absolute;left:0;top:7px;height:24px;width:5px;border-radius:3px;background:var(--gilt)}
    h3{font-size:24px;line-height:1.55;font-weight:750;letter-spacing:0;color:var(--title)}
    >header small{font-size:12px;font-weight:650;letter-spacing:.14em}>header p{font-size:13px;color:var(--muted);flex-basis:100%}>h4{margin:4px 0 -4px}}
  .slab{--edge:var(--zero);min-width:0;padding:17px 20px 18px;border:1px solid color-mix(in srgb,var(--edge) 32%,transparent);border-radius:12px;background:color-mix(in srgb,var(--edge) var(--wash),var(--surface))}
  .slab:not([data-tint]),.slab[data-tint=plain]{background:var(--surface)}
  .slab[data-tint=gold]{--edge:var(--gilt);border-left:5px solid var(--edge);background:var(--cream)}
  .slab[data-tint=steel]{--edge:var(--steel);--wash:10%}.slab[data-tint=rose]{--edge:var(--rose)}.slab[data-tint=up]{--edge:var(--up)}.slab[data-tint=down]{--edge:var(--down)}
  .slab:is([data-tint=up],[data-tint=down])>h4{color:var(--edge)}
  .slab:is([data-tint=up],[data-tint=down])>h4::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:9px;background:currentColor}
  .points{counter-reset:point;display:grid;gap:13px;
    >li{counter-increment:point;position:relative;padding-left:36px}
    >li::before{content:counter(point);position:absolute;left:0;top:2px;width:23px;height:23px;border-radius:50%;display:grid;place-items:center;background:var(--gilt);color:var(--on);font-size:12.5px;font-weight:700;line-height:1}
    >li:only-child{padding-left:0}>li:only-child::before{display:none}
    strong{display:block;font-size:16.5px;font-weight:700;line-height:1.6}li>p{color:var(--soft)}}
  .points+h4{margin-top:20px}
  .dots{display:grid;gap:10px;>li{position:relative;padding-left:17px}>li::before{content:"";position:absolute;left:1px;top:.75em;width:6px;height:6px;border-radius:50%;background:var(--edge,var(--gilt));opacity:.75}}
  .pair,.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
  .cards{strong{display:block;font-size:16px;font-weight:700;line-height:1.55}p{margin-top:6px;font-size:14px;line-height:1.7;color:var(--soft)}>li:last-child:nth-child(odd){grid-column:1/-1}}
  .prose{display:grid;gap:9px;h4{margin:8px 0 0}}
  .evidence-links{display:flex;flex-wrap:wrap;gap:6px;margin-top:7px;
    button{--k:var(--c,var(--steel));border:0;border-radius:999px;padding:2px 11px;font-size:12px;font-weight:600;line-height:1.7;background:color-mix(in srgb,var(--k) 13%,var(--surface));color:color-mix(in srgb,var(--k) 62%,var(--ink))}
    button:hover{background:color-mix(in srgb,var(--k) 24%,var(--surface))}}
  .audit-line{margin:0}.slab .audit-line{margin-top:10px}
  .claims-fold{margin-top:12px;summary{cursor:pointer;color:var(--muted);font-size:13px}.points{margin-top:12px}}
  .sources{margin:0;padding-top:16px;border-top:1px solid var(--line);font-size:13px}
  .stance-pill{background:var(--accent)}.stance-pill[data-stance=bullish]{background:var(--up)}.stance-pill[data-stance=bearish]{background:var(--down)}.stance-pill[data-stance=neutral]{background:var(--muted)}
  .sheet-foot{padding-top:16px;border-top:1px solid var(--line);font-size:12.5px;color:var(--muted)}
}
.ta-terminal .sheet[data-published-report]{--side:clamp(16px,3.2vw,36px);margin-top:18px;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--sheet)}
.ta-terminal .sheet[data-plain]{--side:0px;.sheet-body{padding-block:8px}h3{font-size:20px}}
.ta-terminal .sheet:is([data-digest],[data-market]){--side:max(18px,calc((100cqi - 1000px)/2));min-height:100%;background:var(--sheet)}
.ta-terminal .detail-page:is([data-view=briefs],[data-view=market]){padding:0;.page-body{max-width:none;min-height:100%}}
.ta-terminal :is(.sheet[data-market],.board-trend,.book-figures,.trade-figures){
  .stats{margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:12px;
    >.slab{padding:13px 16px 14px;background:var(--surface)}
    dt{font-size:13px;color:var(--muted);line-height:1.5}dd{margin:0;font-size:22px;font-weight:700;line-height:1.4;white-space:nowrap}
    .stat-note{font-size:12.5px;font-weight:400;color:var(--muted);white-space:normal;line-height:1.5}}
  .breadth-bar{background:var(--surface);
    >div{display:flex;gap:3px;height:16px;border-radius:4px;overflow:hidden}
    >div i{min-width:2px;background:var(--zero)}>div i[data-tone=up]{background:var(--up)}>div i[data-tone=down]{background:var(--down)}
    ul{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 18px;margin-top:10px;font-size:14px}
    li b{font-size:22px;font-weight:700}li small{color:var(--muted);font-size:12.5px}li:not([data-tone]){color:var(--muted)}}
  .trend-table{background:var(--surface);overflow-x:auto;padding:12px 14px}
  .market-state{display:grid;gap:6px;p{margin:0;line-height:1.7}p:first-child{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px}
    strong{font-size:24px;font-weight:700}span{font-size:13.5px;color:var(--muted)}}
  .state-history p{margin:8px 0 0;font-size:13px}.trend-table .stat-note{margin:8px 0 0;font-size:12.5px;color:var(--muted)}
  .indices{width:100%;border-collapse:separate;border-spacing:3px;font-size:13.5px;
    th{font-weight:500;text-align:left;white-space:nowrap}thead th{color:var(--muted);font-size:12px}th small{color:var(--muted)}
    :is(td,thead th:not(:first-child)){text-align:right;padding:5px 8px}td{font-family:var(--mono);white-space:nowrap;border-radius:4px}
    [data-heat=up]{background:color-mix(in srgb,var(--up) var(--heat),transparent)}[data-heat=down]{background:color-mix(in srgb,var(--down) calc(var(--heat)*.8),transparent)}}
  .breadth-bar .stat-note{margin-top:8px;font-size:12.5px;color:var(--muted)}
  .chart{margin:0;background:var(--surface);
    figcaption{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 18px}
    figcaption strong{font-size:15px;font-weight:700}
    .chart-read{display:flex;flex-wrap:wrap;gap:2px 14px;font-size:13px;color:var(--muted);
      time{font-family:var(--mono);color:var(--ink)}b{font-family:var(--mono);font-size:14px;color:var(--ink)}
      [data-tone=up] b{color:var(--up)}[data-tone=down] b{color:var(--down)}}
    .chart-plot{position:relative;height:132px;margin-top:10px}.chart-plot[data-below]{height:176px}
    svg{display:block;width:100%;height:100%;overflow:visible}
    svg rect{fill:var(--steel)}svg rect[data-tone=up]{fill:var(--up)}svg rect[data-tone=down]{fill:var(--down)}
    svg .chart-band,svg .chart-hit{fill:transparent}svg g[data-at] .chart-band{fill:color-mix(in srgb,var(--ink) 7%,transparent)}
    svg g[data-live] rect:not(.chart-band,.chart-hit){fill-opacity:.42}
    .chart-top,.chart-bottom,.chart-mean-label{position:absolute;left:0;padding:0 4px;font:11px var(--mono);color:var(--muted);background:color-mix(in srgb,var(--surface) 88%,transparent);border-radius:3px;pointer-events:none}
    .chart-top{top:0}.chart-bottom{bottom:0}.chart-mean-label{left:auto;right:0;transform:translateY(-110%)}
    .chart-axis{display:flex;justify-content:space-between;margin-top:5px;font:11px var(--mono);color:var(--muted)}}
  .chart-base,.chart-mean{fill:none;stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
  .chart-mean{stroke:var(--muted);stroke-dasharray:4 3}
  .index-tiles{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(212px,1fr));gap:12px;
    >.slab{padding:13px 16px 14px;background:var(--surface);display:grid;gap:4px;align-content:start}
    .tile-name{font-size:13px;color:var(--muted);display:flex;justify-content:space-between;gap:8px}.tile-name small{font-size:12px}
    .tile-price{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-family:var(--mono)}
    .tile-price b{font-size:22px;font-weight:700}.tile-price span{font-size:14px;font-weight:600}
    .tile-line{position:relative;height:54px;margin-top:4px;color:var(--steel);cursor:crosshair}
    .tile-line[data-tone=up]{color:var(--up)}.tile-line[data-tone=down]{color:var(--down)}
    .tile-line svg{display:block;width:100%;height:100%;overflow:visible}
    .tile-path{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
    .tile-line i{position:absolute;top:0;bottom:0;width:1px;background:var(--muted);pointer-events:none}
    .tile-read{font-size:12px;color:var(--muted);min-height:2.9em;line-height:1.45}.tile-read b,.tile-read time{font-family:var(--mono);font-weight:600}
    .tile-spans{margin:0;display:flex;justify-content:space-between;gap:8px;padding-top:7px;border-top:1px solid var(--line);
      dt{font-size:11.5px;color:var(--muted)}dd{margin:0;font:600 13px var(--mono)}}}
  .chart-table{>summary{cursor:pointer;font-size:13.5px;color:var(--muted);padding:2px 0}&[open]>summary{margin-bottom:10px}}
  .digest>.chart-table{margin-top:4px}
}
.ta-terminal :is(.board-trend[data-board],.book-figures,.trade-figures){display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin:10px 0 18px;font-variant-numeric:tabular-nums;
  [data-tone=up]{color:var(--up)}[data-tone=down]{color:var(--down)}
  .slab{min-width:0;padding:14px 16px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
  .stats{grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px;>.slab{padding:9px 13px 10px}dd{font-size:19px}.stat-note{font-size:12px}}
  .chart{.chart-read{margin:0}.chart-axis,.chart-plot{margin-left:58px}.chart-plot{height:210px;cursor:crosshair}
    .trend-line{color:var(--steel)}.trend-line[data-tone=up]{color:var(--up)}.trend-line[data-tone=down]{color:var(--down)}
    .trend-line path{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
    .trend-dot{position:absolute;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:var(--ink);box-shadow:0 0 0 2px var(--surface);pointer-events:none}
    .trend-mark{position:absolute;right:100%;padding-right:8px;font:11px/1 var(--mono);color:var(--muted);white-space:nowrap;transform:translateY(-50%);pointer-events:none}}
  .brief-note{margin:0;line-height:1.6}
}
@container sheet (max-width:680px){.ta-terminal .sheet{
  .pair,.cards{grid-template-columns:minmax(0,1fr)}
  .cover-chart{inset:30% 14px 42% 34%;opacity:.35;small{display:none}}.report-actions{margin-left:0;flex-basis:100%;flex-wrap:wrap;button{white-space:nowrap}[role=status]{order:1;flex-basis:100%}}
  .sheet-section h3{font-size:21px}.slab{padding:14px 15px 15px}.points>li:not(:only-child){padding-left:32px}
}}
`
