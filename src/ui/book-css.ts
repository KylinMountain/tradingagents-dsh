/** A strategy's paper book: an account as a row of the strategies' page is, with its figures, its line and its record under it. The chart and the figures are the board trend's. */
export const bookCss=`
.ta-terminal{
  .book-account{grid-template-columns:minmax(0,1fr);[data-tone=up]{color:var(--up)}[data-tone=down]{color:var(--down)}
    >header>.muted b{font-weight:600}
    &[data-state=closed] .screen-name{color:var(--muted)}}
  .book-state{font-style:normal;font-size:11px;border:1px solid currentColor;border-radius:999px;padding:0 7px;line-height:17px;white-space:nowrap;color:var(--muted);
    &[data-kind=waiting]{color:var(--accent)}&[data-kind=frozen]{color:var(--warning)}}
  .book-status{color:var(--muted);&[data-kind=frozen]{color:var(--warning)}}
  .book-body{margin:4px 0 6px;
    >.subtle{justify-self:start;font-size:12.5px}
    .screen-caption{margin:0}
    .chart .book-ew path{stroke-width:1.3;stroke-dasharray:4 3}
    .chart-read [data-line]::before{content:"";display:inline-block;width:14px;margin-right:6px;vertical-align:middle;border-top:2px solid var(--ink)}
    .chart-read [data-line=own][data-tone=up]::before{border-color:var(--up)}.chart-read [data-line=own][data-tone=down]::before{border-color:var(--down)}
    .chart-read [data-line=ew]::before{border-top:1.5px dashed var(--steel)}
    .screen-table tbody th small{font-family:var(--mono)}.screen-table td small{display:block;font-size:11px;color:var(--muted)}}
  .book-head{margin:10px 0 -4px;font-size:14px;font-weight:650;small{margin-left:6px;font-size:12px;font-weight:400;color:var(--muted)}}
  .book-lists{margin:0;padding:0;list-style:none;display:grid;font-size:13px;
    >li{display:grid;grid-template-columns:52px minmax(0,1fr);gap:10px;padding:7px 0;border-bottom:1px solid var(--line)}
    time{font-family:var(--mono);color:var(--muted)}
    em{font-style:normal;font-size:12px;color:var(--warning)}}
  .book-picks{display:flex;flex-wrap:wrap;gap:4px 16px;>span{white-space:nowrap}small{margin-left:5px;font-size:12px}
    [data-pick=done]{font-weight:600}[data-pick=done] small{color:var(--accent);font-weight:400}[data-pick=none]{color:var(--muted)}}
  .book-start{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:12.5px;>button{font-size:12.5px;padding:3px 12px}>.muted{font-size:12.5px}}
  form.book-start{display:grid;gap:9px;padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
  .book-settings{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px 16px;align-items:end;
    label{display:grid;gap:3px;font-size:12px;color:var(--muted)}
    input:not([type=checkbox]){font-size:13px;padding:4px 9px;color:var(--ink);font-variant-numeric:tabular-nums}
    .book-check{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink);min-height:30px}}
}
`
