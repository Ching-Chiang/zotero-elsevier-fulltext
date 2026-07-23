# Elsevier API Full Text for Zotero

一个适用于 Zotero 9 的全文附件插件。它通过 Elsevier 官方 Article Retrieval API 获取用户有权访问的 PDF，并将 PDF 作为子附件导入对应的 Zotero 文献条目。

> 本插件不会绕过付费墙。API Key 只用于接口认证，闭源文章仍取决于机构订阅、校园授权 IP 或 Institutional Token。

## 功能

- 从 Zotero 条目的 DOI 或 Extra 字段读取 DOI。
- 在条目右键菜单中提供“通过 Elsevier API 获取全文”。
- 支持 Elsevier API Key 和可选的 Institutional Token。
- Key 通过请求头发送，不会写入附件 URL。
- 验证 `Content-Type` 和 `%PDF-` 文件头后再导入附件。
- 检查 Elsevier `X-ELS-Status`，拒绝把无权限时返回的第一页预览误存为全文。
- 可从右键菜单识别旧版插件生成的一页错误 PDF，确认后移到 Zotero 回收站。
- 默认跳过已有 PDF 的条目。
- 支持多选和串行下载。
- 单次最大下载数量可设置为 1–100，默认 20。
- 对 401、403、404、429、DNS 和超时错误显示明确提示。

## 环境要求

- Zotero 9
- Elsevier Developer Portal API Key
- 对于非开放获取文章：有效的机构订阅、授权校园 IP，或 Elsevier Institutional Token

## 安装

1. 在仓库的 [Releases](https://github.com/Ching-Chiang/zotero-elsevier-fulltext/releases) 页面下载最新 `.xpi`。
2. 在 Zotero 中打开“工具 -> 插件”。
3. 点击右上角齿轮，选择“Install Add-on From File”。
4. 选择下载的 XPI 并重启 Zotero。

如果安装过早期本地测试版 `elsevier-fulltext@example.com`，请先卸载测试版，再安装正式发布版。

## 配置

打开 `Zotero 设置 -> Elsevier API 全文`：

1. 输入 Elsevier API Key。
2. 校外 API 访问需要时，输入 Institutional Token。
3. 点击“测试 API Key”。
4. 设置是否跳过已有 PDF，以及单次最大下载数量。

凭据保存在当前电脑的 Zotero 本地偏好设置中，不会由本插件上传到第三方服务。输入框会隐藏显示，但当前版本尚未使用独立加密凭据库，请保护好 Zotero 配置目录。

## 使用

1. 选择一个或多个带 DOI 的普通文献条目。
2. 点击右键。
3. 选择“通过 Elsevier API 获取全文”。
4. 插件会依次下载、验证并附加 PDF。

## 状态码

| 状态 | 含义 |
|---|---|
| 401 | API Key 无效或认证失败 |
| 403 | 当前机构没有该全文的 API 权限 |
| 404 | DOI 不属于 Elsevier 或 API 中未收录 |
| 429 | API 调用频率或额度超限 |

如果 Elsevier 返回 HTTP 200 和 PDF，但响应头包含 `Response limited to first page because requestor not entitled to resource`，插件会删除该临时文件并报告“仅返回第一页预览”，不会附加到 Zotero。此情况需要机构订阅、授权 IP 或 Institutional Token，API Key 本身不能提供全文权限。

`0.5.0` 及更早版本可能已经把第一页预览保存为 `Elsevier Full Text PDF`。`0.5.2` 会通过 Zotero PDF Worker 检查这些旧附件的总页数。选中文献后，可在右键菜单点击“删除 Elsevier 一页错误 PDF”；插件仅处理标题为 `Elsevier Full Text PDF` 且确认只有 1 页的附件，经用户确认后将其移到 Zotero 回收站，不会永久擦除文件或删除其他 PDF。

## 合规说明

- 仅调用 Elsevier 官方 API。
- 不包含 Sci-Hub、LibGen 或其他非授权来源。
- 不破解验证码、Cookie、访问控制或付费墙。
- 用户应遵守所在机构与 Elsevier 的订阅和文本数据挖掘条款。
- 批量数量设置不是授权范围；请根据 API 配额和机构协议合理使用。

## 未来开发计划

### 0.6.x：开放获取来源

- 接入 Unpaywall，优先获取合法开放版本。
- 接入 Europe PMC/PMC，支持 PMID 和 PMCID。
- 读取 Crossref 的全文和 TDM 链接。
- 在附件中记录实际获取来源和版本类型。

### 0.7.x：多出版社适配器

- Wiley TDM 和机构授权 PDF。
- Springer Nature Full Text API。
- IEEE Xplore Full-text API。
- ACS、Taylor & Francis 和 RSC 的授权全文路径。
- 每个来源独立启用、禁用和测试凭据。

### 0.8.x：任务与安全

- 可取消的批量任务队列。
- 429 退避、来源熔断和可控重试。
- 不包含敏感凭据的诊断日志。
- 将 API Key 迁移到更安全的本地凭据存储。
- 来源优先级和仅开放获取模式。

### 1.0.0：稳定版

- 完整中英文界面。
- Zotero 9/10 兼容性测试。
- 自动更新和版本迁移。
- 完整单元测试、模拟 API 测试和独立配置集成测试。
- 用户文档、隐私说明和贡献指南。

## 从源码构建

```powershell
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

输出文件位于 `dist/`。构建脚本要求系统中存在 `zip.exe`，因为 XPI 内部路径必须使用 ZIP 标准正斜杠。

## 开发者

- Ching-Chiang
- GitHub: [https://github.com/Ching-Chiang](https://github.com/Ching-Chiang)
- Email: [jiang-jc24@mails.tsinghua.edu.cn](mailto:jiang-jc24@mails.tsinghua.edu.cn)

## License

[MIT License](LICENSE)
