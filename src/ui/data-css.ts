export const dataCss=`
.ta-terminal .data-manager{
  overflow:auto;min-height:0;min-width:0;background:var(--paper);padding:clamp(18px,4vw,44px);
  >*{max-width:860px;margin-inline:auto}
  h1{font-size:clamp(25px,3vw,34px);margin-block:2px 20px}
  h2{font-size:17px}
  p{overflow-wrap:anywhere}
  .data-manager .link-button{background:none;border:0;padding:0 4px;color:var(--accent);cursor:pointer;font:inherit}
  .data-manager .link-button:disabled{color:var(--muted);cursor:default}
  [data-signed-in] p{margin:0}
  .data-subhead{font-size:13px;font-weight:600;margin:14px 0 4px}
  .data-key{margin-top:8px}
  .data-key summary{cursor:pointer;color:var(--muted);font-size:13px}
  .data-lede{color:var(--muted);margin:-4px 0 18px;max-width:62ch}
  .data-notice{color:var(--accent);margin:0 0 12px}
  .quota{height:6px;border-radius:999px;background:color-mix(in srgb,var(--line) 70%,transparent);overflow:hidden;margin:4px 0 10px;max-width:360px}
  .quota span{display:block;height:100%;border-radius:inherit;background:var(--accent);transition:width .3s}
  .quota[data-low] span{background:var(--warning)}
  .data-summary{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;
    border:1px solid color-mix(in srgb,var(--accent) 22%,var(--line));border-radius:14px;
    background:color-mix(in srgb,var(--picked) 42%,var(--surface));padding:18px 20px;margin-bottom:12px}
  .data-summary p{color:var(--muted);margin-top:5px}
  .data-summary strong{color:var(--ink);font-size:15px;font-weight:550}
  .data-summary :is([role=status],small){color:var(--accent)}
  .data-summary button{font-weight:550;padding:9px 16px;min-height:40px}
  .badge,.data-missing,.data-neutral{display:inline-block;border-radius:999px;font-size:12px;padding:3px 9px;margin:0;white-space:nowrap}
  .data-neutral{background:var(--bubble);color:var(--muted)}
  .data-missing{color:var(--warning);background:color-mix(in srgb,var(--warning) 11%,var(--surface))}
  .data-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
  .data-group{padding:14px 2px;border-bottom:1px solid var(--line)}
  .data-group>p{margin-block:8px}
  .data-meta{color:var(--muted);font-size:13px}
  .data-table{overflow:auto}
  .data-coverage{width:100%;border-collapse:collapse;text-align:left}
  .data-coverage :is(th,td){border-bottom:1px solid var(--line);padding:8px 7px;font-size:13px}
  .data-coverage thead th,.data-coverage td{color:var(--muted);font-weight:450}
  .data-coverage tbody th{font-weight:550}
  .data-settings summary{cursor:pointer;color:var(--accent);font-weight:550}
  .data-settings>summary{width:fit-content;padding:8px 2px}
  .data-snapshots:not(.data-group){margin-top:10px;font-size:13px}
  .data-snapshots li{overflow-wrap:anywhere}
  .data-source{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:10px}
  .data-schedule{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin-block:12px}
  .data-schedule label{display:grid;gap:4px;color:var(--muted);font-size:13px}
  .data-schedule .data-checkbox{display:flex;align-items:center;gap:7px;font-size:14px;color:var(--ink)}
  .data-source select,.data-schedule input{font:inherit;color:inherit;border:1px solid var(--line);background:var(--surface);border-radius:7px;padding:5px 8px;max-width:100%}
  .data-schedule input{max-width:150px;accent-color:var(--accent)}
  .data-accent{color:var(--paper);background:var(--accent);border-color:var(--accent)}
  .data-error{color:var(--warning);margin-bottom:12px}
  .data-upgrade{font-size:14px;color:var(--accent);margin-left:auto}
  .analyst-list{display:grid;gap:8px;margin-block:10px}
  .analyst-row{display:flex;gap:10px;align-items:flex-start;font-size:14px}
  .analyst-row span{display:grid;gap:2px}
  .analyst-row small{color:var(--muted);font-size:12px}
  .analyst-row[data-limited] strong{color:var(--muted)}
  .analyst-row .analyst-limit{font-style:italic}
  .debate-rounds{display:flex;gap:10px;flex-wrap:wrap}
  .debate-choice{display:flex;gap:8px;align-items:flex-start;font-size:14px;border:1px solid var(--line,#e5e7eb);border-radius:8px;padding:8px 12px;cursor:pointer}
  .debate-choice:has(input:checked){border-color:var(--accent,#6366f1)}
  .debate-choice span{display:grid;gap:2px}
  .debate-choice small{color:var(--muted);font-size:12px}
  .analyst-list button{justify-self:start}
}
.ta-terminal .workspace[hidden]{display:none}
`
