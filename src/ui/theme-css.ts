/**
 * The colours of the whole plugin, one set for each theme of the shell: light for its light theme, graphite for its dark one.
 * Text is 4.5:1 or better on the page, a card and a card's head; the colours of the evidence are told apart on both grounds.
 */
const light=`color-scheme:light;--paper:#eef1f8;--surface:#fff;--head:#f5f7fc;--line:#d9dfec;--ink:#1c2030;--muted:#596179;--accent:#4f56b8;--picked:#e6e9fb;--bubble:#e2e7f7;--ring:#4f56b8;--warning:#805212;--up:#cf2f3e;--down:#0b7d52;
  --on:#fff;--track:#e9edf6;--grid:#e4e9f3;--zero:#a3acc2;--pale:#7fc9cf;--spark:#1c2030;--blend:source-over;--glow:#eaeefb;
  --sheet:#f5f7fb;--title:#35270f;--gilt:#8d6117;--cream:#fffbf0;--rose:#b4513f;--steel:#456a9f;--soft:#454c60;--wash:6%;
  --flow:#2465e0;--market:#a35f00;--fin:#0b7c84;--val:#7d49d8;--news:#637508;--brd:#c02f80;--hold:#6b4636;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,"PingFang SC","Microsoft YaHei",monospace;`
const dark=`color-scheme:dark;--paper:#17191d;--surface:#212429;--head:#272b31;--line:#3a3f48;--ink:#f2f4f7;--muted:#abb2bd;--accent:#f0a41c;--picked:#343a43;--bubble:#30353d;--ring:#fff;--warning:#f0c477;--up:#ff5c6b;--down:#2fd680;
  --on:#101216;--track:#17191d;--grid:#2f343c;--zero:#6d7582;--pale:#c4f3f5;--spark:#fff;--blend:lighter;--glow:#25292f;
  --sheet:#1b1e23;--title:#f6e9cf;--gilt:#e0ad55;--cream:#2a2720;--rose:#e89a86;--steel:#86aadd;--soft:#c9ced6;--wash:9%;
  --flow:#3f83f8;--market:#f0a41c;--fin:#1fb2cc;--val:#a77bf7;--news:#c3c73a;--brd:#ea66ca;--hold:#a9825c`
/** The host's word for its theme, else what the system asks for. */
export const themeCss=`
.ta-terminal{${light}}
.ta-terminal[data-theme=dark]{${dark}}
@media(prefers-color-scheme:dark){.ta-terminal:not([data-theme]){${dark}}}
`
