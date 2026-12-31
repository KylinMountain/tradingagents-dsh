/** The owner's own trades: the form a trade is typed into, and what is wrong beside the row it concerns. The tables and the figures are those of the strategies and their books. */
export const tradeCss=`
.ta-terminal{
  .view-mark{font-style:normal;font-size:11px;font-weight:400;letter-spacing:0;color:var(--muted);border:1px solid currentColor;border-radius:999px;padding:0 6px;margin-left:6px;line-height:16px;vertical-align:1px;white-space:nowrap}
  h2>.view-mark{margin-left:0;align-self:center}
  .trade-figures{.book-head:first-of-type{margin-top:6px}
    .screen-table tbody th small{font-family:var(--mono)}.screen-table td small{display:block;font-size:11px;color:var(--muted)}
    tr[aria-busy=true]{opacity:.6}}
  .trade-flag{display:block;min-width:18em;font-style:normal;font-size:12px;font-weight:400;color:var(--warning);white-space:normal}
  .screen-table .trade-note{white-space:normal;text-align:left;min-width:120px;max-width:260px;overflow-wrap:anywhere;color:var(--muted)}
  .screen-table .trade-acts{button{margin-left:6px}}
  .trade-review{margin:4px 0 12px;padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:var(--surface);strong{font-weight:600}&[data-open=false] strong{color:var(--muted)}}
  .trade-form{display:grid;gap:9px;margin:4px 0 14px;padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:var(--surface);&[aria-busy=true]{opacity:.7}}
  .trade-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px 16px;align-items:end;
    label,fieldset{display:grid;gap:3px;font-size:12px;color:var(--muted);min-width:0}
    input:not([type=radio]){font-size:13px;padding:4px 9px;color:var(--ink);font-variant-numeric:tabular-nums;width:100%}
    input[type=date]{color-scheme:inherit}
    fieldset{border:0;margin:0;padding:0;grid-template-columns:auto auto;justify-content:start;column-gap:14px}
    legend{padding:0;margin-bottom:3px}
    fieldset label{display:flex;align-items:center;gap:5px;font-size:13px;color:var(--ink);min-height:29px;cursor:pointer}
    .trade-why{grid-column:1/-1}}
}
`
