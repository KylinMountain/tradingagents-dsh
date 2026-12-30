export const terminalCss = `
.ta-terminal{
  position:relative;min-width:0;height:100%;min-height:0;display:grid;grid-template:auto minmax(0,1fr)/minmax(0,1fr);
  background:var(--paper);color:var(--ink);font:14px/1.55 system-ui,sans-serif;
  *{box-sizing:border-box} h1,h2,h3,p{margin:0} h1,h2,h3{font-weight:540;letter-spacing:-.02em}
  button,input,textarea{font:inherit;color:inherit;min-width:0}
  button{cursor:pointer;border:1px solid var(--line);border-radius:9px;background:var(--surface);padding:6px 11px}
  button{transition:border-color .15s,background .15s,color .15s,transform .08s}
  button:hover:not(:disabled){border-color:var(--accent)}
  button:active:not(:disabled){transform:scale(.97)}
  button:disabled{opacity:.68;cursor:default}
  input:not([type=radio],[type=checkbox]){border:1px solid var(--line);border-radius:9px;background:var(--surface);padding:6px 10px}
  input:not([type=radio],[type=checkbox]):focus-visible{outline:none;border-color:var(--accent);box-shadow:0 0 0 2px var(--picked)}
  :focus-visible{outline:2px solid var(--ring);outline-offset:2px}
  .muted,small{color:var(--muted);font-size:12px;overflow-wrap:anywhere}
  .report{white-space:pre-wrap;overflow-wrap:anywhere}
  .command-bar{display:flex;align-items:center;gap:12px;min-height:64px;padding:10px clamp(14px,2.4vw,30px);background:var(--surface);border-bottom:1px solid var(--line)}
  .command-bar strong{font-size:17px;font-weight:580;letter-spacing:-.02em;white-space:nowrap}
  .views{display:flex;gap:2px;flex:1;min-width:0;margin-left:8px;overflow-x:auto;scrollbar-width:none}
  .views button,.command-bar .settings{flex:none;border-color:transparent;background:transparent;color:var(--muted);white-space:nowrap;padding:6px 12px}
  .views button:hover:not(:disabled),.command-bar .settings:hover{border-color:transparent;color:var(--ink);background:var(--bubble)}
  .command-bar [aria-current=page],.command-bar [aria-current=page]:hover{background:var(--picked);color:var(--accent);font-weight:560}
  /* On the right: the way to support the project, the star, and the settings last. */
  .command-bar .sponsor-open{margin-left:auto}.command-bar .update-mark+.sponsor-open{margin-left:0}
  .github-star{display:flex;align-items:center;gap:6px;flex:none;border:1px solid var(--line);border-radius:9px;padding:6px 10px;color:var(--ink);font-size:13px;font-weight:550;text-decoration:none}
  .github-star:hover{color:var(--accent);border-color:currentColor;background:var(--picked)}
  .command-bar .sponsor-open{display:flex;align-items:center;gap:6px;flex:none;border:1px solid var(--line);border-radius:9px;padding:6px 10px;background:transparent;color:var(--ink);font-size:13px;font-weight:550}
  .command-bar .sponsor-open svg,.sponsor h2 svg{color:#e5527b}.command-bar .sponsor-open:hover{border-color:#e5527b;background:var(--picked)}
  .sponsor{width:min(560px,calc(100vw - 32px));border:1px solid var(--line);border-radius:16px;padding:22px 24px 20px;margin:auto;background:var(--surface);color:var(--ink);font:inherit}
  .sponsor::backdrop{background:color-mix(in srgb,#0b0d12 52%,transparent)}
  .sponsor header{display:flex;align-items:center;justify-content:space-between}.sponsor h2{display:flex;align-items:center;gap:8px;margin:0;font-size:17px}
  .sponsor header button{border-color:transparent;background:transparent;color:var(--muted);font-size:20px;line-height:1;padding:4px 8px;margin-right:-8px}
  .sponsor p{margin:6px 0 0;font-size:13px}.sponsor-codes{display:flex;justify-content:center;gap:24px;flex-wrap:wrap;margin:18px 0 14px}
  /* The window never outgrows the page: its header and tabs stay, and the page under them scrolls. */
  .sponsor[open]{display:flex;flex-direction:column;max-height:calc(100vh - 32px);overflow:hidden}.sponsor>*{flex:none}
  .sponsor-tabs{display:flex;gap:4px;margin-top:14px;border-bottom:1px solid var(--line)}
  .sponsor-tabs button{display:flex;align-items:baseline;gap:6px;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;color:var(--muted);font-size:14px;padding:8px 12px;margin-bottom:-1px}
  .sponsor-tabs button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--accent);font-weight:560}.sponsor-tabs small{color:var(--muted);font-size:12px;font-weight:400}
  .sponsor>.sponsor-page{flex:1 1 auto;min-height:0;overflow:auto;padding-top:12px}.sponsor-tabs+.sponsor-page{min-height:min(372px,calc(100vh - 180px))}
  .thanked{padding-right:6px}.thanked small{color:var(--muted);font-weight:400;font-size:12px}.thanked-group+.thanked-group{margin-top:18px}
  .thanked h3{display:flex;align-items:baseline;gap:8px;margin:0 0 10px;font-size:13px;font-weight:560}
  .thanked ul{list-style:none;margin:0;padding:0}.thanked a{color:inherit;text-decoration:none}.thanked a:hover{color:var(--accent)}
  .disc{display:grid;place-items:center;flex:none;width:24px;height:24px;border-radius:50%;background:hsl(var(--hue) 46% 44%);color:#fff;font-size:12px;font-style:normal;font-weight:600;line-height:1}
  .faces{display:flex;flex-wrap:wrap;gap:10px}.faces li,.faces a{display:block;line-height:0}.sponsor .faces img,.faces .disc{width:40px;height:40px;border-radius:50%;font-size:16px}
  .sponsor .faces img{background:var(--bubble);object-fit:cover}.faces a:hover img,.faces a:hover .disc{outline:2px solid var(--accent);outline-offset:2px}
  .thanks-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
  .thanks-cards li{display:flex;align-items:center;gap:10px;min-width:0;border:1px solid var(--line);border-radius:12px;padding:9px 12px;background:var(--bubble)}
  .thanks-cards .disc{width:34px;height:34px;font-size:15px}.thanks-cards div{display:grid;gap:2px;min-width:0}.thanks-cards strong{font-size:14px;font-weight:560;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .thanks-cards strong a{margin-left:6px;color:var(--muted);font-weight:400;font-size:12px}
  .wall{display:flex;flex-wrap:wrap;gap:7px}
  .wall li,.wall li a{display:flex;align-items:center;gap:6px;min-width:0}.wall li{max-width:190px;border:1px solid var(--line);border-radius:999px;padding:3px 11px 3px 3px;font-size:13px}
  .wall span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .wall-more{margin-top:10px;border-color:transparent;background:transparent;color:var(--accent);font-size:13px;padding:2px 0}
  .sponsor figure{margin:0;text-align:center}.sponsor img{display:block;border-radius:12px;background:#fff}.sponsor figcaption{margin-top:8px;color:var(--muted);font-size:13px}
  .share{width:min(460px,calc(100vw - 32px));border:1px solid var(--line);border-radius:16px;padding:18px 20px;margin:auto;background:var(--surface);color:var(--ink);font:inherit}
  .share::backdrop{background:color-mix(in srgb,#0b0d12 52%,transparent)}
  .share[open]{display:flex;flex-direction:column;gap:14px;height:min(820px,calc(100vh - 32px));overflow:hidden}.share>*{flex:none}
  .share header{display:flex;align-items:center;justify-content:space-between}.share h2{margin:0;font-size:17px}
  .share header button{border-color:transparent;background:transparent;color:var(--muted);font-size:20px;line-height:1;padding:4px 8px;margin-right:-8px}
  .share>.share-picture{flex:1 1 auto;min-height:0;overflow:auto;border-radius:12px;background:var(--bubble)}.share-picture img{display:block;width:100%}
  .share footer{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:8px}.share footer span{flex:1 1 220px;font-size:13px;color:var(--muted)}
  .share footer .primary{border-color:var(--accent);background:var(--accent);color:var(--on)}
  .mark{display:grid;place-items:center;width:32px;height:32px;flex:0 0 32px;border-radius:10px;background:var(--picked);color:var(--accent)}
  .workspace[hidden]{display:none}
  .workspace{display:grid;grid-template-columns:minmax(0,1fr);min-height:0;position:relative;overflow:hidden}
  .workspace[data-rail=true]{grid-template-columns:minmax(0,1fr) minmax(320px,34%)}
  .chat{display:grid;grid-template-rows:minmax(0,1fr) auto;min-height:0;min-width:0}
  .timeline{min-height:0;overflow:auto;overflow-anchor:none;overscroll-behavior:contain;scrollbar-gutter:stable}
  .timeline[data-following=false]{overflow-anchor:auto}
  .timeline:focus-visible{outline-offset:-2px}
  .conversation,.composer-inner{width:min(100% - 72px,860px);margin-inline:auto}
  .conversation{padding:32px 0 26px}
  .question-bubble{width:fit-content;background:var(--bubble);border-radius:18px 18px 4px 18px;margin:0 0 28px auto;max-width:min(82%,630px);padding:10px 20px;font-size:16px}
  .thread-turn+.thread-turn{margin-top:36px}
  .welcome{display:grid;justify-items:center;text-align:center;padding-top:clamp(36px,15vh,180px)}
  .welcome .mark{width:48px;height:48px;border-radius:15px;margin-bottom:20px}
  .welcome .muted{font-size:15px}.earlier{display:block;margin:0 auto 24px}
  .research-title,.queue-note{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
  .research-title strong{font-size:16px;font-weight:550}.research-title .badge{margin:0}.research-date{white-space:nowrap}
  .queue-note{padding:0 5px 8px;font-size:12px;color:var(--accent)}.queue-note span{margin-left:auto}.research-complete{color:var(--accent);padding-bottom:6px;font-size:13px}
  .response{font-size:16px;line-height:1.75;margin-bottom:12px}
  .md{overflow-wrap:anywhere;>*{margin:0 0 10px}>:last-child{margin-bottom:0}p,blockquote{white-space:pre-wrap}
    /* Its own headings and lists only: a card among the words keeps its own look. */
    >h3{font-size:18px;line-height:1.5;margin-top:18px}>h4{font-size:16px;line-height:1.5;margin-top:14px}>:first-child{margin-top:0}strong{font-weight:650}
    >ul{list-style:none;padding:0;display:grid;gap:5px}>ul>li{position:relative;padding-left:18px;white-space:pre-wrap}>ul>li[data-depth]{margin-left:18px}
    >ul>li::before{content:"";position:absolute;left:5px;top:.75em;width:5px;height:5px;border-radius:50%;background:var(--muted)}>ul>li[data-mark]{padding-left:26px}>ul>li[data-mark]::before{content:attr(data-mark);left:0;top:0;width:auto;height:auto;background:none;color:var(--muted)}
    blockquote{padding-left:12px;border-left:2px solid var(--line);color:var(--muted)}hr{border:0;border-top:1px solid var(--line)}
    code{font:.9em var(--mono,monospace);padding:1px 5px;border-radius:4px;background:var(--line)}pre{overflow:auto;code{display:block;padding:10px 12px}}
    .md-table{overflow-x:auto;table{border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}th,td{padding:5px 14px 5px 0;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}th{color:var(--muted);font-weight:500}[data-right]{text-align:right}}
    .stream{margin:14px 0 18px;font-size:14px;line-height:1.5}}
.inline-control{font-size:13px;margin-left:6px}
  .status-copy[data-thinking=true]::before{content:"";width:11px;height:11px;display:inline-block;margin-right:8px;border:2px solid var(--accent);border-left-color:transparent;border-radius:50%;animation:ta-stage-spinner 1.1s linear infinite}
  .archived-phases{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
  .archived-phases button{font-size:12px}
  .assistant{display:flex;gap:12px}.assistant-body{flex:1;min-width:0}.byline{display:flex;gap:15px;align-items:baseline;flex-wrap:wrap;margin:3px 0 12px}
  .byline strong{font-weight:560}.overview h1{font-size:30px;line-height:1.25;margin-bottom:7px}
  .status-copy{font-size:16px;margin-bottom:10px}
  .status-copy+button{margin-left:8px}
  .phases,.receipts{margin-top:14px}
  .eyebrow{color:var(--accent);letter-spacing:.05em;font-size:11px}
  .phases{display:grid}
  .phases button{width:100%;display:grid;grid-template-columns:30px minmax(0,1.15fr) minmax(0,1fr) minmax(0,1.1fr) 14px;gap:7px;align-items:center;text-align:left;min-height:47px;border:1px solid transparent;border-bottom-color:var(--line);border-radius:0;padding:8px 10px;background:transparent;transition:background .18s,border-color .18s}
  .phases button[aria-pressed=true]{background:var(--picked);border-color:var(--accent);border-radius:8px}
  .phases button[data-native-running=true]{border-color:var(--accent);border-radius:8px;background:var(--picked);animation:ta-active-stage 1.6s ease-in-out infinite}
  .phases button[data-native-running=true] .phase-status i{background:transparent;border:2px solid var(--accent);border-left-color:transparent;opacity:1;animation:ta-stage-spinner 1.1s linear infinite}
  .phases strong,.role-list strong{font-weight:540}.index,.phase-status,.phase-meta{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .phase-status{display:flex;align-items:center;gap:6px}.phase-status i{width:11px;height:11px;flex:0 0 11px;background:var(--muted);opacity:.65;border-radius:50%}
  .phase-status i.done{width:9px;flex-basis:9px;height:5px;background:transparent;border-left:2px solid var(--accent);border-bottom:2px solid var(--accent);border-radius:0;transform:translateY(-1px) rotate(-45deg);opacity:1}.phase-status i.live{background:var(--accent);opacity:1}
  .study-foot{margin-top:18px;padding-top:12px;border-top:1px solid var(--line)}
  .study-foot .receipts{margin-top:10px}
  .receipts{color:var(--muted);font-size:12px}.receipts summary{cursor:pointer}
  .stance-pill{display:inline-block;border-radius:999px;padding:3px 14px;font-size:15px;font-weight:600;color:var(--on);background:var(--stance,var(--accent))}
  .update-mark{flex:none;border:1px solid currentColor;border-radius:999px;background:var(--picked);color:var(--accent);padding:3px 10px;font-size:12px;font-weight:550;white-space:nowrap}
  .update-mark:hover{background:var(--surface)}.command-bar .update-mark{margin-left:auto}
  .market-bar{padding:7px clamp(14px,2.4vw,30px) 8px;background:var(--surface);border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums;container-type:inline-size}
  .market-bar-row{display:flex;align-items:center;gap:14px;min-width:0;min-height:24px}
  .market-bar-when{display:flex;align-items:baseline;gap:6px;margin:0;flex:none}.market-bar-when time{font-size:12px;color:var(--muted)}
  .index-strip{display:flex;gap:4px 16px;list-style:none;margin:0;padding:0;flex:1;min-width:0;overflow:hidden;flex-wrap:wrap;max-height:22px}
  .index-strip li{display:flex;align-items:baseline;gap:5px;flex:none;font-size:12px;white-space:nowrap;line-height:22px}
  .index-strip span{color:var(--muted)}.index-strip b{font-weight:520}.index-strip i{font-style:normal;font-weight:600}
  :is(.index-strip,.index-tiles) [data-tone=up] :is(b,i,strong,span:last-child),.market-line [data-tone=up] dd{color:var(--up)}
  :is(.index-strip,.index-tiles) [data-tone=down] :is(b,i,strong,span:last-child),.market-line [data-tone=down] dd{color:var(--down)}
  .index-strip li>span:first-child{color:var(--muted)}
  @container (max-width:1320px){.index-strip b{display:none}}
  .market-bar .link-button{flex:none;margin-left:auto}
  .movers-mark{flex:none;margin-left:auto;cursor:pointer;display:flex;align-items:baseline;gap:6px;border:0;background:transparent;color:var(--muted);font-size:12px;padding:0 2px;white-space:nowrap}
  .movers-mark b{font-weight:600;color:var(--ink)}.movers-mark[data-fresh]::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--accent);align-self:center}
  .market-bar-row>.link-button+.movers-mark{margin-left:0}.movers-mark:hover{color:var(--accent)}.movers-mark i{font-style:normal}
  [data-anchor]{scroll-margin-top:12px}
  .page-alerts{display:grid;gap:4px;padding:0 clamp(14px,2.4vw,30px) 8px;background:var(--surface);border-bottom:1px solid var(--line);container-type:inline-size}.page-alerts:empty{display:none}
  .market-bar:has(+.page-alerts:not(:empty)){border-bottom:0;padding-bottom:6px}
  .page-alert{display:flex;align-items:baseline;gap:10px;margin:0;padding:3px 10px;border-radius:7px;background:var(--picked);font-size:13px;line-height:20px;min-width:0;white-space:nowrap}
  .page-alert>.eyebrow,.page-alert .link-button{flex:none;margin-left:0}
  .page-alert-text{display:flex;align-items:baseline;gap:8px;min-width:0;flex:1;border:0;background:transparent;padding:0;font-size:13px;color:var(--ink);text-align:left}
  .page-alert-text :is(time,small){color:var(--muted);font-size:12px;flex:none}.page-alert-text strong{font-weight:600;min-width:4em;overflow:hidden;text-overflow:ellipsis}
  .page-alert-text span{min-width:0;overflow:hidden;text-overflow:ellipsis}.page-alert-text i{font-style:normal;color:var(--accent);font-size:12px;flex:none}
  .page-alert[data-tone=up] .page-alert-text span{color:var(--up)}.page-alert[data-tone=down] .page-alert-text span{color:var(--down)}
  @container (max-width:520px){.page-alert{gap:8px}.page-alert[data-more] .page-alert-text span{display:none}}
  .market-line{display:flex;flex-wrap:wrap;gap:2px 18px;margin:3px 0 0;font-size:12px;color:var(--muted)}
  .market-line div{display:flex;align-items:baseline;gap:5px}.market-line :is(dt,dd){margin:0}.market-line dd{color:var(--ink);font-weight:560}
  .index-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px;list-style:none;margin:6px 0 0;padding:0}
  .index-tiles li{display:grid;gap:1px;padding:7px 10px;border:1px solid var(--line);border-radius:9px;background:var(--paper)}
  .index-tiles strong{font-size:15px;font-weight:600}.index-tiles span{font-size:12px;color:var(--muted)}
  .market-facts{list-style:none;margin:10px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:6px 22px;font-size:13px;color:var(--muted);overflow-wrap:anywhere}
  .market-facts li{padding-left:10px;border-left:2px solid var(--line)}
  .sources{margin-top:14px;font-size:12px;color:var(--muted)}.sources summary{cursor:pointer}
  .sources-row{display:grid;grid-template-columns:72px minmax(0,1fr);gap:8px;align-items:baseline;margin-top:8px}
  .sources-row .evidence-links{margin:0}
  .evidence-card h3{font-size:24px;margin-bottom:6px}
  .evidence-card>small{display:block;margin-top:14px}
  .evidence-facts{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:8px;line-height:1.65;overflow-wrap:anywhere}
  .evidence-facts li{padding-left:11px;border-left:2px solid var(--line)}
  .disclaimer{margin-top:14px;color:var(--muted);font-size:12px;text-align:center}
  .relay{margin:4px 0 12px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
  .relay-now{position:relative;min-height:22px}
  .relay-line{margin:0;animation:ta-rise .35s ease-out}
  .relay-line strong{font-weight:600;color:var(--ink);margin-right:2px}
  .relay-live-dot{display:inline-block;width:7px;height:7px;margin-right:8px;border-radius:50%;background:var(--accent);vertical-align:2px;animation:ta-pulse 1.4s ease-in-out infinite}
  .relay-steps{list-style:none;margin:6px 0 0;padding:0 0 0 15px;display:grid;gap:3px;color:var(--muted);font-size:13px}
  .relay-steps li{animation:ta-rise .35s ease-out both}
  .relay-steps li::before{content:"·";margin-right:6px}
  .relay-handoff{position:absolute;right:0;top:-2px;margin:0;display:flex;align-items:center;gap:6px;font-size:12px;color:var(--accent);animation:ta-handoff 2.4s ease-in-out forwards;pointer-events:none}
  .relay-handoff i{width:22px;height:2px;background:currentColor;position:relative;border-radius:2px}
  .relay-handoff i::after{content:"";position:absolute;right:-1px;top:-3px;border:4px solid transparent;border-left-color:currentColor;border-right:0}
  .activity-head{display:flex;align-items:center;gap:8px}
  .link-button{border:0;background:transparent;color:var(--accent);padding:0 2px;font-size:12px;margin-left:auto}
  .activity-live{border:1px solid var(--line);border-radius:12px;padding:10px 14px;background:var(--surface)}
  .activity>li[data-live]>span::before{content:"";display:inline-block;width:8px;height:8px;margin-right:7px;border-radius:50%;background:var(--accent);animation:ta-pulse 1.4s ease-in-out infinite;vertical-align:1px}
  .tool-calls summary{cursor:pointer;display:flex;align-items:center;gap:6px}
  .tool-calls summary i{width:7px;height:7px;border-radius:50%;border:1.5px solid var(--accent)}.tool-calls summary i[data-done]{background:var(--accent)}
  .skeleton{display:grid;gap:10px;padding:10px 0}
  .skeleton i{display:block;height:13px;border-radius:6px;background:linear-gradient(90deg,var(--bubble) 25%,color-mix(in srgb,var(--accent) 16%,var(--bubble)) 50%,var(--bubble) 75%);background-size:300% 100%;animation:ta-shimmer 1.5s linear infinite}
  .skeleton i:nth-child(3n+2){width:82%}.skeleton i:nth-child(3n){width:58%}
  .examples{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:22px;max-width:620px}
  .examples button{border-radius:999px;padding:7px 14px;background:var(--bubble);border-color:transparent;font-size:13px}
  .examples button:hover:not(:disabled){border-color:var(--accent);background:var(--picked)}
  .how{display:flex;gap:18px;justify-content:center;flex-wrap:wrap;margin-top:26px;padding:0;list-style:none;color:var(--muted);font-size:12px}
  .how li{display:flex;align-items:center;gap:6px}.how b{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--picked);color:var(--accent);font-size:11px}
  .activity{list-style:none;padding:0;margin:6px 0 0;display:grid;gap:6px}
  .activity>li{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline}
  .activity time{font-variant-numeric:tabular-nums;opacity:.75}
  .activity>li[data-live]>span{color:var(--ink);font-weight:600}
  .activity .excerpt{flex-basis:100%;color:var(--ink);opacity:.85;quotes:none;padding-left:10px;border-left:2px solid var(--line)}
  .tool-calls{flex-basis:100%;list-style:none;padding:0 0 0 10px;margin:0;display:grid;gap:2px}
  .tool-calls pre{margin:4px 0 0;white-space:pre-wrap;word-break:break-all;font-size:11px}
  .unverified{display:block;color:var(--warning);margin-top:2px}.uncited{display:block;color:var(--muted);margin-top:2px}
  .audit-line{color:var(--muted);font-size:12px;margin:10px 0 0}.audit-line[data-unverified]{color:var(--warning)}
  .ticker{margin:0 0 8px;border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:7px 11px 8px;animation:ta-rise .25s ease-out both}
  .ticker header{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);min-width:0}
  .ticker header strong{color:var(--ink);font-weight:580;font-size:13px;white-space:nowrap}
  .ticker header .role-icon{width:20px;height:20px;border-radius:6px;flex:none}.ticker header .role-icon svg{width:13px;height:13px}
  .ticker header .mark{width:20px;height:20px;flex:none}
  .ticker-phase{color:var(--accent);white-space:nowrap}
  .ticker-phase::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--accent);margin-right:5px;vertical-align:1px;animation:ta-pulse 1.2s ease-in-out infinite}
  .ticker-text{height:4.65em;margin-top:5px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;
    -webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 .9em);mask-image:linear-gradient(to bottom,transparent 0,#000 .9em)}
  .ticker-text p{margin:0;font-size:13px;line-height:1.55;color:var(--ink);white-space:pre-wrap;overflow-wrap:anywhere;animation:ta-detail .2s ease-out}
  .ticker[data-phase=thinking] .ticker-text p{color:color-mix(in srgb,var(--ink) 68%,var(--surface))}
  .ticker-text i{display:inline-block;width:7px;height:1.05em;margin-left:2px;vertical-align:-2px;background:var(--accent);border-radius:1px;animation:ta-caret 1s steps(1) infinite}
  /* Above the question box it is one line, and shows the end of what is being written. */
  .composer .ticker{display:flex;align-items:center;gap:8px;padding:5px 11px}
  .composer .ticker header{display:contents}.composer .ticker header>span{font-size:12px;color:var(--muted);white-space:nowrap}
  .composer .ticker header>.ticker-phase{color:var(--accent)}
  .composer .ticker-text{order:1;flex:1;width:0;min-width:0;height:auto;margin:0;flex-direction:row;
    -webkit-mask-image:linear-gradient(to right,transparent 0,#000 1.2em);mask-image:linear-gradient(to right,transparent 0,#000 1.2em)}
  .composer .ticker-text p{flex:none;margin-right:auto;padding-left:.6em;white-space:nowrap}
  .composer{background:var(--paper)}.composer-inner{padding:10px 0 12px;border-top:1px solid var(--line)}
  .composer form{border:1px solid var(--line);border-radius:16px;padding:8px 10px;background:var(--surface)}
  .send-line{display:flex;align-items:center;gap:7px}.question-input{flex:1;min-width:0;display:flex}
  .composer form:focus-within{border-color:var(--accent);box-shadow:0 0 0 2px var(--picked)}
  .send-line textarea{width:100%;field-sizing:content;min-height:34px;max-height:95px;padding:6px 4px;resize:vertical;border:0;background:transparent}.send-line textarea:disabled{resize:none}
  .send-line textarea:focus-visible{outline:none}.send-line button:disabled{background:var(--picked);color:var(--accent)}
  .send-line button{background:var(--accent);color:var(--on);border:0;font-size:20px;line-height:1;width:36px;height:36px;padding:4px}
  .composer form p{padding-inline:4px}.footer{margin-top:9px;color:var(--muted);font-size:12px}
  .feedback{padding:0 0 8px}.feedback p{color:var(--muted)}.feedback strong{display:inline-flex;align-items:center;gap:6px;color:var(--warning)}.feedback svg{width:14px;height:14px;flex:none}
  .detail-rail{min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;border-left:1px solid var(--line);background:var(--surface);padding:16px clamp(14px,2vw,24px);animation:ta-rail .21s ease-out both}
  .rail-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}.rail-top button{border-color:transparent;background:transparent;color:var(--muted);font-size:19px;line-height:1;padding:3px 5px}
  .detail-content>h2{font-size:30px;margin-bottom:10px;display:flex;align-items:center;gap:9px}:is(.detail-rail,.detail-page) .subtle{color:var(--accent);background:transparent;border-color:transparent;padding-left:0}
  .detail-page{min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;background:var(--paper);padding:clamp(18px,3vw,34px) clamp(14px,3vw,36px)}
  .page-body{max-width:900px;margin-inline:auto;container-type:inline-size}
  .page-body{animation:ta-detail .22s ease-out both}
  .board-row,.board-member,.watch-row,.history-row{animation:ta-rise .3s ease-out both}
  .detail-page .rail-top{min-height:0;margin:0}.detail-page .rail-top:empty{display:none}
  .detail-page .detail-content>h2{font-size:clamp(24px,3vw,30px)}
  .detail-content{animation:ta-detail .17s ease-out both}
  .badge{display:inline-block;border-radius:999px;padding:3px 9px;background:var(--picked);color:var(--accent);font-size:12px;margin-bottom:6px}
  .role-list{margin-top:12px}.role-list button,.history-row{width:100%;display:grid;align-items:center;gap:8px;background:transparent;border:0;border-bottom:1px solid var(--line);border-radius:0;text-align:left}
  .role-list button{min-height:60px;grid-template-columns:34px minmax(0,1fr) auto auto;padding:7px 0}
  .role-copy{min-width:0;display:grid;gap:2px}.seat-excerpt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .role-list button:hover,.history-row:hover,.history-row[aria-pressed=true]{background:var(--picked)}
  .role-icon{width:29px;height:29px;border-radius:8px;display:grid;place-items:center;color:var(--accent);background:var(--picked)}
  .role-icon svg{width:18px;height:18px}.rail-note{margin-top:24px}
  .brief-note{font-size:12px;margin:0 0 8px}
  .stock-code{margin-left:7px;font-size:12px;font-weight:400;color:var(--muted)}
  .history-status{border-radius:999px;padding:2px 8px;background:var(--bubble)}
  .history-status[data-status=completed]{background:var(--picked);color:var(--accent)}.history-status[data-status=failed]{color:var(--warning)}
  .history-question{grid-column:1/-1;font-size:13px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .movers{list-style:none;margin:0;padding:0;display:grid;font-variant-numeric:tabular-nums}
  .movers li{display:grid;grid-template-columns:44px minmax(120px,1.1fr) minmax(0,2fr) 150px 112px;align-items:baseline;gap:4px 14px;padding:9px 10px;border-bottom:1px solid var(--line)}
  .movers[data-all] li[data-watched]{background:var(--picked);border-radius:7px;border-bottom-color:transparent}
  .movers p{margin:0;min-width:0}.movers time{color:var(--muted);font-size:12px}
  .mover-who{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}.mover-who strong{font-size:14px;font-weight:600;white-space:nowrap}.mover-who small{color:var(--muted);font-size:11px}
  .mover-who i{font-style:normal;font-size:11px;color:var(--accent);border:1px solid currentColor;border-radius:999px;padding:0 6px;line-height:16px}
  .mover-what{display:flex;align-items:baseline;gap:8px;font-size:13px}.mover-what b{font-weight:600;white-space:nowrap}.mover-what span{color:var(--muted);min-width:0}
  .movers li[data-move=up] .mover-what b,.mover-price[data-tone=up]{color:var(--up)}.movers li[data-move=down] .mover-what b,.mover-price[data-tone=down]{color:var(--down)}
  .mover-price{display:flex;justify-content:flex-end;gap:10px;font-size:13px;white-space:nowrap}.mover-price span:first-child{color:var(--ink)}
  .mover-actions{display:flex;gap:4px;justify-content:flex-end}.mover-actions button{font-size:12px;padding:3px 9px}
  .movers-bar{margin-top:0}
  .mover-badge{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:0 7px;line-height:18px;color:var(--muted);white-space:nowrap}
  .mover-badge[data-tone=up]{color:var(--up);border-color:currentColor}.mover-badge[data-tone=down]{color:var(--down);border-color:currentColor}
  @container (max-width:760px){.movers li{grid-template-columns:44px minmax(0,1fr) auto;row-gap:3px}
    .mover-what{grid-column:2;grid-row:2;flex-wrap:wrap}.mover-price{grid-column:3;grid-row:1}.mover-actions{grid-column:3;grid-row:2}}
  @container (max-width:480px){.mover-what{grid-column:2/-1;display:block}.mover-what b{margin-right:8px}.mover-actions{grid-column:2/-1;grid-row:3;justify-content:flex-start}}
  .watch-more{justify-self:start;font-size:12px;padding:0;border:0;background:transparent;color:var(--accent)}
  .history-row{grid-template-columns:minmax(0,1fr) auto;padding:10px 6px}.history-row span{color:var(--muted);font-size:11px}.history-row small{grid-column:1/-1}
  .watch-add{display:flex;gap:6px;margin:10px 0 6px}.watch-add label{flex:1;min-width:0}.watch-add input{width:100%}
  .watch-matches{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}.watch-matches button{border-radius:999px;font-size:12px;padding:4px 10px}
  .watch-note{color:var(--warning);font-size:12px;margin:4px 0}
  .watch-bar{display:flex;align-items:center;gap:10px;margin:10px 0 2px;padding-bottom:8px;border-bottom:1px solid var(--line)}
  .watch-auto{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin:8px 0 2px;font-size:13px;accent-color:var(--accent)}
  .watch-auto label{display:flex;align-items:baseline;gap:6px;cursor:pointer}.watch-auto strong{font-weight:550}.watch-auto small{color:var(--muted);font-size:12px}.watch-auto .watch-note{flex-basis:100%;margin:0}
  .watch-row{border-bottom:1px solid var(--line);padding:12px 2px;display:grid;gap:5px}.watch-row[aria-busy=true]{opacity:.7}
  .watch-row header{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px}.watch-row header strong{font-size:15px;white-space:nowrap}
  .watch-row header small{white-space:nowrap}.watch-state{margin-left:auto;font-size:12px;color:var(--muted)}
  .watch-row[data-tone=new] .watch-state{color:var(--accent);background:var(--picked);border-radius:999px;padding:2px 9px;font-weight:550}
  .watch-row[data-tone=failed] .watch-state{color:var(--warning)}
  .watch-last,.watch-price{font-size:12px;color:var(--muted);margin:0}
  .watch-last .inline-control{border:0;background:transparent;color:var(--accent);padding:0;margin-left:8px;font-size:12px}.watch-last b{font-weight:600;color:var(--muted)}
  .watch-last b[data-stance=bullish]{color:var(--up)}.watch-last b[data-stance=bearish]{color:var(--down)}
  .earnings-strip,.earnings-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 14px;font-size:12px;color:var(--muted);margin:0;overflow-wrap:anywhere}
  .earnings-strip{padding:8px 2px;border-bottom:1px solid var(--line)}.earnings-strip b{font-weight:550}.earnings-line{gap:3px 8px}
  .earnings-plan{border:1px solid var(--line);border-radius:999px;padding:0 7px;line-height:18px}
  .watch-findings{margin:2px 0;padding:0;list-style:none;display:grid;gap:5px;font-size:13px;line-height:1.55}
  .watch-findings li{padding-left:10px;border-left:2px solid var(--line)}.watch-findings small{display:block;font-size:11px}
  .watch-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}.watch-actions button{font-size:12px;padding:4px 10px}
  .watch-actions button[data-primary]{background:var(--accent);color:var(--on);border-color:transparent}
  .board-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0 6px}.board-bar [role=group]{display:flex;gap:4px}
  .board-bar button{font-size:12px;padding:4px 10px;border-radius:999px}.board-bar button[aria-pressed=true]{background:var(--picked);color:var(--accent);border-color:transparent;font-weight:550}
  .board-bar label{flex:1;min-width:110px}.board-bar input{width:100%;font-size:13px}
  .board-table{display:grid;font-variant-numeric:tabular-nums}
  .board-head,.board-row,.board-member{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(0,1.35fr);gap:3px 4px;align-items:baseline;text-align:right;white-space:nowrap}
  .board-head{font-size:11px;color:var(--muted);padding:6px 2px;border-bottom:1px solid var(--line)}.board-head span:first-child{display:none}
  .board-name{grid-column:1/-1}
  .board-row{border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;padding:9px 2px;font-size:13px;color:inherit;cursor:pointer;width:100%}
  .board-row:hover,.board-row:focus-visible{background:var(--picked)}
  .board-member{border-bottom:1px solid var(--line);padding:9px 2px;font-size:13px}
  .board-name{text-align:left;min-width:0;display:grid;gap:2px}.board-name strong{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .board-name small{font-size:11px;color:var(--muted);font-weight:400;line-height:1.45;white-space:normal}
  .board-table [data-tone=up]{color:var(--up)}.board-table [data-tone=down]{color:var(--down)}
  .board-actions{grid-column:1/-1;display:flex;gap:6px;align-items:center;justify-content:flex-start}.board-actions button{font-size:12px;padding:3px 10px}
  .board-actions small{font-size:12px;color:var(--muted)}
  .board-back{margin:0 0 2px}.board-title{font-size:20px;margin:0 0 6px}
  .board-head,.board-row,.board-member{column-gap:10px}
  @container (min-width:600px){
    .board-head,.board-row{grid-template-columns:minmax(0,1fr) repeat(3,74px) 96px}
    .board-table[data-members] :is(.board-head,.board-member){grid-template-columns:minmax(0,1fr) repeat(3,74px) 92px 150px}
    .board-head span:first-child{display:block;text-align:left}
    .board-name,.board-actions{grid-column:auto}.board-actions{justify-content:flex-end}
    .watch-row{padding:14px 4px}
  }
  .detail-page[data-view=boards] .page-body{max-width:1680px}
  .detail-page[data-view=boards] .detail-content>h2{margin-bottom:3px}
  .board-bar{margin:17px 0 12px;gap:12px}.board-bar [role=group]{flex-wrap:wrap}
  .board-bar button{padding:6px 12px;font-size:13px;border-radius:7px}
  .board-bar [aria-pressed=true]:is(button){background:var(--accent);color:var(--paper)}
  .board-bar label{min-width:128px;max-width:340px;margin-right:auto}
  .heat-caption,.heat-pages,.heat-scale,.stock-pick{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .heat-caption,.heat-tip{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
  .heat-caption{margin:10px 0 8px}.heat-pages button{padding:0 10px;font-size:17px}
  .heat-scale{margin-left:auto;gap:6px}.heat-scale i{width:112px;height:7px;border-radius:2px;background:linear-gradient(90deg,#006f45,#497e78,#536070,#995f69,#cc1234)}
  .heat-grid{position:relative;isolation:isolate;min-width:0}
  .heat-grid button{position:absolute;display:flex;align-items:center;justify-content:center;flex-direction:column;overflow:hidden;border:0;border-radius:3px;line-height:1.22;gap:.18em;padding:0 2px;color:#fff;font-variant-numeric:tabular-nums;transition:filter .14s,background .2s}
  .heat-grid button:is(:hover,:focus-visible,[aria-pressed=true]){z-index:1;outline:2px solid var(--ink);outline-offset:0;filter:brightness(1.09)}
  .heat-grid :is(b,strong,small){max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
  .heat-grid b{font-weight:550}.heat-grid b[data-lines]{display:-webkit-box;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere;text-align:center}.heat-grid strong{font-weight:680}.heat-grid small{font-size:12px;color:#fff;opacity:.9}
  .heat-tip{padding:8px 0}.heat-tip b{color:var(--ink)}
  .stock-pick{min-height:52px;margin-top:10px;background:var(--surface);padding:12px 15px;border-radius:10px;border:1px solid var(--line);font-size:13px}
  .stock-pick .board-actions{margin-left:auto}.stock-pick .board-actions button:first-child{color:var(--paper);background:var(--accent)}
  .spot-price{font-weight:550;font-variant-numeric:tabular-nums}.spot-price[data-tone=up]{color:var(--up)}.spot-price[data-tone=down]{color:var(--down)}
  p.spot-price{margin-top:12px}.desk-plot svg [data-spot] rect:first-of-type{stroke:currentColor;fill-opacity:.18;stroke-width:1.6;stroke-dasharray:3 2}
  @container (max-width:560px){.composer .ticker-others{display:none}.board-bar{gap:7px}.board-bar button{padding-inline:8px;font-size:12px}.heat-scale i{width:62px}.heat-scale{margin-left:0}.heat-pages{margin-left:auto}}
  .sheet-shade{display:none}
  .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;clip-path:inset(50%);overflow:hidden;white-space:nowrap;border:0}
}
.ta-terminal[data-narrow=true]{
  .command-bar{gap:7px}.command-bar>strong{display:none}.command-bar .update-mark{padding:3px 8px;font-size:12px}.update-mark span{display:none}.command-bar button{font-size:13px;padding-inline:9px}.views{margin-left:2px}
  /* The tabs keep the room: beside them the two outlined buttons are their icons alone. */
  .command-bar .sponsor-open span,.github-star span{display:none}.command-bar .sponsor-open,.github-star{padding:6px 8px}
  .workspace[data-rail=true]{grid-template-columns:minmax(0,1fr)}
  .sheet-shade{display:block;position:absolute;inset:0;background:#142b3570;z-index:1}
  .detail-rail{position:absolute;inset:auto 0 0;z-index:2;max-height:83%;width:100%;border-left:0;border-top:1px solid var(--line);border-radius:18px 18px 0 0;animation:ta-sheet .21s ease-out both}
  .conversation,.composer-inner{width:calc(100% - 28px)}
  .phases button{grid-template-columns:23px minmax(0,1fr) minmax(0,1fr) 12px;gap:4px}
  .phase-meta{display:none}
  .how{gap:10px}
}
@media(max-height:780px){
  .ta-terminal .command-bar{min-height:54px}
  .ta-terminal .conversation{padding-block:18px 15px}
  .ta-terminal .question-bubble{padding-block:6px;margin-bottom:16px}
  .ta-terminal .byline{margin-bottom:7px}
  .ta-terminal .phases{margin-top:8px}
  .ta-terminal .phases button{min-height:39px;padding-block:5px}
  .ta-terminal .composer-inner{padding-block:7px}
  .ta-terminal .role-list button{min-height:52px}
}
@keyframes ta-active-stage{0%,100%{box-shadow:inset 3px 0 var(--accent)}50%{box-shadow:inset 1px 0 var(--accent)}}
@keyframes ta-stage-spinner{to{transform:rotate(1turn)}}
@keyframes ta-pulse{0%,100%{opacity:1}50%{opacity:.45}}
@keyframes ta-breathe{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 45%,transparent)}50%{box-shadow:0 0 0 7px color-mix(in srgb,var(--accent) 0%,transparent)}}
@keyframes ta-caret{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes ta-scan{0%{transform:translateX(-110%)}100%{transform:translateX(290%)}}
@keyframes ta-shimmer{from{background-position:100% 0}to{background-position:-50% 0}}
@keyframes ta-rise{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes ta-handoff{0%{opacity:0;transform:translateX(-8px)}15%,75%{opacity:1;transform:none}100%{opacity:0;transform:translateX(8px)}}
@keyframes ta-rail{from{opacity:0;transform:translateX(10px)}to{opacity:1;transform:none}}
@keyframes ta-sheet{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes ta-detail{from{opacity:.2;transform:translateY(4px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.ta-terminal *,.ta-terminal *::before,.ta-terminal *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
@media(forced-colors:active){.ta-terminal .phases button[aria-pressed=true]{border-color:Highlight}.ta-terminal :focus-visible{outline-color:Highlight}}
`
