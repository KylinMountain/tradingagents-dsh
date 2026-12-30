/** The owner's screening rules: a rule as a list of conditions with what each leaves, then its stocks. */
export const screenCss=`
.ta-terminal{
  .screen-rule{display:grid;gap:10px;min-width:0;container-type:inline-size;font-variant-numeric:tabular-nums}
  .screen-steps{margin:0;padding:0;list-style:none;display:grid;
    >li{display:grid;grid-template-columns:minmax(150px,1.4fr) 210px minmax(40px,1fr) 78px 26px;align-items:center;gap:4px 12px;padding:6px 0;border-bottom:1px solid var(--line);font-size:13.5px;min-height:42px}
    >li:first-child .screen-what{grid-column:1/3;overflow-wrap:anywhere}
    >li[data-gone] button{justify-self:start;padding:2px 12px;font-size:12.5px}
    >li[data-gone] .screen-what{color:var(--muted);text-decoration:line-through}
    b{font-weight:600;text-align:right;white-space:nowrap}}
  .screen-what{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;em{font-style:normal;color:var(--muted)}}
  .screen-assumed{font-size:11px;color:var(--warning);border:1px solid currentColor;border-radius:999px;padding:0 7px;line-height:17px;white-space:nowrap}
  .screen-ends{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12.5px;white-space:nowrap;
    input{width:66px;padding:3px 7px;font-size:13px;text-align:right;color:var(--ink)}}
  li[data-edited] .screen-ends input{border-color:var(--accent)}
  .screen-bar{height:6px;border-radius:3px;background:linear-gradient(var(--accent),var(--accent)) 0/calc(var(--part)*100%) 100% no-repeat,var(--line)}
  .screen-drop{border:0;background:transparent;color:var(--muted);padding:2px 6px;font-size:15px;line-height:1}
  .screen-acts,.screen-tools{display:flex;flex-wrap:wrap;align-items:center;gap:7px;font-size:12.5px;button{font-size:12.5px;padding:4px 12px}input{font-size:13px;padding:4px 9px;width:200px}}
  :is(.screen-acts,.screen-tools,.screen-ask) button[data-primary]{background:var(--accent);color:var(--on);border-color:transparent}
  .screen-caption{font-size:12px;margin:2px 0 0}
  .screen-table{overflow-x:auto;
    table{border-collapse:collapse;width:100%;font-size:13px}
    th,td{padding:7px 0 7px 16px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap;font-weight:400}
    thead th{color:var(--muted);font-size:12px}
    th:first-child{text-align:left;padding-left:0}tbody th{font-weight:600}
    tbody th small{display:block;font-size:11px;font-weight:400;color:var(--muted)}
    td button{font-size:12px;padding:3px 9px}
    [data-tone=up]{color:var(--up)}[data-tone=down]{color:var(--down)}}
  .screen-ask{display:flex;gap:8px;align-items:stretch;margin:6px 0 10px;label{flex:1;min-width:0}textarea{display:block;width:100%;min-height:52px;resize:vertical;font:inherit;font-size:14px;line-height:1.5;padding:9px 12px;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:8px}textarea::placeholder{color:var(--muted)}button{min-width:76px}}
  .screen-asked{position:relative;margin:0 0 18px;padding:12px 14px 14px;border:1px solid var(--line);border-radius:12px;>.screen-tools{position:absolute;right:12px;top:10px;margin:0}
    .question-bubble{margin:0 0 12px;max-width:calc(100% - 170px);padding:6px 14px;font-size:14px;border-radius:14px;small{display:none}}
    .ticker{margin:0 0 10px;header :is(.mark,strong){display:none}}
    .agent-steps:has(>[data-state=doing])+.ticker header{display:none}}
  .agent-steps{margin:0 0 10px;padding:0;list-style:none;display:grid;gap:5px;font-size:13px;
    li{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;&::before{content:"✓";width:14px;text-align:center;color:var(--accent)}
      &[data-state=failed]::before{content:"–";color:var(--muted)}
      &[data-state=doing]::before{content:"";width:6px;height:6px;margin:0 4px;align-self:center;border-radius:50%;background:var(--accent);animation:ta-pulse 1.2s ease-in-out infinite}}
    small{font-size:12.5px;color:var(--muted)}}
  .screen-words{font-size:12.5px;margin-bottom:14px;summary{color:var(--muted);cursor:pointer}
    dl{margin:8px 0 0;display:grid;gap:7px}dl>div{display:grid;grid-template-columns:84px minmax(0,1fr);gap:10px}dt{color:var(--muted)}dd{margin:0;display:flex;flex-wrap:wrap;gap:3px 12px}}
  .screen-head{font-size:16px;margin:16px 0 2px;small{font-size:12px;font-weight:400;color:var(--muted)}}
  .screen-saved{display:grid;gap:7px;padding:12px 2px;border-bottom:1px solid var(--line);&[aria-busy=true]{opacity:.7}
    >header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;>.muted{font-size:12.5px}input{font-size:14px;padding:3px 8px}}
    >p{margin:0;font-size:12.5px}}
  .screen-daily{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font-size:12.5px;color:var(--muted);&[data-on]>label{color:var(--ink)}
    label{display:flex;align-items:center;gap:6px}select{font:inherit;padding:2px 6px;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:6px}small{font-size:12px;&[data-trouble]{color:var(--warning)}}}
  .screen-allow{font-size:12px;padding:2px 10px}
  .screen-plan{display:grid;gap:6px;margin:2px 0 12px;label{display:grid;grid-template-columns:84px minmax(0,1fr);gap:10px;align-items:start;font-size:13px;>span{color:var(--muted);line-height:28px}}
    textarea{font:inherit;font-size:13px;line-height:1.5;padding:4px 9px;min-height:28px;resize:vertical;field-sizing:content;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:6px;&::placeholder{color:var(--muted)}}}
  .screen-new{font-style:normal;font-size:11px;font-weight:400;color:var(--accent);border:1px solid currentColor;border-radius:999px;padding:0 6px;margin-left:6px}
  .screen-name{border:0;background:transparent;padding:2px 0;font-size:15.5px;font-weight:600;text-align:left;&::before{content:"›";display:inline-block;width:10px;margin-right:6px;text-align:center;line-height:1;color:var(--muted);transition:transform .15s}&[aria-expanded=true]::before{transform:rotate(90deg)}}
  .screen-tools{margin-left:auto}
  @container (max-width:620px){.screen-steps>li{grid-template-columns:minmax(0,1fr) auto 26px;
    .screen-ends{grid-column:1;grid-row:2}.screen-bar,>i{display:none}b{grid-column:2;grid-row:1/3}.screen-drop{grid-column:3;grid-row:1/3}}
    .screen-steps>li:first-child .screen-what{grid-column:1}}
}
`
