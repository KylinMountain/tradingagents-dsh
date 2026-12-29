// Lucide 1.42.0 icon geometry; see LUCIDE-LICENSE.txt.
import React from "react"
export const roleLabels:Readonly<Record<string,string>>={"desk_analyst":"分析师","market_analyst":"市场走势","social_media_analyst":"舆情","news_analyst":"新闻","fundamentals_analyst":"基本面","macro_analyst":"宏观与行业","smart_money_analyst":"资金动向","volume_price_analyst":"量价关系","bull_researcher":"多头研究","bear_researcher":"空头研究","research_manager":"研究总监","trader":"交易员","aggressive_analyst":"激进风控","neutral_analyst":"中性风控","conservative_analyst":"保守风控","risk_judge":"风控裁决","reviewer":"独立复核"}
export const roleName=(role:string)=>Object.hasOwn(roleLabels,role)?roleLabels[role]:role
const definitions:Readonly<Record<string,{nodes:readonly {type:string;attrs:object}[]}>>={
  "desk_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "m21 21-4.34-4.34"
        }
      },
      {
        "type": "circle",
        "attrs": {
          "cx": "11",
          "cy": "11",
          "r": "8"
        }
      }
    ]
  },
  "market_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M16 7h6v6"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "m22 7-8.5 8.5-5-5L2 17"
        }
      }
    ]
  },
  "social_media_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"
        }
      }
    ]
  },
  "news_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M15 18h-5"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M18 14h-8"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2"
        }
      },
      {
        "type": "rect",
        "attrs": {
          "width": "8",
          "height": "4",
          "x": "10",
          "y": "6",
          "rx": "1"
        }
      }
    ]
  },
  "fundamentals_analyst": {
    "nodes": [
      {
        "type": "rect",
        "attrs": {
          "width": "16",
          "height": "20",
          "x": "4",
          "y": "2",
          "rx": "2"
        }
      },
      {
        "type": "line",
        "attrs": {
          "x1": "8",
          "x2": "16",
          "y1": "6",
          "y2": "6"
        }
      },
      {
        "type": "line",
        "attrs": {
          "x1": "16",
          "x2": "16",
          "y1": "14",
          "y2": "18"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M16 10h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 10h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M8 10h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 14h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M8 14h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 18h.01"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M8 18h.01"
        }
      }
    ]
  },
  "macro_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M5 21v-6"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M12 21V3"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M19 21V9"
        }
      }
    ]
  },
  "smart_money_analyst": {
    "nodes": [
      {
        "type": "line",
        "attrs": {
          "x1": "12",
          "x2": "12",
          "y1": "2",
          "y2": "22"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"
        }
      }
    ]
  },
  "volume_price_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"
        }
      }
    ]
  },
  "bull_researcher": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M9 18v-6H5l7-7 7 7h-4v6H9z"
        }
      }
    ]
  },
  "bear_researcher": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M15 6v6h4l-7 7-7-7h4V6h6z"
        }
      }
    ]
  },
  "research_manager": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M12 18V5"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M17.997 5.125a4 4 0 0 1 2.526 5.77"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M18 18a4 4 0 0 0 2-7.464"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M6 18a4 4 0 0 1-2-7.464"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M6.003 5.125a4 4 0 0 0-2.526 5.77"
        }
      }
    ]
  },
  "trader": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"
        }
      },
      {
        "type": "rect",
        "attrs": {
          "width": "20",
          "height": "14",
          "x": "2",
          "y": "6",
          "rx": "2"
        }
      }
    ]
  },
  "risk_judge": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "m9 12 2 2 4-4"
        }
      }
    ]
  },
  "aggressive_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"
        }
      }
    ]
  },
  "neutral_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M12 3v18"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "m19 8 3 8a5 5 0 0 1-6 0zV7"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "m5 8 3 8a5 5 0 0 1-6 0zV7"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M7 21h10"
        }
      }
    ]
  },
  "conservative_analyst": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
        }
      }
    ]
  },
  "holders": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M16 3.128a4 4 0 0 1 0 7.744"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M22 21v-2a4 4 0 0 0-3-3.87"
        }
      },
      {
        "type": "circle",
        "attrs": {
          "cx": "9",
          "cy": "7",
          "r": "4"
        }
      }
    ]
  },
  "valuation": {
    "nodes": [
      {
        "type": "path",
        "attrs": {
          "d": "m12 14 4-4"
        }
      },
      {
        "type": "path",
        "attrs": {
          "d": "M3.34 19a10 10 0 1 1 17.32 0"
        }
      }
    ]
  }
}
function Glyph({name}:{name:string}) {
  const icon=definitions[name]
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon?icon.nodes.map((n,index)=>React.createElement(n.type,{...n.attrs,key:index})):<path d="M7 12h10m-5-5v10"/>}</svg>
}
export function RoleIcon({role}:{role:string}) {
  // The reviewer does the judge's job in the standard flow and shares its icon.
  return <span className="role-icon" data-role={role} aria-hidden="true"><Glyph name={role==='reviewer'?'risk_judge':role}/></span>
}
// A kind of evidence has the icon of the analyst who used to read it.
const kinds:Readonly<Record<string,string>>={flow:'smart_money_analyst',market:'market_analyst',fin:'fundamentals_analyst',val:'valuation',news:'news_analyst',brd:'macro_analyst',hold:'holders'}
export function KindIcon({kind}:{kind:string}) {
  return <span className="kind-icon" aria-hidden="true"><Glyph name={kinds[kind]??''}/></span>
}
