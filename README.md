# 🕰️ 时光留声机

> 重要时刻与记忆整理 · 留声舱 · 陪伴

最终交付形态是 React + Capacitor App。`apps/web/index.html` 是 React 入口，早期单文件 HTML 原型保留在 `apps/web/prototype.html`，仅用于对照，不参与构建。

---

## ✨ 功能概览

| 模块 | 功能 |
|------|------|
| 🔐 账户系统 | 注册 / 登录 / 演示账号 / JWT 会话 |
| 🛡️ 报平安 | 首页显示上次确认与下次提醒，按个人设置周期提示 |
| 📦 资产库 | 文字、图片、文档；内容与附件加密 |
| 💌 留声舱 | 文字 / 语音 / 视频；录制、回听、编辑保留或重录、原文件导出 |
| 🤖 陪伴 | 添加想念的人（自定义性格），上传照片 / 声音 / 影像素材，文字或语音聊天，可接在线或自定义聊天模型 |
| 🎨 外观 | 跟随系统 / 浅色 / 深色 |
| 👤 个人中心 | 昵称、头像（加密存储）、报平安周期（1–365 天）、外观、退出登录 |

---

## 🚀 本地运行

```bash
pnpm install
cd server && npm install && cd ..   # 后端依赖（首次）

# API + 前端一起启动（API 3002，前端 5173）
npm run dev

# 或分别启动
node server.js
pnpm --filter web dev
```

访问 [http://localhost:5173](http://localhost:5173)。

> 3002 端口被占用时，可通过 `PORT` 调整 API 端口；前端 Vite 代理由 `API_TARGET` 指定。

---

## 🏗️ 项目结构

```
time-recorder-app/
├── apps/
│   └── web/
│       ├── index.html          # React App 入口
│       ├── prototype.html      # 早期 HTML 原型（不参与构建）
│       ├── src/
│       │   ├── pages/          # 首页 / 资产库 / 留声 / 陪伴 / 我的
│       │   ├── components/     # Modal / Toast
│       │   ├── store/          # Zustand + 加密数据层
│       │   ├── lib/            # 加密、映射、AI 模板、主题
│       │   └── api/            # Axios 封装
│       ├── test/               # 加密层单测
│       └── capacitor.config.json
├── server/                     # 后端实现（Express 应用、路由、存储）
│   ├── app.js                  # Express app
│   ├── routes/                 # auth / assets / messages / relatives / ai / heartbeat
│   ├── store/                  # Redis 或本地 JSON 适配器
│   └── blob-store.js           # 附件存储（磁盘 / KV）
├── api/index.js                # 唯一 Serverless Function 入口（Vercel）
├── server.js                   # 本地入口（3002）
├── test/                       # API 契约与清理任务测试
├── data/db.json                # 本地 JSON 数据库
└── .github/workflows/build-apk.yml
```

后端代码刻意放在 `server/` 而不是 `api/`：Vercel Hobby 计划按 `/api` 下每个文件计一个 Serverless Function（上限 12 个），因此 `/api` 只保留 `index.js`，它再 `require('../server/app')`。

同一套路由同时服务本地与 Vercel：设置 `REDIS_URL`（或 `STORAGE=redis`）时使用 Redis，否则使用本地 JSON 文件存储。附件在本地写入 `uploads/`，在 Redis 模式下写入 KV。

---

## 🔐 加密与安全边界

- 内容字段使用 PBKDF2-SHA256（210,000 次）派生密钥，再用 AES 加密。
- 语音、视频、图片附件使用独立 AES-GCM 密钥，上传前在客户端加密。
- 密钥只保存在当前会话的 `sessionStorage`，不写入数据库。
- 登录密码不上传服务器，也不提供找回：忘记密码后，已加密内容无法恢复。
- 演示账号退出时会清理该账号数据。

**边界说明：**

- 这不是严格的端到端加密。服务器仍能看到邮箱、昵称、数量、时间等元数据。
- AI 对话的文字与回复由客户端加密后上传，但服务端仍可在写入前看到明文请求。
- 选择「内置免费模型」时，聊天内容会经服务端转发给第三方（pollinations.ai）；选择「自定义模型」时转发到你填写的 OpenAI 兼容地址。两种情况下服务端与模型提供方都能看到明文请求。
- API Key 用当前会话密钥加密后只保存在本设备 `localStorage`，不会上传。
- 附件、聊天语音与陪伴素材的加密可防止服务端直接读取文件内容；但服务器仍掌握访问元数据。

---

## 📱 留声舱

- 支持纯文字信件、语音留声、视频留声。
- 音视频必须先完成录制才能保存，保存前可回听。
- 已保存的加密音视频在详情页解密播放，可导出原文件。
- 编辑时默认保留原录音，也可以重新录制并替换；保存前可放弃新录音。
- 送达方式：安心送达（确认后）、指定日期定时送达、确认后延后送达。当前只保存设置，不会自动触发发送。

---

## 🤖 陪伴

- 可设置称呼、关系、性格与关于 TA 的记忆；性格可点选常用标签，也可以自己写。
- 每位亲人可保存照片 / 声音 / 影像素材（各最多 30 项，单文件 ≤ 20MB）：直接在资料里上传，或从留声舱、资产库引用。素材在设备上加密后上传，仅本人可读；第一张照片作为头像。
- 全息预览默认让照片轻微「呼吸」；真正对口型、说话需要配置支持视频生成的自定义模型。
- 支持文字消息与语音消息；发送后按当前模型设置生成回复，并可用设备语音合成朗读。
- 模型设置（设置 → 陪伴模型）：
  - 本机模板：不联网，回复由内置模板生成。
  - 内置免费模型：经服务端转发到 pollinations.ai，无需 Key，但内容会发给第三方。
  - 自定义模型：填 OpenAI 兼容的 `baseURL + model + API Key`，可另配动效接口（接收 `{model, image, prompt}`，返回视频 URL 的 JSON）。
- 配置了动效接口后，资料页会显示「生成动态影像」：用当前照片生成短视频，加密保存为影像素材。未配置时不提供该入口。
- 在线模型不可用时会退回本机模板并提示，不会伪造回复。
- 语音合成依赖浏览器 / WebView 的 `speechSynthesis` 与中文语音包，部分设备可能没有可用中文音色。

---

## 🛠️ 技术栈

| 层 | 技术 |
|----|------|
| 前端 | React 18、Vite 5、Tailwind CSS 3、Zustand 4、Axios |
| 加密 | Web Crypto（PBKDF2 / AES-GCM）、CryptoJS AES |
| 后端 | Express 4、bcryptjs、JWT、Redis / 本地 JSON 适配器 |
| 打包 | Capacitor 8（Android） |

---

## ✅ 测试

```bash
npm test
```

包含 API 契约测试（鉴权、资产归属隔离、附件下载/删除、陪伴素材上传/引用/归属隔离、AI 转发与输入校验、演示账号退出清理）、过期演示账号清理测试，以及文本 / 附件加密层测试（v2 信封、防篡改、旧格式兼容、AES-GCM）。测试使用临时数据库与上传目录，不会污染本地数据。

---

## 📦 Android 打包

```bash
cd apps/web
pnpm exec vite build
pnpm exec cap add android      # 首次
pnpm exec cap sync android
pnpm exec cap open android     # Android Studio
```

`@capacitor/android` 已在 `apps/web` 中固定为 `8.3.4`，请使用 `pnpm install --frozen-lockfile`；不要在执行构建时临时 `pnpm add`，否则产物不可复现。

GitHub Actions 会在 `main` 分支推送时构建 debug APK，自动写入录音与相机权限，并缓存 pnpm 与 Gradle 依赖。产物见 Actions 的 `time-recorder-debug` artifact。

**真机验收清单：**

- [ ] 首次进入时允许 / 拒绝麦克风后，录音入口都有明确提示，不崩溃
- [ ] 录音中来电或切后台，停止后可正常保存；返回前台后录音状态正确
- [ ] 录制 1 分钟以上语音、20MB 以内视频可上传、回听、导出
- [ ] 拍照 / 选择大图上传后，详情页可解密预览
- [ ] `speechSynthesis` 无中文音色时，AI 回复仍有文字且不报错
- [ ] 断网时登录、上传、AI 发送显示可理解的错误，恢复网络后可重试
- [ ] 浅色 / 深色 / 跟随系统切换后，弹窗与底部导航不遮挡按钮

> 环境要求：Android SDK 36、JDK 21、Capacitor 8。

原生包默认请求线上 `https://time-recorder-app.vercel.app`。如果要连本机调试，可在 GitHub Actions 手动运行 `Build Android APK`，把 `api_base` 填成电脑的局域网地址（如 `http://192.168.10.48:3002`，手机与电脑需在同一 Wi-Fi），产物会打到该地址；也可以在本地构建时设置环境变量 `VITE_API_BASE`。

---

## 📋 主要接口

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/auth/register` | 注册 |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/demo/login` | 演示账号登录 |
| POST | `/api/auth/demo/logout` | 演示账号退出并清理 |
| GET | `/api/auth/me` | 当前用户 |
| PATCH | `/api/auth/profile` | 昵称 / 头像（加密）/ 报平安周期 |
| POST | `/api/heartbeat` | 记录本次报平安 |
| GET/POST | `/api/assets` | 资产列表 / 新增 |
| GET | `/api/assets/:id/file` | 下载附件（需鉴权且仅本人） |
| PATCH | `/api/assets/:id` | 编辑资产（可替换附件） |
| DELETE | `/api/assets/:id` | 删除资产并清理附件 |
| GET/POST | `/api/messages` | 留声列表 / 新建 |
| PATCH | `/api/messages/:id` | 编辑留声 |
| GET | `/api/messages/:id/file` | 获取加密附件 |
| DELETE | `/api/messages/:id` | 删除留声 |
| GET/POST | `/api/relatives` | AI 亲人列表 / 创建 |
| PATCH/DELETE | `/api/relatives/:id` | 编辑 / 删除 AI 亲人（删除时清理素材与聊天） |
| GET/POST | `/api/relatives/:id/chat` | 聊天记录 / 发送消息 |
| GET | `/api/relatives/:id/chat/:chatId/file` | 获取加密聊天语音 |
| POST | `/api/relatives/:id/materials` | 上传陪伴素材（照片 / 声音 / 影像） |
| POST | `/api/relatives/:id/materials/import` | 从留声或资产引用素材 |
| GET/DELETE | `/api/relatives/:id/materials/:mid` | 获取 / 删除加密素材 |
| POST | `/api/ai/chat` | 转发聊天请求到免费或自定义模型 |
| POST | `/api/ai/animate` | 转发照片动效请求（自定义模型） |

受保护接口需携带 `Authorization: Bearer <token>`。

---

## ⚠️ 已知限制

- 联系人通知、自动发送、分享与撤回尚未实现。
- 尚未实现声音克隆：语音回复使用设备系统音色，不模仿素材里的原声；也不基于原声做检索。
- 照片「活起来」默认只是轻微动效；真实口型 / 对话视频依赖用户自备的付费视频模型。
- 在线模型（免费或自定义）都能看到发送的聊天内容，请勿输入敏感信息。
- 线上 Vercel 部署需要配置 `JWT_SECRET`；数据持久化需配置 `REDIS_URL`，否则 Serverless 下文件存储不可靠。
- Vercel Serverless 的 `/tmp` 不适合持久化附件；生产环境请配置 `REDIS_URL`（附件写入 KV），或后续接入对象存储。
- 演示账号每次退出都会重置，不适合保存长期数据。
- 真实 Android 设备上的麦克风、相机与中文语音合成仍需按上方清单人工验收。

---

## 📄 License

MIT © 2026 时光留声机
