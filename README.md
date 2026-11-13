# waxfolio

**a sealed reader** — 小型私有化部署的受控 PDF 浏览：上传后加密存储，解密后在线阅读。

当前阶段：**上传 / 加密 / 存储 / 阅读**；默认开放访问便于试用。组织级登录见 `docs/Auth.md`。请勿在不可信公网以开放模式运行。

## 快速开始

```bash
cp .env.example .env
# 编辑 .env，设置 FILE_ENCRYPTION_KEY（64 位 hex）：
#   openssl rand -hex 32

npm install
npm run dev
```

浏览器打开：

- 阅读：`http://localhost:3080/`
- 管理：`http://localhost:3080/admin`

（若配置了 `PUBLIC_PATH_PREFIX`，在路径前加上该前缀。）

## 预览与水印

阅读页用 **PDF.js**（`pdfjs-dist`）把每一页画到 canvas，再把水印画进同一张图里（右键存图也会带水印）。默认文案见 `.env` 的 `WATERMARK_LABEL`。磁盘上仍是无水印原 PDF；从接口直接拉文件仍可拿到干净副本——要卡住下载需以后做权限与下载管线。

## 脚本

| 命令 | 说明 |
|------|------|
| `npm run dev` | 开发热重载（改代码即生效） |
| `npm run build` | 编译到 `dist/` |
| `npm start` | 先编译再启动 |
| `npm run start:prod` | 仅启动已有 `dist/`（部署机先 `build`） |

## 许可

MIT。第三方依赖见 `THIRD_PARTY_NOTICES.md`。产品设计见 `docs/Design.md`，鉴权见 `docs/Auth.md`，界面规范见 `docs/UI.md`。
