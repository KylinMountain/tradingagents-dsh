import {roleColours} from './desk-css'
export const dataCss=`
.ta-terminal .data-manager{
  container-type:inline-size;overflow:auto;min-height:0;min-width:0;background:var(--paper);padding:clamp(18px,3.4cqw,40px) clamp(14px,4cqw,44px) 48px;accent-color:var(--accent);
  ${roleColours}
  >*{max-width:960px;margin-inline:auto}
  h1{font-size:26px;font-weight:620;margin-bottom:18px}h1:focus{outline:none}
  h2{font-size:17px;font-weight:600}h3{font-size:15px;font-weight:600;letter-spacing:0}
  .data-card>h2{margin-bottom:16px}.data-card>header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}.data-card>header button{padding:6px 18px}
  p{overflow-wrap:anywhere}
  .data-meta{color:var(--muted);font-size:13px}
  .data-error{color:var(--warning);margin-bottom:14px}
  .link-button{background:none;border:0;padding:0 4px;color:var(--accent);font:inherit;font-size:13px;margin:0}
  .link-button:disabled{color:var(--muted)}
  .data-notice{position:sticky;top:0;z-index:2;height:0;display:flex;justify-content:center}
  .data-notice p{height:max-content;max-width:min(100%,560px);background:var(--ink);color:var(--surface);border-radius:10px;padding:9px 16px;font-size:13px;box-shadow:0 6px 20px color-mix(in srgb,var(--ink) 22%,transparent)}
  .data-card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:20px 24px;margin-bottom:16px}

  .service{display:grid;grid-template-columns:minmax(0,1fr);gap:32px}
  .service:has(.service-plan){grid-template-columns:minmax(0,4fr) minmax(0,5fr)}
  .service-today{align-self:center}.service-today h3{color:var(--muted);font-weight:500}
  .quota-count{color:var(--muted);font-size:16px;margin-block:2px 12px}
  .quota-count strong{color:var(--ink);font-size:52px;line-height:1.1;font-weight:620;letter-spacing:-.03em;font-variant-numeric:tabular-nums;margin-right:4px}
  .service :is(.data-meta,.service-trouble,[data-closed]) a{color:var(--accent)}.service [data-closed]{font-size:14px;margin:0 0 6px}
  .quota-month{color:var(--muted);font-size:14px;margin:0 0 6px}.quota-month b{color:var(--ink);font-variant-numeric:tabular-nums}
  .quota{margin-bottom:10px;--mark:var(--accent)}.quota[data-low]{--mark:var(--warning)}
  .quota .marks{height:20px;width:auto;display:block}
  .quota-bar{display:block;height:8px;border-radius:99px;background:var(--track);overflow:hidden}
  .quota-bar i{display:block;height:100%;border-radius:inherit;background:var(--mark)}
  .marks rect{fill:var(--mark,var(--accent))}.marks rect[data-used]{fill:var(--line)}
  .service-trouble{color:var(--warning);font-size:14px}
  .service-today .service-contents{font-size:13px;margin-top:28px}
  .service-today ul{display:grid;grid-template-columns:repeat(3,max-content);gap:6px 20px;list-style:none;padding:0;margin:8px 0 0;font-size:13px}
  .service-today li::before{content:"";display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:var(--f,var(--accent))}
  li[data-family=market]{--f:var(--market)}li[data-family=flow]{--f:var(--flow)}li[data-family=val]{--f:var(--val)}
  li[data-family=fin]{--f:var(--fin)}li[data-family=brd]{--f:var(--brd)}li[data-family=news]{--f:var(--news)}

  .service-plan{background:var(--picked);border-radius:11px;padding:20px 22px;display:flex;flex-direction:column;align-items:flex-start}
  .service-plan h3{font-size:18px;letter-spacing:-.01em}
  .scale{width:100%;display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 14px;margin:16px 0 0;font-size:12px;line-height:1.1}
  .scale .marks{display:block;width:calc(100% * var(--share,1))}.scale dd:first-of-type rect{fill:var(--zero)}
  .gains{margin:14px 0 0;padding-left:18px;font-size:14px;display:grid;gap:3px}.gains li::marker{color:var(--accent)}
  .price{margin:14px 0 12px;color:var(--muted);font-size:14px}
  .price strong{color:var(--ink);font-size:34px;line-height:1;font-weight:640;letter-spacing:-.03em;margin:0 8px 0 2px;font-variant-numeric:tabular-nums}
  .buy{display:block;width:100%;border:0;text-align:center;text-decoration:none;background:var(--accent);color:var(--on);font-weight:600;font-size:15px;border-radius:9px;padding:10px 18px}
  .buy:is(a,button:not(:disabled)):hover{background:color-mix(in srgb,var(--accent) 88%,var(--ink))}
  .buy[data-closed]{background:transparent;color:var(--muted);border:1px dashed var(--zero);font-weight:500}
  .buy+.data-meta{margin-top:10px;font-size:12px}
  .price+.data-meta{margin:-4px 0 12px}
  .account{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:8px 18px;margin:14px 0 20px;font-size:14px}
  dt{color:var(--muted)}dd{margin:0;overflow-wrap:anywhere}dd[data-soon]{color:var(--warning);font-weight:600}
  .account+.data-meta{margin-bottom:14px}
  .service-actions{display:flex;gap:10px;flex-wrap:wrap}.service-actions .buy{width:auto;padding:7px 22px;font-size:14px}

  .signin{width:min(420px,calc(100vw - 32px));border:1px solid var(--line);border-radius:16px;padding:0;margin:auto;background:var(--surface);color:var(--ink);font:inherit}
  .signin::backdrop{background:color-mix(in srgb,#0b0d12 52%,transparent)}
  .signin form{padding:22px 24px 20px;display:grid;gap:14px}
  .signin header{display:flex;align-items:center;justify-content:space-between}.signin header button{border-color:transparent;background:transparent;color:var(--muted);font-size:20px;line-height:1;padding:4px 8px;margin-right:-8px}
  .signin header+p{margin-top:-10px}
  .signin label{display:grid;gap:5px;color:var(--muted);font-size:13px}
  .signin input{color:var(--ink);font-size:15px;width:100%;min-height:40px}
  .with-button{display:flex;gap:8px}.with-button input{flex:1}.with-button button{flex:none;min-width:104px;color:var(--accent);font-size:14px}
  .signin-notice{min-height:20px;font-size:13px;color:var(--accent)}
  .signin .link-button{justify-self:center;text-decoration:none}

  .about a{color:var(--accent);text-decoration:underline;text-underline-offset:2px}
  .about-links{display:flex;flex-wrap:wrap;gap:4px 20px}
  .group-code img{display:block;margin-bottom:8px;border-radius:8px;background:#fff}
  .setting{display:grid;grid-template-columns:176px minmax(0,1fr);gap:20px;padding-block:16px;border-top:1px solid var(--line)}
  h2+.setting{border-top:0;padding-top:0}.setting:last-child{padding-bottom:2px}
  .setting .data-meta{margin-top:4px}
  .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
  [data-mode] .choices:has(>:nth-child(3)){grid-template-columns:2fr 3fr 4fr}
  .choice{display:grid;grid-template-columns:auto minmax(0,1fr);align-content:start;gap:5px 9px;border:1px solid var(--line);border-radius:10px;padding:12px 14px;cursor:pointer;transition:border-color .15s,background .15s}
  .choice:hover:not(:has(:disabled)){border-color:var(--accent)}
  .choice:has(:checked){border-color:var(--accent);background:var(--picked)}
  .choice:has(:focus-visible){outline:2px solid var(--ring);outline-offset:2px}.choice input:focus-visible{outline:none}
  .setting select{min-width:0;font:inherit;font-size:14px;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:9px;padding:8px 10px}
  .setting select:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
  .model-line{display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px}.model-line>select{flex:1 1 260px;max-width:420px}
  .model-line label{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--muted)}
  [data-model] .data-error{margin:8px 0 0}
  .seat-efforts{display:grid;grid-template-columns:repeat(auto-fill,minmax(228px,1fr));gap:8px 18px}
  .seat-efforts label{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px;font-size:14px}
  .seat-efforts .role-icon{width:22px;height:22px;border-radius:6px}.seat-efforts .role-icon svg{width:14px;height:14px}
  .seat-efforts select{padding:5px 8px;font-size:13px}
  [data-debate] .choices:not(:has(:enabled)){opacity:.6}.choice:has(:disabled){cursor:default}
  .choice input{margin:4px 0 0}.choice strong{font-weight:600}.choice em{font-style:normal;font-weight:400;font-size:12px;color:var(--muted);margin-left:8px}
  .choice>:not(input,strong){grid-column:2}.choice small{line-height:1.5}
  .seats{display:flex;flex-wrap:wrap;gap:3px;padding-block:2px}
  .seats .role-icon{width:22px;height:22px;border-radius:6px}.seats .role-icon svg{width:14px;height:14px}

  @container (max-width:720px){
    .data-card{padding:16px}.service:has(.service-plan){grid-template-columns:minmax(0,1fr)}.service{gap:20px}
    .service-plan{padding:16px}.service-today .service-contents{margin-top:18px}
    .setting{grid-template-columns:minmax(0,1fr);gap:12px}[data-mode] .choices:has(>:nth-child(3)){grid-template-columns:minmax(0,1fr)}
  }
}
.ta-terminal .workspace[hidden]{display:none}
`
