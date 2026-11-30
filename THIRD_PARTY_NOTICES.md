# Third-Party Notices

本文件列出本仓库直接依赖的开源组件及其许可。

> - **`LICENSE`**：本项目自身的许可（MIT）  
> - **`THIRD_PARTY_NOTICES.md`**（本文件）：第三方库摘要  
> - **`CONTRIBUTING.md`**：贡献流程（若有），与依赖清单无关  

版本以 `package-lock.json` 为准。

## Runtime / direct dependencies

| 名称 | 用途 | 许可 | 来源 |
|------|------|------|------|
| dotenv | 加载 `.env` | BSD-2-Clause | https://github.com/motdotla/dotenv |
| express | HTTP 服务 | MIT | https://github.com/expressjs/express |
| multer | multipart 上传 | MIT | https://github.com/expressjs/multer |
| nanoid | 文件 ID | MIT | https://github.com/ai/nanoid |
| pdfjs-dist | 浏览器端 PDF 渲染（预览水印叠层） | Apache-2.0 | https://github.com/mozilla/pdf.js |
| cropperjs | 管理页 Logo 裁剪（仅用裁剪能力，界面用本站样式） | MIT | https://github.com/fengyuanchen/cropperjs |
| xlsx | 浏览器端解析用户导入 Excel；阅读页 XLSX 预览 | Apache-2.0 | https://github.com/SheetJS/sheetjs |
| docx-preview | 浏览器端 DOCX 版式预览 | Apache-2.0 | https://github.com/VolodymyrBaydalka/docxjs |
| jszip | docx-preview 依赖（ZIP 解包；双许可 MIT/GPLv3，本项目按 MIT） | MIT | https://github.com/Stuk/jszip |
| reamkit | 服务端 Office→PDF 转换（纯 JS，无 LibreOffice） | MIT | https://github.com/alex-krassavin/reamkit |
| @expo-google-fonts/arimo 等 | reamkit 本地替换字体（含 Noto Sans SC），避免转换时访问 CDN | OFL-1.1 / MIT（包元数据） | https://github.com/expo/google-fonts |

## Bundled static assets (`public/`)

| 名称 | 用途 | 许可 | 来源 |
|------|------|------|------|
| bootstrap-icons | 侧栏与按钮图标字体（`assets/fonts/bootstrap-icons.woff2`） | MIT | https://github.com/twbs/icons |

## Dev / build dependencies

| 名称 | 用途 | 许可 | 来源 |
|------|------|------|------|
| typescript | 类型检查与编译 | Apache-2.0 | https://github.com/microsoft/TypeScript |
| tsx | 开发运行 TS | MIT | https://github.com/privatenumber/tsx |
| @types/express | 类型 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| @types/multer | 类型 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| @types/node | 类型 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| bootstrap-icons | 同步图标字体到 `public/assets` | MIT | https://github.com/twbs/icons |
| playwright | README 截图自动化（`npm run screenshots`；优先用本机 Chrome） | Apache-2.0 | https://github.com/microsoft/playwright |

## 维护说明

新增或升级直接依赖时更新本表。需要完整许可文本时可放在 `third_party/licenses/`。
