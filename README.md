# 我的导航 · My Nav

> 一个人用的导航站。常去区 + 分类收藏，支持多设备同步、全网直达搜索、可安装成桌面应用。

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Build](https://img.shields.io/badge/build-none-brightgreen.svg)
![PWA](https://img.shields.io/badge/PWA-ready-5a0fc8.svg)
![Deps](https://img.shields.io/badge/runtime%20deps-0-lightgrey.svg)

市面上大多数导航站是给百万用户做的产品，功能越堆越多；这个项目反过来——**只解决一件事：用最短路径到达你要去的网站**。

所以它没有小组件、没有壁纸、没有股票行情。首屏打开就是你的收藏，一个搜索框，一排引擎，剩下的都是留白。

---

## 目录

- [功能](#功能)
- [界面结构](#界面结构)
- [技术选型](#技术选型)
- [快速开始](#快速开始)
- [部署到线上](#部署到线上)
- [配置说明](#配置说明)
- [管理员与公共推荐](#管理员与公共推荐)
- [项目结构](#项目结构)
- [设计取舍](#设计取舍)
- [常见问题](#常见问题)
- [License](#license)

---

## 功能

### 浏览

- **常去区**：首屏 8–24 个大图标，不需要滚动就能点到
- **分类收藏**：单层分类，卡片网格，鼠标悬停显示完整名称与描述
- **最近访问**：自动记录，随账号同步到其他设备
- **深浅色主题**：可手动切换，默认跟随系统
- **响应式**：手机 1–2 列、平板 3 列、常规桌面 4 列，宽屏自动增至 5–7 列；主区宽度按屏幕分级放宽（1180 → 1760），不会在大显示器上压成中间一条窄栏

### 搜索

一个输入框解决两件事：

| 输入 | 按 Enter 的结果 |
| --- | --- |
| `github` | 站内有 GitHub → 直接打开 |
| `vue` | 站内没有 → 跳转默认搜索引擎 |
| `g vue` | 前缀命中 Google → 用 Google 搜 |
| `gh react` | 搜索 GitHub 仓库 |
| `Shift+Enter` | 忽略站内结果，强制搜全网 |

内置 7 个引擎，支持前缀直达：`b` 百度、`g` Google、`bi` Bing、`gh` GitHub、`zh` 知乎、`bili` B站、`w` 维基。

站内匹配带权重：名称完全匹配 > 名称前缀 > 名称包含 > 拼音关键词 > 域名 > 描述。

### 管理

- **可视化编辑**：增删改站点与分类，不需要改代码
- **拖拽排序**：站点可在分类间拖动、分类标签本身也能拖动排序
- **书签导入**：直接解析浏览器导出的 HTML 书签文件，连同图标一起搬过来
- **一行代码添加当前页**：不用装浏览器扩展，把书签小工具拖到书签栏即可
- **名称自动补全**：粘贴网址后自动推断站点名（内置 42 个站点的域名词典）
- **导出 JSON**：完整数据随时带走，不锁定在某个平台
- **公共推荐**：管理员可把任意卡片设为公开，所有人（含未登录访客）都能看到

### 同步与安装

- **邮箱密码登录**，数据存在 Supabase，换设备登录同一账号即可
- **离线优先**：先渲染本地快照再比对云端版本，首屏不等网络
- **乐观锁**：两台设备同时编辑不会互相覆盖
- **PWA**：手机可「添加到主屏幕」，桌面 Chrome 可安装成独立窗口，断网也能打开

---

## 界面结构

```
┌─────────────────────────────────────────────────┐
│   [ 搜索站点，无匹配时回车搜全网 ]                │
│   ( 百度 │ Google │ Bing │ GitHub │ 知乎 │ … )   │
├─────────────────────────────────────────────────┤
│  常去                                            │
│   [G]  [G]  [知]  [哔]  [C]  [飞]  [掘]  [N]     │
│                                                  │
│  最近访问                                        │
│   (掘金) (知乎) (GitHub) (MDN)                    │
│                                                  │
│  全部 12 │ 开发工具 8 │ 常用服务 8 │ AI 工具 8    │
│                                                  │
│  开发工具                                         │
│   ┌──────────┬──────────┬──────────┬──────────┐  │
│   │ GitHub   │ MDN      │ npm      │ Vercel   │  │
│   ├──────────┼──────────┼──────────┼──────────┤  │
│   │ CodePen  │ dev.to   │ …        │ …        │  │
│   └──────────┴──────────┴──────────┴──────────┘  │
├─────────────────────────────────────────────────┤
│  / 搜索   Enter 直达   1-9 切分类   已同步到云端  │
└─────────────────────────────────────────────────┘
```

更多细节请自行部署后查看——项目本身就是最好的截图。

---

## 技术选型

| 层 | 选择 | 理由 |
| --- | --- | --- |
| 前端 | 原生 ES Modules | 全项目一千余行，引入框架只会多一层构建风险 |
| 数据库 | Supabase (PostgreSQL) | 免费额度 500MB，自带 REST API 与行级安全 |
| 认证 | Supabase Auth | 邮箱密码登录，无需自建 |
| 托管 | Cloudflare Pages | 无限带宽与请求，静态资源零成本 |
| 构建 | 无（仅一个配置注入脚本） | 改完文件刷新即生效 |

**没有 `package.json`，没有 `node_modules`，没有打包步骤。** 所有 `.js` 文件都是浏览器直接加载的 ES Module。唯一的构建脚本 `build.mjs` 只做一件事：把环境变量写进配置文件。

---

## 快速开始

### 1. 克隆并准备配置

```bash
git clone https://github.com/0x7Co0/my-nav.git
cd my-nav

# 复制配置模板，填入你自己的 Supabase 地址与密钥
cp js/config.example.js js/config.js
```

编辑 `js/config.js`：

```js
export const SUPABASE_URL = 'https://你的项目.supabase.co'
export const SUPABASE_ANON_KEY = 'sb_publishable_xxxxxxxx'
```

> 不填也可以，应用会降级为「纯本地模式」：功能正常，只是不同步。

### 2. 起一个本地静态服务器

ES Module 不能通过 `file://` 加载，必须走 HTTP：

```bash
python -m http.server 8000
# 或者 npx serve .
```

打开 http://localhost:8000 即可。

### 3. 初始化数据库（可选）

如果要用云端同步，把 `supabase-setup.sql` 的全部内容粘到 Supabase 的 **SQL Editor** 里执行一次。

### 4. 关闭邮箱确认（强烈建议）

Supabase 免费版的内置邮件服务每小时只有个位数额度，开邮箱确认大概率收不到信。

**Authentication → Sign In / Providers → Email → 关闭 `Confirm email`**

关掉之后注册即登录，完全不依赖邮件服务。

---

## 部署到线上

### 前置：准备 Supabase

1. 在 [supabase.com](https://supabase.com) 新建项目，区域建议选 **Singapore** 或 **Tokyo**（国内延迟最低）
2. 进入 **SQL Editor**，粘贴 `supabase-setup.sql` 全文并执行
3. 进入 **Project Settings → API Keys**，记下两个值：
   - `Project URL`：形如 `https://xxxx.supabase.co`
   - **`Publishable key`**：`sb_publishable_` 开头

> ⚠️ 千万不要用 `Secret keys`（`sb_secret_` 开头）。它会绕过所有权限检查，Supabase SDK 检测到后会在浏览器里直接拒绝执行，报错 `Forbidden use of secret API key in browser`。

### 部署到 Cloudflare Pages

**第一步：Fork 或推送仓库**

把代码推到你自己的 GitHub 仓库。

**第二步：创建 Pages 项目**

Cloudflare 控制台 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**，选择你的仓库。

授权时可以选择「Only select repositories」只授权这一个仓库。

**第三步：填写构建配置（关键）**

| 字段 | 值 |
| --- | --- |
| Framework preset | `None` |
| Build command | `node build.mjs` |
| Build output directory | `/` |

`Build command` 必须填，否则环境变量无法注入到静态文件里——纯静态站没有构建阶段，Cloudflare 无法替换文件内容。

**第四步：配置环境变量**

同一个项目的 **Settings → Variables and Secrets**，添加两条（环境选 **Production**）：

| 变量名 | 值 | 类型 |
| --- | --- | --- |
| `SUPABASE_URL` | 你的 Project URL | Plaintext |
| `SUPABASE_ANON_KEY` | 你的 Publishable key | **Secret** |

**第五步：部署**

点 **Save and Deploy**，一两分钟后会得到一个 `xxx.pages.dev` 地址。

之后每次 `git push`，Cloudflare 都会自动重新构建部署。

**第六步：回填授权域名**

回到 Supabase 的 **Authentication → URL Configuration**：

- `Site URL` 填你的线上地址，如 `https://nav.example.com`
- `Redirect URLs` 加一条 `https://nav.example.com/**`

漏了这步的话，以后启用第三方登录或找回密码会报 `redirect_uri mismatch`。

### 验证部署成功

打开站点，看右下角状态文字：

| 显示 | 含义 |
| --- | --- |
| `未登录 · 数据只存在这台设备` | ✅ 配置已生效，还没登录 |
| `未配置云端 · 数据只存在这台设备` | ❌ 环境变量没读到，检查是否加在 Production 环境 |
| `已同步到云端` | ✅ 登录成功且同步正常 |

也可以在 Cloudflare 的构建日志里找这两行：

```
[build] 已生成 js/config.js
[build] 云端功能：已启用
```

### 其他部署方式

项目是纯静态文件，任何静态托管都能用：

| 平台 | 说明 |
| --- | --- |
| **Vercel** | Build Command 填 `node build.mjs`，Output 填 `.`，环境变量在 Settings → Environment Variables |
| **Netlify** | 同上，在 Build & deploy → Environment 里配置 |
| **GitHub Pages** | 需要先本地跑 `node build.mjs` 生成 `config.js` 再推送（但这样密钥会进仓库，**不推荐**） |
| **自己的服务器** | Nginx 指向目录即可，`config.js` 在服务器上手动生成 |

> 只要不用 Cloudflare 的构建流程，就要自己保证 `js/config.js` 存在，否则页面会卡在启动页并提示文件缺失。

---

## 配置说明

### 为什么密钥不在仓库里

前端站点的 JS 会被完整下载到浏览器，**任何打包进前端的值都能在 F12 里看到**。所以这里做的不是"隐藏密钥"，而是"配置与代码分离"：

- 仓库里只有 `js/config.example.js`（占位符）
- 真实值由部署平台的环境变量提供，构建时写进 `js/config.js`
- `js/config.js` 已在 `.gitignore` 中，永远不会被提交

这样仓库即使公开也不含任何凭证，同时换环境不用改代码。

### 为什么 publishable key 可以放在前端

它只用来标识"这是哪个项目"，不携带任何权限。真正的访问控制由数据库的**行级安全策略（RLS）**负责——每个用户只能读写自己那一行。

`js/cloud.js` 里也做了防呆：如果检测到填的是 `sb_secret_` 开头的密钥，会直接给出中文提示并拒绝初始化。

### `build.mjs` 做了什么

```
读取 SUPABASE_URL / SUPABASE_ANON_KEY
  → 套用 js/config.example.js 模板
  → 生成 js/config.js
```

设计上有三条保险：

1. **无论变量是否存在都会产出文件** —— 否则 `index.html` 引用的文件 404，整个应用白屏
2. **占位符残留时判定为未配置** —— 降级成本地模式而不是报错
3. **填了 secret key 直接构建失败** —— 阻止错误配置上线

本地开发时如果已有 `config.js` 且没设环境变量，脚本会跳过，不覆盖你手填的值。

---

## 管理员与公共推荐

默认所有人都是普通用户，只能看到自己的收藏。管理员额外拥有「设为公开」的能力：点一下卡片上的地球图标，这个站点就会**按它所属的分类**出现在所有人的分类列表里——包括未登录访客。

### 为什么不是写进 data.js

`data.js` 是部署在 CDN 上的静态文件，浏览器没有写权限，网页里点按钮不可能修改源码并触发重新部署。所以公开数据走云端：`nav_public_sites` 表，`anon` 可读、仅管理员可写。效果和「写进 data.js」一致（点一下即时生效、所有人可见），但不需要重新部署。

### 开启管理员（一次性）

在 Supabase **SQL Editor** 执行，把邮箱换成你登录用的那个：

```sql
insert into public.nav_admins (email) values ('you@example.com')
  on conflict (email) do nothing;
```

重新登录后，每张卡片上会多出一个地球图标：

- 灰色 = 未公开，点击后发布
- 高亮 = 已公开，再次点击取消

### 权限是真在服务端

前端只负责决定「按钮要不要显示」。真正的写权限由 RLS 判断：

```sql
create policy nav_public_sites_insert on public.nav_public_sites
  for insert to authenticated
  with check (public.is_nav_admin());
```

`is_nav_admin()` 是 `security definer` 函数，比对当前 JWT 里的邮箱和 `nav_admins` 名单。名单表本身没有任何 RLS 策略，前端读不到名单内容，只能拿到一个是/否。所以即使有人改前端代码把按钮显示出来，写请求也会被数据库拒绝。

### 几点行为说明

| 情况 | 表现 |
|---|---|
| 公开后出现在哪里 | 按发布时记录的分类名归入对应分类；没有同名分类就新建一个只读分类 |
| 自己已经收藏了同一网址 | 不会出现重复卡片，只在原位置显示 |
| 公开卡片能不能编辑 | 不能。只读、不参与拖拽；管理员可点地球图标取消公开 |
| 改了分类名 | 已公开的记录仍带旧分类名，重新发布一次才会更新 |
| 公开站点的图标 | 内嵌 base64 图标超过 4KB 会被丢弃，退回 favicon 自动获取，避免公开列表体积膨胀 |
| 判定「是否已公开」 | 按网址比较，忽略末尾斜杠和大小写 |
| 同一个网址再次发布 | 覆盖原记录（`url` 是主键），不会出现重复 |
| 未执行过本节 SQL | 功能自动关闭，页面照常可用，只是没有地球图标 |
| 其他页面会不会自动更新 | 会。数据库开启 Realtime 后，已打开的页面收到推送就更新；未开启时切回标签页会补拉一次（30 秒内不重复） |

## 项目结构

```
.
├── index.html              # 唯一页面，含启动守卫
├── manifest.webmanifest    # PWA 清单
├── sw.js                   # Service Worker（网络优先 + 缓存兜底）
├── build.mjs               # 构建脚本：环境变量 → js/config.js
├── supabase-setup.sql      # 建表 + RLS + 乐观锁函数 + 管理员与公开表
├── css/
│   └── style.css           # 全部样式，含深浅色变量
├── icons/                  # PWA 图标（192/512/180/32）
└── js/
    ├── config.example.js   # 配置模板（仓库内）
    ├── config.js           # 真实配置（gitignore，构建生成）
    ├── cloud.js            # 数据访问层：Supabase 适配器
    ├── store.js            # 状态管理与同步策略
    ├── ui.js               # 渲染与交互
    ├── editor.js           # 弹窗与表单
    ├── search.js           # 搜索解析与站内打分
    ├── bookmark.js         # 浏览器书签解析
    ├── data.js             # 数据结构、默认站点、搜索引擎
    └── main.js             # 入口组装
```

### 模块职责

- **`cloud.js`** 把"后端是谁"完全封装。上层只调用 `loadRemote` / `saveRemote` / `signIn` 等函数，将来换后端只改这一个文件。
- **`store.js`** 持有全部状态，负责本地快照、云端同步、冲突处理。UI 通过 `subscribe` 订阅变化。
- **`ui.js`** 只做渲染，不直接访问云端。搜索走独立的 `applyFilter`，避免输入时重建 DOM 丢焦点。

### 数据模型

整份导航数据是一个 JSON 文档：

```json
{
  "hot": ["github", "google"],
  "recent": ["zhihu", "github"],
  "categories": [
    {
      "id": "dev",
      "name": "开发工具",
      "sites": [
        { "id": "github", "name": "GitHub", "url": "https://github.com",
          "desc": "代码托管与协作", "py": "github gh" }
      ]
    }
  ]
}
```

存在 `nav_profiles.payload` 这一个 `jsonb` 字段里。选单文档而不是多张关系表，是因为数据量极小（几百条），一次请求拿全量最适合"离线优先"，版本号也天然支持冲突检测。

---

## 设计取舍

这部分记录了**主动放弃**的功能，以及原因。

**不做小组件（天气、热搜、股票）**
每个都要外部 API 和密钥，任意一个挂掉就是白屏。而且首屏请求会从 3 个变成 10 个。

**不做壁纸**
一张 4K 壁纸比整个项目还大，直接毁掉秒开优势。

**不做自由布局拖拽**
网格布局的整齐感对导航站更重要，自由摆放反而更难找东西。

**不做多主题**
深浅两套已经够用，主题越多维护成本越高。

**操作按钮不做完全常驻**
42 张卡片 × 3 个按钮同时常亮，视觉噪音比收益大。改成常态半透明、悬停变清晰。

**搜索提示只在文字被截断时出现**
每张卡片都弹提示，等于用重复信息打扰用户。

---

## 常见问题

**Q：为什么不用 Vue / React？**
一千余行的项目，框架带来的收益小于构建链断裂的风险。零构建意味着改完刷新即生效，部署就是传文件。

**Q：数据存在哪？会丢吗？**
三份：云端（Supabase）、本地快照（localStorage）、可导出的 JSON（页脚「导出备份」）。任何一份都能恢复。

**Q：手机上为什么拖不动卡片？**
HTML5 拖放不支持触摸设备，这是浏览器规范限制。手机端改分类走「编辑 → 点铅笔 → 表单里选分类」。

**Q：图标显示成首字母方块？**
那个网站没有 favicon，或暂时加载失败。编辑模式 → 页脚「刷新图标」可以批量重试；若仍然失败，说明对方服务器确实没有图标，可以在编辑弹窗里手动填图标地址。

**Q：Supabase 免费项目会暂停吗？**
7 天不活跃会被暂停，控制台手动恢复即可。日常使用不会触发。

**Q：能改成多人共用吗？**
可以。每个账号有独立的 `owner_id`，RLS 保证数据隔离。但目前的界面是按单人使用设计的。

**Q：想加更多搜索引擎？**
改 `js/data.js` 里的 `SEARCH_ENGINES` 数组，照格式加一条即可，前缀会自动参与最长匹配。

---

## 贡献

欢迎提 Issue 和 PR。提交前请确认：

- 没有引入构建步骤或运行时依赖
- 改动在深浅两套主题和窄屏下都正常
- 新增的配置项走 `config.example.js` 模板，不要硬编码

---

## License

[MIT](LICENSE)
