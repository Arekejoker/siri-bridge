# SiriBridge · iPhone

![傲慢的数字人头像](assets/aoman.jpg)

**作者 · 傲慢**　｜　基于 baby (Yu9191) 的 siri-llm

给国行 iPhone 的千问扩展加一个模型选择器。可以用 DeepSeek 做日常问答、Claude 写稿、Gemini 看图，也可以只填一个 OpenAI Key。

[下载 Stash 完整版](https://raw.githubusercontent.com/Arekejoker/siri-bridge-stash/main/dist/SiriBridge.stoverride) · [Agent Skill](skills/siribridge-setup/SKILL.md) · [真机验收清单](docs/DEVICE_CHECK.md) · [数据与隐私](SECURITY.md) · [MIT 许可证](LICENSE)

**0.1.0-beta.12** 面向已经能在 Siri 里使用千问的个人设备。项目独立开发，未获 Apple 或模型服务商背书。插件在本机处理匹配的千问扩展请求，系统界面仍会显示「千问」。它不会修改 iOS，也不接管闹钟、电话等 Siri 系统功能。

当前版本已做离线模拟测试。各家 API 的实际可用性、不同 iOS 版本上的识图、写作和图片显示仍需真机验证。系统更新可能改变扩展行为。

## 从 GitHub 安装到 Stash

已有 Stash 5.0+ 的用户可以直接导入完整版。先停用其他 Siri 覆写，确认对 Siri 说「让千问讲个故事」能得到千问回答。请先阅读[数据与隐私](SECURITY.md)，API Key 会以明文保存在客户端的脚本存储中。

1. 在 Stash 打开「覆写 → ＋ → 从 URL 下载」，复制下方地址。这个地址跟随 main 分支更新，导入或更新前请核对内容。

   ```text
   https://raw.githubusercontent.com/Arekejoker/siri-bridge-stash/main/dist/SiriBridge.stoverride
   ```

2. 启用 SiriBridge，确认 Stash 已连接，覆写、脚本和 MitM 已开启。仅使用自己在本机生成并信任的证书。
3. 对 Siri 说「让千问测试插件」。看到版本和四位校验码后，再按下方「本机设置」添加账户、选择模型。这个测试不会调用第三方模型。

下文提到的安装向导是可选的配套网站，源码在 [wizard](wizard/)。本仓库没有提供公共托管的安装页。使用 Stash 完整版可以跳过向导和简明版步骤。

## 让 AI 每次带你做一步

**不用安装 Skill**　可以直接复制 [SKILL.md](skills/siribridge-setup/SKILL.md) 中「逐步引导」及之后的内容给 AI。若有安装向导，选择客户端，找到「让 AI 带我一步步装」，点「复制给 AI」。粘贴到你常用的 AI 对话框，补一句当前进度，例如「我用小火箭，已经看到校验码了，在哪里填 Key？」。也可展开预览手动复制。向导不会读取剪贴板或自动发送任何消息。

**使用 Agent Skill**　从 GitHub 下载项目源码后，可将 [skills/siribridge-setup](skills/siribridge-setup/) 整个目录复制到 Agent 的技能目录。使用安装向导的用户可展开「安装 Agent Skill」，下载并解压 `siribridge-setup.zip`，把整个 `siribridge-setup` 文件夹放入 Agent 的技能目录。新对话里可以这样问。

> 用 siribridge-setup 带我把 Siri 接到 DeepSeek。我用 Stash，已经导入了，脚本列表显示 0。一次带我做一步，先不做付费测试。

助手根据你回复的结果继续。比如上面的情况会先请你说「让千问测试插件」，确认手机能否显示版本和校验码。看到校验码说明插件已运行，不能证明 DeepSeek 已成功调用。

安装 Skill 不会更改手机。Stash 用户可将压缩包中的 `assets/SiriBridge.stoverride` 传到自己的 iPhone，用 Stash 打开。其他客户端请回到可信安装页下载相应资源。API Key 只在 iPhone 本机设置页填写，切勿发给 AI。无需提供证书、订阅链接或完整日志。

## 选择代理软件

在 iPhone Safari 打开安装页，选择正在使用的客户端，再点导入。未跳转时展开「没跳转？手动导入」，按提示复制对应资源地址。启用前停用其他 SiriBridge 版本，阅读[数据与隐私](SECURITY.md)。请只在自己管理的设备上使用。

| 客户端 | 导入内容 | 说明 |
| --- | --- | --- |
| Shadowrocket（小火箭） | 远程模块 | [社区导入说明](https://github.com/osience/shadowrocket)，实验适配 |
| Surge | [模块](https://manual.nssurge.com/profile/module.html) | [通过 URL 导入](https://manual.nssurge.com/tools/url-scheme.html)，实验适配 |
| Loon | [插件](https://nsloon.app/docs/Plugin/) | [通过 URL 导入](https://nsloon.app/docs/Scheme/)，实验适配 |
| Quantumult X | [远程重写](https://github.com/crossutility/Quantumult-X/blob/master/url-scheme.md) | 只添加重写资源。请求直接返回、超时和二进制图片均待真机确认 |
| Stash | [覆写](https://stash.wiki/configuration/override) | 完整版和单服务商简明版，脚本内嵌 |

前四款使用完整版预设，导入时需能访问安装站点上的三个脚本。下载失败时检查该客户端能否访问站点，确认脚本已完成更新。首次使用先说「让千问测试插件」，核对版本和校验码，再在同一台设备的 Safari 打开 [本机设置](https://siribridge.invalid/)。该页仅在对应插件和本机 HTTPS 解密生效时可用。若有证书警告或地址变化，停止输入密钥。换客户端需要重新设置密钥和模型。

五款客户端共用问答、写作和设置逻辑。首页卡片和原生参数页目前仅为 Stash 提供。付费绘图前请先验证「让千问测试图片」。离线测试无法证明设备上的导入、域名处理、图片展示或真实服务调用均可用。

## Stash 简明版

安装向导是配套网页，日常使用只需要 Stash。请先确认 Stash 5.0+ 已连接、Siri 能正常使用千问，并了解[本机 HTTPS 解密与数据去向](SECURITY.md)。

1. 在安装向导的下拉框里选择拥有 API 密钥的服务商。内置服务没有密钥时，展开「还没有密钥？」前往官方控制台。安装向导不接收密钥。
2. 默认仅文字问答。其他功能在下拉框内按需选择。DeepSeek 版不提供 PDF，OpenAI 和 Gemini 版支持绘图，联网搜索仅在 OpenAI 版提供。
3. 停用其他 Siri 覆写，点「用 Stash 导入」。启用覆写，无需在参数页粘贴密钥。若无跳转，复制地址到 Stash 的「覆写 → ＋」从 URL 下载，或把下载的文件用 Stash 打开。
4. 确认覆写、脚本和 MitM 已开启。按下方「本机设置」保存密钥并从返回的列表选择模型。先说「让千问测试插件」核对版本和校验码，再说「让千问测试模型」做一次可能计费的联网验证。

简明版固定使用所选服务商，在本机设置页更改功能和模型。切换前可说「让千问清除插件记录」，同一时间只启用一份覆写。需要语音切换、多家服务商或自定义价格时，使用向导底部的完整版入口。

## 本机设置 · 密钥与模型

首次设置时，页面顶部按「客户端 → 安装 → 密钥 → 模型 → 完成」显示进度。选择客户端后跳转导入，启用插件并打开本机设置页。成功读取本机配置后，前两步才会显示绿色对勾。完成后再打开会直接显示首页。升级时，已保存且仍有可用模型的旧配置可直接使用。

1. 导入后，在 **Stash → 覆写** 启用 SiriBridge，保持已连接。回到 **Stash 首页**，向下滚动，点 **SiriBridge · 配置 API Key ↗** 卡片。也可用同一台 iPhone 的 Safari 打开 [本机设置](https://siribridge.invalid/)，网址为 **https://siribridge.invalid/** 。安装页和本机设置页均可点「复制网址」。如果浏览器禁止自动复制，长按大字网址复制。[Stash 参数表单](https://stash.wiki/configuration/override)没有专门的跳转按钮。参数页第一项「勿填密钥 · 设置网址长按复制」仅供复制，请勿修改或填入密钥。要直接打开，请使用[首页卡片](https://stash.wiki/script/tile)。这个保留地址由 Stash 在手机上响应。若网页无法访问，检查是否启用新版、连接和脚本是否正常。出现证书警告时不要继续。
2. 选择服务商，粘贴专用密钥，点「保存并读取模型」，插件会立即向所选服务商请求列表。输入框遮挡内容，保存后不再显示原值。密钥明文保存在当前客户端的脚本存储中，未使用 iOS 钥匙串。插件不把密钥上传给作者或下载站，刷新列表和调用模型时会发送给对应服务商验证。Beta 4 和 Beta 5 的本机密钥仍可使用。升级后请核对模型和功能选择。更早版本的明文密钥参数需手动清理。
3. 只有保存了密钥且该账户接口返回的兼容型号才能选择。任一启用的账户读到型号后，点「下一步 · 选择模型」。也可以返回「所有服务商」，添加其他账户后再一起分配。已保存密钥的老用户可点「刷新模型」。更换或移除密钥、列表为空或读取权限失效（401、403）时，原列表失效。临时网络故障会保留同一密钥上次读取的完整列表。读取成功不保证可调用或有额度。
4. 每项功能只选一次。选模型即开启，选「关闭」停用该项。写作、识图和 PDF 可选「跟随默认模型」。如果默认对话关闭或模型不支持该任务，请单独选一个可用模型。比如要用 Gemini 绘图，保存 Gemini 密钥，等列表加载后在「绘图模型」选择接口返回的绘图型号，点「保存并完成配置」。完成页会显示已开启的功能和对应的 Siri 指令。
5. 模型只在本机网页选择。旧版 Stash 参数里的静态选项不再生效，升级后请检查各项设置。预设型号只有出现在账户列表里才能使用。显示「待选择」时，请选一个型号或「关闭」。完成配置至少需要一个可用型号。若要停用所有模型，可单独保存停用状态。点「恢复默认选项」会清除当前预设的本机选择，保留密钥。

接口说明见 [OpenAI](https://developers.openai.com/api/reference/resources/models/methods/list)、[DeepSeek](https://api-docs.deepseek.com/api/list-models/)、[Claude](https://platform.claude.com/docs/en/api/models/list) 和 [Gemini](https://ai.google.dev/api/models)。

## 日常使用

- **首页**显示默认对话模型、今日用量、已开启的功能和最近 10 分钟内最多 8 条请求。调用后点「刷新」查看。统计只覆盖插件收到的响应，以服务商账单为准。
- **服务商**中点已有账户可刷新、搜索型号、修改备注、更换密钥或停用。点「＋ 添加账户」可为同一家添加第二把密钥或另一个自定义地址。每个账户独立保存密钥和列表。简明版仅显示安装时选的服务商。
- **功能**中按账户分组选模型。比如两个 OpenAI 账户都有同一个型号，可以让个人账户回答问题、工作账户负责写作。点「保存功能设置」生效。停用或移除账户后请重新分配受影响的功能，插件不会自动轮换密钥。
- **设置**中可切换浅色、深色或跟随系统，分别编辑对话、写作和视觉识别提示词。清除本机记录会保留账户、密钥、模型选择和提示词。

「测试连接」只针对所选账户的一个对话型号，确认后会发送一条固定的短请求，可能计费。它不会附带聊天记录或附件，也不能验证绘图、识图等其他能力。

## 自定义接口

支持 OpenAI、Anthropic（Claude）、Gemini、DeepSeek 和「自定义」五种类型，每种都可添加多个账户。简明版在安装向导中选一家，完整版在本机页切换。安装向导不会收集自定义地址或密钥。

1. 启用插件，打开本机设置页，在「服务商」中点「自定义」，或点「＋ 添加账户」再选「自定义」。按服务商说明选择 OpenAI 兼容的 Chat Completions 或 Responses。
2. 填写 HTTPS 域名和基础路径，例如 `https://gateway.example.org/v1`。保留服务商要求的路径和端口，插件会追加 `/chat/completions` 或 `/responses`。不要填写完整请求接口、查询串、IP 地址或 HTTP 地址。
3. 填写该服务商的专用 API Key，确认地址后点「保存并读取模型」。插件会请求基础地址下的 `/models`，支持 `vendor/model-name` 等型号。自定义服务必须提供兼容的列表接口，不能手填模型绕过列表。
4. 在「默认对话模型」或「写作模型」中选择自定义型号并保存。仅保存接口不会切换正在使用的内置模型。若默认对话已选自定义，可说「让千问测试模型」核对返回标识，可能计费。

自定义仅支持文本问答、写作和可选的会话记忆。附件不会发给自定义接口。联网、识图、PDF 和绘图仍需另选受支持的内置模型。服务端应支持 Bearer 鉴权和非流式响应。使用第三方接口前请阅读[数据去向](SECURITY.md)。

## 直接使用 Stash 完整版

1. 先在未启用插件时确认「让千问讲个故事」能得到正常回复。没有千问扩展的设备无法通过此插件开通。
2. 使用 Stash 5.0 或更高版本。停用其他处理同一扩展的覆写，包括旧版、简明版、Siri Lite 和 Siri Full。先读[隐私说明](SECURITY.md)，确认理解 Stash 在本机解密相关流量的影响。仅使用自己设备生成的 CA。
3. 下载上方安装包，用 Stash 打开。也可以在文件页复制 **Raw** 地址，在 Stash 的「覆写」里从 URL 添加。脚本已经内嵌，无需再导入 JS。
4. 启用覆写，确认 Stash 已连接，覆写、脚本和 MitM 已开启。先不填密钥，对 Siri 说 **「让千问测试插件」**。应看到 SiriBridge 版本号和四位校验码。这个步骤不调用模型 API。
5. 打开本机设置页，保存密钥，等列表加载后选择默认对话模型并保存。其他功能先保持关闭。说 **「让千问测试模型」**，再问一个普通问题，例如「让千问用一句话解释潮汐」。

测试模型会发起一次简短的 API 请求，可能计费。插件读取服务商返回的模型标识并生成提示语。即使听见「我是 GPT 6.3 Astra」，也只能说明该次测试收到了对应标识。普通对话请结合「让千问查看插件状态」和服务商用量核验。

## 完整版先试这四句

| 对 Siri 说 | 预期结果 |
| --- | --- |
| 让千问查看插件作者 | 展示傲慢的数字人原图。图片内嵌，不调用绘图接口 |
| 让千问切换到 Claude | 仅文字对话临时切换十分钟，需先保存 Claude 密钥并读取列表。也支持 GPT、DeepSeek、Gemini 和自定义接口 |
| 让千问画一只猫 | 先选择绘图模型。检查主题后，60 秒内说「让千问确认绘图」加本次四位数字，或说「让千问取消绘图」 |
| 让千问联网搜索今天的科技新闻 | 在「联网搜索」中单独选择 OpenAI 模型。只发送本次查询，成功时返回来源链接 |

**切换范围**　语音切换对本机使用此插件的文字会话生效，不会修改 Stash 参数。十分钟后自动恢复，也可说「让千问恢复默认模型」。写作和附件始终使用各自的设置，选择跟随时使用生效中的默认对话模型。说出默认服务商时会恢复默认账户。切到其他服务商时，若有多个可用账户，请在「功能」中指定账户，语音指令不会代选。语音切换只使用账户列表里的预设型号或唯一的对话型号。若有多个候选但没有预设型号，请在本机网页选择。实际权限需用「测试模型」检查。

**绘图费用**　开启插件的绘图选项后，每次生成都要确认。超时或取消不会向所选绘图服务商发起生成请求。确认码和插件自测校验码用途不同。插件识别到绘图问价时会本地提示。绘图关闭时，绘图请求仍有可能由千问处理。确认后如遇超时请先核对账单。不要重复确认或并发发送请求。

**联网与来源**　[OpenAI 联网搜索](https://developers.openai.com/api/docs/guides/tools-web-search/)可能另计费，每次请求最多允许一次工具调用。仅在收到已完成的搜索事件和 HTTPS 引用时展示结果。来源链接能否直接点击取决于系统界面。普通问答默认保持原文，打开「在回答末尾显示服务商和模型」即可显示来源。临时切换时自动标注，写作正文不追加标签。「配置」表示 API 未回报模型 ID。

## 按任务选模型

| 任务 | 怎么配置 | 发送什么 |
| --- | --- | --- |
| 文字问答 | 默认开启，选择对话模型 | 当前问题和自定义提示词 |
| 写作工具 · 创作 | 在写作模型中选型号或跟随默认 | 创作要求和随请求附带的文本 |
| 识图、视觉智能 | 选择视觉识别模型 | 本轮随请求传入的图片和文字 |
| PDF 摘要 | 选择 PDF 阅读模型，实验功能 | 内嵌 PDF 和文字。DeepSeek 路径不接受 PDF |
| 画图 | 单独开启 OpenAI 或 Gemini 绘图，另计费 | 确认后发送主题，如「海边灯塔」 |
| 连续追问 | 选择最近 1、2 或 4 轮 | 同一会话、入口、服务商和模型最近指定轮数的文字 |

**带附件时使用对应的识图或 PDF 模型**，包括写作附图。文字和附件一起发送，写作和相应的附件功能均需开启。图片和 PDF 一起提交且两者模型不同时，会提示分开发送。插件不自动换服务商或重试。关闭功能或遇到无法识别的请求时，系统可能继续交给原扩展处理。明确的联网搜索口令在未开启时会收到本机提示。

可以在本机设置页切换各家的模型。预设仅供尝试，需有对应 API 权限和额度。请核对[OpenAI](https://developers.openai.com/api/docs/models/gpt-6.3-astra)、[DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/)、[Claude](https://platform.claude.com/docs/en/api/messages/create)、[Gemini](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash) 的接口与模型支持情况。[OpenAI 绘图](https://developers.openai.com/api/docs/guides/image-generation/)和 [Gemini 绘图](https://ai.google.dev/gemini-api/docs/image-generation)单独配置。插件不读取聊天应用的订阅或登录状态。

## 常用口令

以下口令前加「让千问」。插件命中后在本机回应，无需 API Key。

| 口令 | 用途 |
| --- | --- |
| 查看当前模型 | 查看文字对话当前配置，不发送模型测试 |
| 查看插件帮助 | 忘了口令时先问这一句 |
| 测试插件 | 查看版本、对话服务商和校验码，日志中应有相同校验码 |
| 查看插件功能 | 核对开关和分工 |
| 查看插件状态 | 查看最近一次处理结果、用时和接口回报的模型 |
| 查看今日用量 | 按服务商汇总本机收到的调用结果 |
| 测试图片、查看图片状态 | 用内置三色图检查显示，未调用生图接口 |
| 查看上次绘图 | 绘图开启时重看缓存，不重新生成 |
| 清除插件记录 | 清除临时切换、待确认绘图、记忆、状态、用量和缓存图，保留参数和 Key |

### 用量怎么算

按设备本地日期统计。能解析的成功 HTTP 响应和截断回复均可能计入，缺失用量会单独标注。超时、网络失败、并发写入或存储失败可能造成遗漏。以服务商账单为准。

可选单价按**请求的模型 ID**匹配，格式为 `模型ID=每百万输入美元/每百万输出美元`，多组用逗号分隔。假设填入 `example-model=2/4`，输入 100、输出 50 个 token，估算为 0.0004 美元。示例价格仅演示计算。绘图和联网请求不估价，缓存折扣、分档与特殊计价未纳入。

## 开发与来源

使用 Python 3.10+、PyYAML 和 Node.js 22+。测试在隔离环境中执行安装包内的脚本，无需密钥。

```sh
python3 -m pip install -r requirements-dev.txt
python3 build.py
python3 build.py --check
python3 verify_release.py
node --test test.mjs
python3 build_site.py
python3 test_site.py
node --test test_clients.mjs
```

安装包构建时自动从 Skill 的「逐步引导」段生成可复制指引。生成的 `out/install/siribridge-setup.zip` 只打包技能说明、界面元数据、许可证与同一版本的无密钥 Stash 覆写。

默认构建使用保留的示例地址，供本机测试。正式部署前请用实际 HTTPS 目录重新生成模块和插件，例如 `python3 build_site.py --base-url https://downloads.example.org/siribridge/v8/`。路径会写入安装包，请勿使用带凭证或令牌的地址。客户端只会在部署目录匹配时显示远程导入按钮。

安装向导源码位于 `wizard/`。构建后只将 `out/install/` 整个目录放到可信 HTTPS 静态站点，保留子目录和文件名。带尾斜杠的目录地址或 `index.html` 打开客户端选择页，`install.html` 和 `stash.html` 分别直达 Stash 完整版和简明版。网页根据所在地址生成[导入远程覆写链接](https://stash.wiki/faq/url-schema)。浏览器无需上传密钥或运行本地服务。可选的 `python3 check_browser.py` 与 `python3 check_settings.py` 需要已安装 Playwright 和 Chromium，通过本地模拟 HTTPS 路由检查移动端流程。

编辑 `src/` 后重新构建，提交时同时更新 `dist/`。Stash 覆写内嵌脚本，其他客户端的配置引用 `clients/` 中带内容摘要的脚本。发布新版本时请保留旧版本的资源。

部分消息格式、写作、图像与字节处理代码改编自 [baby (Yu9191) 的 siri-llm 1.6.2](https://github.com/githubdulong/Script/tree/0269e9de4ee4ccc120a6fe1585b68e760e9c0c45/BabyBackup/siri-llm)，保留原作者署名与 MIT 许可证。新增 Stash 表单、服务商适配、会话管理、用量统计和测试。参考 [Stash 覆写与参数](https://stash.wiki/configuration/override) 和 [MitM 说明](https://stash.wiki/http-engine/mitm)。
