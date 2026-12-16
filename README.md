# SiriBridge · Stash

![傲慢的数字人头像](assets/aoman.jpg)

**作者 · 傲慢**　｜　基于 baby (Yu9191) 的 siri-llm

给国行 iPhone 的千问扩展加一个模型选择器。可以用 DeepSeek 做日常问答、Claude 写稿、Gemini 看图，也可以只填一个 OpenAI Key。

[直接下载完整版](dist/SiriBridge.stoverride) · [真机验收清单](docs/DEVICE_CHECK.md) · [数据与隐私](SECURITY.md) · [MIT 许可证](LICENSE)

**0.1.0-beta.4** 面向已经能在 Siri 里使用千问的个人设备。项目独立开发，未获 Apple 或模型服务商背书。插件在本机处理匹配的千问扩展请求，系统界面仍会显示「千问」。它不会修改 iOS，也不接管闹钟、电话等 Siri 系统功能。

当前版本已做离线模拟测试。四家 API 的实际可用性、不同 iOS 版本上的识图、写作和图片显示仍需真机验证。系统更新可能改变扩展行为。

## 第一次使用 · 推荐简明版

安装向导是配套网页，日常使用只需要 Stash。请先确认 Stash 5.0+ 已连接、Siri 能正常使用千问，并了解[本机 HTTPS 解密与数据去向](SECURITY.md)。

1. 在安装向导的下拉框里选择拥有 API 密钥的服务商。没有密钥时，展开「还没有密钥？」前往官方控制台。安装向导不接收密钥。
2. 默认仅文字问答。可按需勾选其他功能。DeepSeek 版不提供 PDF，OpenAI 和 Gemini 版支持绘图，联网搜索仅在 OpenAI 版提供。
3. 停用其他 Siri 覆写，点「用 Stash 导入」。启用覆写，无需在参数页粘贴密钥。若无跳转，复制地址到 Stash 的「覆写 → ＋」从 URL 下载，或把下载的文件用 Stash 打开。
4. 确认覆写、脚本和 MitM 已开启。按下方「本机设置」保存密钥。先说「让千问测试插件」核对版本和校验码，再说「让千问测试模型」做一次可能计费的联网验证。

简明版固定使用所选服务商，可以更换模型。更改功能需重新选择并导入。切换前可说「让千问清除插件记录」，同一时间只启用一份覆写。需要语音切换、多家服务商或自定义价格时，使用向导底部的完整版入口。

## 本机设置 · 密钥与模型

1. 只在启用本版覆写后，用同一台 iPhone 的 Safari 打开 `https://siribridge.invalid/`。这个保留地址由 Stash 在手机上响应。若网页无法访问，检查是否启用新版、连接和脚本是否正常。出现证书警告时不要继续。
2. 选择服务商，粘贴专用密钥，点「保存到本机」。输入框遮挡内容，保存后不再显示原值。密钥保存在 Stash 脚本存储中，未使用 iOS 钥匙串。旧版参数不会迁移，升级后请清除旧版中保存的密钥。
3. 点「刷新模型」可按需访问该服务商的官方列表接口。分别选择对话和绘图型号，点「保存模型选择」。下一次请求生效，无需重新导入。刷新失败会保留旧列表。列表按模型名称和接口元数据筛选，不能保证账号有调用权限，内置推荐也可能已下线。
4. Stash 原生参数是固定的模型下拉框。本机页选择优先于相同的 Stash 默认值。改动原生选项时立即按新值使用。可在本机页选「跟随 Stash」并保存，取消已保存的选择。
5. 完整版可为绘图单独选 OpenAI 或 Gemini。要用 Gemini 画图，先在 Stash 开启「AI 绘图」并把「绘图服务商」改成 Gemini，在本机页选 Gemini、填入其密钥并选型号。更换密钥会重置该服务商的模型偏好，同时清除本机历史和待确认订单。

接口说明见 [OpenAI](https://developers.openai.com/api/reference/resources/models/methods/list)、[DeepSeek](https://api-docs.deepseek.com/api/list-models/)、[Claude](https://platform.claude.com/docs/en/api/models/list) 和 [Gemini](https://ai.google.dev/api/models)。

## 直接使用完整版

1. 先在未启用插件时确认「让千问讲个故事」能得到正常回复。没有千问扩展的设备无法通过此插件开通。
2. 使用 Stash 5.0 或更高版本。停用其他处理同一扩展的覆写，包括旧版、简明版、Siri Lite 和 Siri Full。先读[隐私说明](SECURITY.md)，确认理解 Stash 在本机解密相关流量的影响。仅使用自己设备生成的 CA。
3. 下载上方安装包，用 Stash 打开。也可以在文件页复制 **Raw** 地址，在 Stash 的「覆写」里从 URL 添加。脚本已经内嵌，无需再导入 JS。
4. 启用覆写，确认 Stash 已连接，覆写、脚本和 MitM 已开启。先不填密钥，对 Siri 说 **「让千问测试插件」**。应看到 SiriBridge 版本号和四位校验码。这个步骤不调用模型 API。
5. 打开「覆写 → SiriBridge → 参数」，选默认服务商和模型，点「保存并应用」。在本机设置页保存对应密钥。其他开关先保持默认。说 **「让千问测试模型」**，再问一个普通问题，例如「让千问用一句话解释潮汐」。

测试模型会发起一次简短的 API 请求，可能计费。插件读取服务商返回的模型标识并生成提示语。即使听见「我是 GPT 6.3 Astra」，也只能说明该次测试收到了对应标识。普通对话请结合「让千问查看插件状态」和服务商用量核验。

## 完整版先试这四句

| 对 Siri 说 | 预期结果 |
| --- | --- |
| 让千问查看插件作者 | 展示傲慢的数字人原图。图片内嵌，不调用绘图接口 |
| 让千问切换到 Claude | 仅文字对话临时切换十分钟，需先填好 Claude 密钥。也支持 GPT、DeepSeek、Gemini |
| 让千问画一只猫 | 先在参数中开启 AI 绘图。检查主题后，60 秒内说「让千问确认绘图」加本次四位数字，或说「让千问取消绘图」 |
| 让千问联网搜索今天的科技新闻 | 当前文字对话需选 OpenAI，并启用联网。只发送本次查询，成功时返回来源链接 |

**切换范围**　语音切换对本机使用此插件的文字会话生效，不会修改 Stash 参数。十分钟后自动恢复，也可说「让千问恢复默认模型」。写作和附件始终使用各自的设置，选择跟随时以 Stash 里的默认服务商为准。切换会检查密钥是否已填及基本格式，实际权限需用「测试模型」检查。

**绘图费用**　开启插件的绘图选项后，每次生成都要确认。超时或取消不会向所选绘图服务商发起生成请求。确认码和插件自测校验码用途不同。插件识别到绘图问价时会本地提示。绘图关闭时，绘图请求仍有可能由千问处理。确认后如遇超时请先核对账单。不要重复确认或并发发送请求。

**联网与来源**　[OpenAI 联网搜索](https://developers.openai.com/api/docs/guides/tools-web-search/)可能另计费，每次请求最多允许一次工具调用。仅在收到已完成的搜索事件和 HTTPS 引用时展示结果。来源链接能否直接点击取决于系统界面。普通问答默认保持原文，打开「在回答末尾显示服务商和模型」即可显示来源。临时切换时自动标注，写作正文不追加标签。「配置」表示 API 未回报模型 ID。

## 按任务选模型

| 任务 | 怎么配置 | 发送什么 |
| --- | --- | --- |
| 文字问答 | 默认开启，选择对话服务商 | 当前问题和自定义提示词 |
| 写作工具 · 创作 | 开启写作，可单选写作服务商 | 创作要求和随请求附带的文本 |
| 识图、视觉智能 | 单独开启识图 | 本轮随请求传入的图片和文字 |
| PDF 摘要 | 单独开启 PDF，实验功能 | 内嵌 PDF 和文字。DeepSeek 路径不接受 PDF |
| 画图 | 单独开启 OpenAI 或 Gemini 绘图，另计费 | 确认后发送主题，如「海边灯塔」 |
| 连续追问 | 单独开启记忆 | 同一会话、入口、服务商和模型最近四轮中的文字 |

**带附件时以「图片与 PDF 服务商」为准**，包括写作附图。默认跟随 Stash 里设置的对话服务商。文字和附件一起发送。涉及多种附件时，相关开关都要开启。插件不自动换服务商或重试。关闭功能或遇到无法识别的请求时，系统可能继续交给原扩展处理。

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
```

安装向导源码位于 `wizard/`。构建后只将 `out/install/` 整个目录放到可信 HTTPS 静态站点，保留子目录和文件名。打开带尾斜杠的目录地址或 `index.html`。网页根据所在地址生成[导入远程覆写链接](https://stash.wiki/faq/url-schema)。浏览器无需上传密钥或运行本地服务。可选的 `python3 check_browser.py` 与 `python3 check_settings.py` 需要已安装 Playwright 和 Chromium，通过本地模拟 HTTPS 路由检查移动端流程。

编辑 `src/` 后重新构建，提交时同时更新 `dist/`。安装包完全内嵌，运行时无需从代码仓库加载脚本。

部分消息格式、写作、图像与字节处理代码改编自 [baby (Yu9191) 的 siri-llm 1.6.2](https://github.com/githubdulong/Script/tree/0269e9de4ee4ccc120a6fe1585b68e760e9c0c45/BabyBackup/siri-llm)，保留原作者署名与 MIT 许可证。新增 Stash 表单、服务商适配、会话管理、用量统计和测试。参考 [Stash 覆写与参数](https://stash.wiki/configuration/override) 和 [MitM 说明](https://stash.wiki/http-engine/mitm)。
