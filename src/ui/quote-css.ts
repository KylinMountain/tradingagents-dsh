/** A stock's quote beside a page, and the names in the lists that open it. The chart is the desk's. */
export const quoteCss=`
.ta-terminal{
  .stock-name{border:0;border-radius:4px;background:transparent;padding:0;font:inherit;color:inherit;text-align:left;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 35%,transparent);text-underline-offset:3px;text-decoration-thickness:1px}
  .stock-name:hover{color:var(--accent);text-decoration-color:currentColor}
  .workspace[data-quote]{grid-template-columns:minmax(0,1fr) minmax(400px,40%)}
  .quote{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;font-variant-numeric:tabular-nums;[data-tone=up]{color:var(--up)}[data-tone=down]{color:var(--down)}
    p{margin:0}.desk-chart{min-width:0}.desk-plot{min-height:280px}}
  .quote-code{color:var(--muted);font:13px var(--mono);margin-top:-8px!important}
  .quote-price{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;strong{font-size:34px;font-weight:700;line-height:1.15}b{font-size:18px;font-weight:650}small{font-size:12.5px}}
  .quote-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;button{font-size:13px;padding:5px 14px}button:first-child{background:var(--accent);border-color:transparent;color:var(--on)}}
  .quote-refused{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 14px;border:1px solid var(--line);border-radius:9px;background:var(--paper);p{flex:1 1 220px;line-height:1.65}a{color:var(--accent)}
    button[data-primary]{background:var(--accent);border-color:transparent;color:var(--on)}}
  .quote-facts{margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:10px 14px;dt{font-size:12px;color:var(--muted)}dd{margin:0;font-size:16px;font-weight:650;white-space:nowrap}small{margin-left:5px;font-weight:400}}
  .quote-movers{h3{font-size:15px;font-weight:650;margin-bottom:4px}ul{list-style:none;margin:0;padding:0}
    li{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 9px;padding:6px 0;border-top:1px solid var(--line);font-size:13px}time{color:var(--muted);font-size:12px}b{font-weight:600}span{color:var(--muted)}}
}
.ta-terminal[data-narrow=true]{.workspace[data-quote]{grid-template-columns:minmax(0,1fr)}}
`
