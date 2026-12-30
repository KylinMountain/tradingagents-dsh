<p align="center">
  <img src="docs/images/icon.svg" alt="TradingAgents-AShare 图标：一只朝右的牛头" width="96">
</p>

<h1 align="center">TradingAgents-AShare for DeepSeek Harness</h1>

<p align="center"><b>简体中文</b> | <a href="README.en.md">English</a></p>

**装在 DeepSeek Harness 里的 A 股研究台。** 说出一只股票，一组智能体读资料、多空辩论、独立复核，交出一份每条都有出处的报告。

[![CI](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml/badge.svg)](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/tradingagents-dsh)](https://www.npmjs.com/package/tradingagents-dsh)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/flow.png">
  <img src="docs/images/flow.webp" alt="输入“分析一下宁德时代”，资料图表逐个出现，团队图上各席位依次工作，报告给出并排的有利和不利论据，最后是大盘、板块走势和个股行情。" width="860">
</picture>

*一次真实研究的录屏，约 5 分钟剪到 25 秒。*

## 安装

需要 DeepSeek Harness 0.3，并且已有能用的模型。

桌面版：侧边栏「插件」→「添加插件」→ 输入 `tradingagents-dsh` →「安装」→「立即启用」。

或者退出桌面版后用终端（DSH Web 用 `--profile web`）：

```sh
dsh plugin --profile desktop add tradingagents-dsh
```

然后在侧边栏打开 **TradingAgents-AShare**，输入“分析一下宁德时代”。不用配置。更新时移除再添加，已有研究不会丢。

## 能做什么

- **研究**：直接说话提问，也可以接着追问。默认看短期，在设置里可以加上中长期，两个期限分开写；有利和不利的论据都列出来。
- **直接问数据**：大盘、板块和概念、今日资讯、盘中行情、自选股，以及一只股票的价格、估值、筹码和公告，都可以在对话里直接问，回答只用页面上那些数据。等待时能看到它在想什么、在读什么。
- **查得到出处**：每条论据都能点开看原始资料；报告里的数字会自动核对，对不上的会标出来。
- **自选股**：列出上次研究之后的新财报、公告和新闻；可以打开“收盘后自动检查”，每个交易日收盘后自动查一遍，有新的财报、公告或新闻就提醒。
- **大盘**：各指数近期走势，逐日的涨跌家数、涨跌停和成交额图表，以及连板、封板率等数字；交易时段内叠加盘中快照。只列数字，不判断强弱。
- **筹码分布**：研究个股时按日线和换手率估算平均成本、获利盘和成本集中度。
- **板块**：在热力图和列表之间切换，点开板块看它近 120 个交易日的走势和成交额，以及个股热力图，选中股票即可研究或加入自选。
- **选股**：在研究对话里用自己的话说出条件，例如“市值不超过 200 亿、换手率 3% 到 8%”，助手把它变成一条看得见的规则，再按最近一个收盘日的数据筛选沪深 A 股。每个条件剩下多少只都列出来，数字可以直接改，规则可以存成自己的策略，连同为什么、怎么买、什么时候走一起保存在本机。“选股”页列出这些策略，点一条就筛出它的股票。打开“每天自动筛选”后，每个交易日到点自动筛一遍，有新进的股票就通知（DSH 要开着）。策略由你定：不提供现成策略，也不给股票打分或推荐。
- **个股行情**：在异动、板块成员和自选股里点股票名，旁边打开行情面板：最新价，近 120 个交易日的 K 线、成交量和均线，5、20、60 日涨跌。看行情不占研究额度。
- **盘中异动**：交易时段内，全市场几分钟内的快速涨跌、成交突然放大、触及涨跌停和涨停打开会列在大盘页，可以只看自选股；自选股有异动时每个页面顶部都会提示。只说发生了什么，不判断之后的走势。
- **盘中行情**：数据服务开启后，指数、自选股和板块显示带时间的快照。交易时段做的研究会固定当时的行情，报告里单独写一段“盘中”；收盘后再研究是另一份，两份都保留。日线均线只使用已收盘数据。
- **今日资讯**：每天四次的市场要闻，只写事实。

<table align="center">
  <tr>
    <td><a href="docs/images/study-stream.png"><img src="docs/images/study-stream.png" alt="日 K 线和估值图，旁边是分析师的解读。" width="380"></a></td>
    <td><a href="docs/images/study-report.png"><img src="docs/images/study-report.png" alt="报告：事实和出处，下面并排列出有利和不利的论据。" width="380"></a></td>
  </tr>
  <tr>
    <td><a href="docs/images/boards.png"><img src="docs/images/boards.png" alt="板块页：按成员股涨跌排序。" width="380"></a></td>
    <td><a href="docs/images/briefing.png"><img src="docs/images/briefing.png" alt="今日资讯页：夜间要闻。" width="380"></a></td>
  </tr>
</table>

## 研究怎么跑

分析师读资料，多头、空头两位研究员同时动笔，研究总监汇总，复核员核对后出报告。用的是你在 DSH 里设置的模型，默认一次研究调用五次。

<p align="center">
  <img src="docs/images/how-it-works.png" alt="流程图：面板把问题发给插件，插件从 TradingAgents-AShare Cloud 取资料，带着研究团队调用你的模型，核对后写入研究记录。" width="860">
</p>

## 数据与隐私

- 行情和资料由 **TradingAgents-AShare Cloud** 提供，每月有免费额度，不用登录；用邮箱登录后更多，也不收费。付费套餐还不能在线付款，可以加 QQ 群 895962111 申请开通。
- 研究和报告存在你自己的电脑上。你的问题只发给你设置的模型；数据服务只收到股票代码、日期、一个随机设备编号、插件版本和系统类型，登录后还有邮箱和套餐密钥；它按设备编号和大致地区统计使用人数。
- 插件每小时向 npm 镜像查一次有没有新版本，请求里只有包名。

## 更多

[设置说明](docs/setup.md) · [研究角色](docs/research-roles.md) · [架构图](docs/architecture) · [发布流程](docs/releasing.md)（均为英文）

仅供研究参考，不构成投资建议，也不会替你下单。

基于 [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345)。非商业用途免费（[PolyForm Noncommercial 1.0.0](LICENSE)），商用请[提 issue](https://github.com/KylinMountain/tradingagents-dsh/issues) 联系。第三方声明见 [PROVENANCE.md](PROVENANCE.md)。
