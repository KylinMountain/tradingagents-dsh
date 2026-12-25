# TradingAgents for DeepSeek Harness

**简体中文** | [English](README.en.md)

**装在 DeepSeek Harness 里的 A 股研究台。**
说出一只股票，一组智能体会去读资料、分正反两方争论，最后告诉你：现有资料能确认什么，有利的论据是什么，不利的论据和风险是什么。每一条都能点开看出处，并由独立的复核员核对过。它不判断看多还是看空，结论由你自己下。

[![CI](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml/badge.svg)](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/tradingagents-dsh)](https://www.npmjs.com/package/tradingagents-dsh)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/study-report.png">
  <img src="docs/images/demo.gif" alt="DeepSeek Harness 里的 TradingAgents：输入“分析一下贵州茅台，短线和长期分开看”，资料图表逐个出现，分析师、多空两位研究员、研究总监和复核员依次工作，最后给出短期和中长期分开的报告；随后是板块页和今日资讯页。" width="860">
</picture>

*这是一次真实研究的录屏，原本用时约 13 分钟，剪到 26 秒，数据截至 2026-12-24 收盘。只用来展示研究的样子，不代表对这只股票的看法。*

[能做什么](#能做什么) · [一次研究是怎么跑的](#一次研究是怎么跑的) · [安装](#安装) · [数据与套餐](#数据与套餐) · [文档](#文档)

---

## 能做什么

装好后，DSH 侧边栏会多出一个 **TradingAgents** 入口。在「研究」页提问，研究就在页面上一步步往下长：

1. **资料变成图表。** 先出来的是行情、估值和最近一期财报；资金流向、大盘、所属板块、新闻公告，由分析师按需要取用。
2. **解读写在图表旁边。** 分析师看出了什么，就写在它引用的数字旁边。
3. **正反两方辩论。** 一位研究员找有利的论据，一位找不利的，再由研究总监汇总。
4. **独立复核。** 复核员核对总监的小结，通过后报告才算完成。

<table>
  <tr>
    <td width="50%"><a href="docs/images/study-stream.png"><img src="docs/images/study-stream.png" alt="日 K 线和估值图，旁边是分析师分短期、中长期写的解读，引用的数字都有标记。"></a></td>
    <td width="50%"><a href="docs/images/study-report.png"><img src="docs/images/study-report.png" alt="报告的短期部分：资料显示的事实和各自的出处，下面并排列出有利的论据、不利的论据和风险。"></a></td>
  </tr>
  <tr>
    <td align="center"><b>资料</b>：图表和分析师的解读并排</td>
    <td align="center"><b>报告</b>：短期、中长期分开，正反两面都列</td>
  </tr>
  <tr>
    <td><a href="docs/images/boards.png"><img src="docs/images/boards.png" alt="板块页：当天的概念板块，按成员股的涨跌排序。"></a></td>
    <td><a href="docs/images/briefing.png"><img src="docs/images/briefing.png" alt="今日资讯页：夜间要闻，分要闻、公司与行业两部分。"></a></td>
  </tr>
  <tr>
    <td align="center"><b>板块</b>：市场在往哪里走</td>
    <td align="center"><b>今日资讯</b>：当天的消息，只写事实</td>
  </tr>
</table>

### 问一句，就有一组人去研究

- **直接说话就行。** “分析一下贵州茅台，重点看现金流”。写股票名或代码都可以，也可以指定日期：“截至 2026-12-18”。
- **团队不大，过程看得见。** 一位分析师、多头和空头两位研究员、一位研究总监、一位独立复核员，每个角色都是一个独立的 DSH 智能体。页面上能看到现在轮到谁、正在写什么、交给了谁。
- **短期和中长期分开看。** 同一只股票，未来几周和未来几年可能是两种样子，依据的资料也不同：短期看量价、资金和消息，中长期看业绩、估值和行业。默认两个都写；问“短线怎么看”或“长期拿着行不行”就只写一个，也可以在「设置」里选。
- **深浅自己选。** 默认的「标准」模式跑完整个团队；「快速」模式只有研究总监一人，调用一次模型，没有复核，报告里会写明。
- **可以接着问。** 研究完成后在同一个对话里追问。问它该不该买，它会把两面的论据再摆一遍，决定留给你。

### 报告经得起查

- **每个周期都写两面。** 先总结资料能确认什么，再按短期、中长期分别列出“有利的论据”和“不利的论据和风险”，最后是复核结论。
- **每条论据都有出处。** 点开任何一个角色，能看到它的原文和每条论据引用的资料。「本次用到的资料」列出了这次研究读过的全部内容。
- **数字会核对。** 插件把报告里的每个数字和它引用的资料比对，对不上的就在原处标出来。
- **缺资料就说缺。** 某一类资料没取到（比如公司公告），报告会写明，团队里每个角色也都会知道，不会靠猜。
- **写完不再变。** 资料在研究开始时就固定下来，之后的新数据不会改动已完成的报告。报告可以复制，也可以下载成 Markdown。

### 研究之外

- **市场概况，每一页顶部都有。** 主要指数的涨跌、上涨家数占比、成交额、涨停和跌停家数，以最近一次收盘为准。点「展开」看当天的完整情况。
- **板块。** 当天的全部概念板块（数据服务有同花顺概念时用概念，没有时用行业），可以按成员股近 20 日、近 5 日、当日的涨跌或主力净额排序。点开能看成员股，并直接开始研究或加入自选。
- **自选股。** 最多 30 只。「检查变化」会列出上次研究之后新出的财报、公告和新闻，以及股价变动了多少，方便判断哪只值得重新研究。它不会自己开始研究。
- **今日资讯。** 每天整理四次的市场要闻，只写事实。
- **历史研究。** 所有完成的研究，保持写完时的样子。

### 只做研究

研究只整理资料。它不说看多看空，不预测股价，不给目标价和仓位，不连券商，也不会下单。板块和资讯是对已经发生的行情和新闻的整理，不是推荐清单。这里的任何内容都不构成投资建议。

## 一次研究是怎么跑的

<p align="center">
  <img src="docs/images/how-it-works.png" alt="流程图：TradingAgents 面板把问题发给 DSH 里的插件宿主；对话智能体判断是不是一次新研究；宿主从 TradingAgents Cloud 一次取齐资料，然后带着研究团队工作；团队成员在 DSH Team 看板上领取任务，并调用你在 DSH 里设置的模型；核对过的结果写入研究记录。" width="860">
</p>

1. **你提问。** 对话智能体判断你是想开始一次新研究，还是在问之前的研究；新研究会排队。
2. **一次取齐资料。** 研究开始时从 TradingAgents Cloud 取：日线、估值、资金流向、财报、公告和新闻、当天全市场的情况，以及这只股票在所属概念板块里的位置。
3. **团队依次工作。** 标准模式下，分析师先看行情、估值和最近一期财报，再按问题取用其余资料（只问短线，就用不着三年的财报），然后按周期写出事实。正反两位研究员同时动笔，互相看不到对方写的内容（默认一轮，可在「设置」里改成两轮），之后是研究总监，最后是复核员。每个角色都是全新的 DSH 子智能体，只能看到它该用的资料和前面的结果；每一步都是 DSH Team 看板上的一个任务，可以点开查看。
4. **核对过才算数。** 每个角色交稿时要列出论据，每条都要引用真实的资料。交不出合格的稿子，会换一个新的智能体再试一次；还不行，研究就停下，不会编一个结果。复核员可以通过、退回重写一次，或者不通过。
5. **出报告。** 小结和复核都通过后，报告才会出现，并作为记录存在你的电脑上。

负责思考的是你自己的模型：插件用的就是 DSH 当前设置的模型，不另外要求配置模型或密钥。标准模式、一轮辩论的研究要调用五次模型。

## 安装

需要 DeepSeek Harness 0.3（在 0.3.0-rc.2 上测试过），桌面版或 DSH Web 都可以，并且里面已经有一个能用的模型。

### 1. 添加插件

**桌面版：** 在侧边栏打开「插件」，点「添加插件」，输入 `tradingagents-dsh`，点「安装」，再点「立即启用」。

**用终端**（先退出桌面版）：

```sh
dsh plugin --profile desktop add tradingagents-dsh
```

DSH Web 请改用 `--profile web`。

### 2. 提问

在侧边栏打开 **TradingAgents**，输入一只股票：“分析一下宁德时代”。不需要任何配置。如果 DSH 还没有可用的模型，面板会提示你先在 DSH 里登录或添加密钥。

研究、对话和缓存的数据都存在你电脑上的 `~/.dsh/data/tradingagents`。想换个位置，或者想让研究固定用某个模型，见 [docs/setup.md](docs/setup.md#where-studies-are-kept-and-which-model-runs-them)（英文）。

### 更新

- **更新插件：** 移除后重新添加即可，已有的研究不受影响。
- **镜像源还没同步到新版：** 每个 [GitHub Release](https://github.com/KylinMountain/tradingagents-dsh/releases) 都附有同一个安装包和它的 SHA-256：

  ```sh
  dsh plugin --profile desktop add https://github.com/KylinMountain/tradingagents-dsh/releases/latest/download/tradingagents-dsh.tgz
  ```

<details>
<summary>从源码构建</summary>

使用 **Node 24**：

```sh
npm ci --ignore-scripts
npm run build
npm test
npm pack --offline --ignore-scripts
dsh plugin --profile desktop add file:./tradingagents-dsh-0.1.0.tgz
```

想在不影响自己配置的临时环境里试用，见 [docs/setup.md](docs/setup.md#build-and-try-locally)（英文）。

</details>

## 数据与套餐

行情和资料来自 **TradingAgents Cloud**，字段和单位与 Tushare 一致。不用安装别的东西，也不用另开数据账号。

- **免费，不用登录。** 每台电脑每天有少量额度，按“一只股票一天”计算。今天还剩多少，在「设置 → 数据服务」里看。
- **付费套餐** 每天能研究更多股票，资料种类和免费版相同。套餐还没有开售，开售前设置页显示「暂未开放」。套餐跟着邮箱账号走：点「登录」，输入邮件里的验证码，就能在这台电脑、新电脑或重装插件后使用。插件不经手任何支付信息。
- **本地缓存。** 日线按股票存在你的电脑上，只补取缺少的交易日。
- **不够用会直说。** 额度用完或登录过期，研究会停下并说明原因；只缺一部分资料时，研究照常进行，并写明缺了什么。

**哪些信息会离开你的电脑：** 发给数据服务的请求带有股票代码、日期和这台电脑的一个随机编号；登录后还会带上套餐的密钥，登录时会发送你的邮箱地址。你的问题和报告不会发给数据服务，只会发给 DSH 里设置的模型；完成的研究存在你自己的电脑上。

## 文档

以下文档目前是英文。

| | |
| --- | --- |
| [docs/setup.md](docs/setup.md) | 全部设置、对话和研究的工作方式、本地试用构建 |
| [docs/research-roles.md](docs/research-roles.md) | 各研究角色如何作为 DSH 智能体运行 |
| [docs/architecture](docs/architecture) | 插件和数据服务的交互式架构图（HTML，用浏览器打开）及源文件 |
| [docs/releasing.md](docs/releasing.md) | 打标签、CI 和 npm 发布 |

## 致谢与许可

基于 [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345)。

按 [PolyForm Noncommercial License 1.0.0](LICENSE) 授权，非商业用途免费。商业使用需要另行授权，请[提交 issue](https://github.com/KylinMountain/tradingagents-dsh/issues) 联系。第三方声明见 [PROVENANCE.md](PROVENANCE.md)。
