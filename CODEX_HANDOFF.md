# 码鸭制造跨电脑开发接手索引

更新日期：2026 年 12 月 10 日，北京时间。产品为“码鸭制造”，包含 Rokid AIUI 眼镜游戏、微信小程序、API 和管理后台。公开源码、运行素材、创作源程序及交接文档在以下两个 GitHub 仓库；私密配置单独本地交付。

## 在另一台电脑开始

新电脑从两个仓库的 `main` 克隆。在同一父目录下使用下面的目录名，音乐脚本和跨端配置依赖这种相邻关系。

```sh
mkdir maya-workspace
cd maya-workspace
git clone --branch main https://github.com/gdgeek/maya-aiui.git xin-hao-ji-xiu
git clone --branch main https://github.com/42task/maya-server.git leqi-platform
```

| 仓库 | 内容 | 接手入口 |
| --- | --- | --- |
| [gdgeek/maya-aiui](https://github.com/gdgeek/maya-aiui/tree/main) | 眼镜游戏、全部运行素材、配乐制作脚本、早期按键样例、协议文案 | 仓库根 `CODEX_HANDOFF.md`、`AGENTS.md`、`README.md` |
| [42task/maya-server](https://github.com/42task/maya-server/tree/main) | API、小程序、Admin、数据库迁移、部署、精选设计与品牌素材 | 仓库根 `CODEX_HANDOFF.md`、`CONTRACT.md`、`deploy/README.md` |

已有克隆先在两仓运行 `git status --short --branch`，并保留已有工作。然后从共同父目录执行以下命令，把本地 `main` 快进到远程 `main`。如果拉取提示分支已分叉，先检查两个分支各自的提交。

```sh
git -C xin-hao-ji-xiu switch main && git -C xin-hao-ji-xiu pull --ff-only origin main
git -C leqi-platform switch main && git -C leqi-platform pull --ff-only origin main
```

在 Codex 中打开共同父目录 `maya-workspace`，可用下面的文字作为新电脑的第一条指令。

> 请先读取 xin-hao-ji-xiu/AGENTS.md、xin-hao-ji-xiu/CODEX_HANDOFF.md、leqi-platform/AGENTS.md 和 leqi-platform/CONTRACT.md，检查两个仓库的提交及工作区状态。保留未提交修改，从各仓库的远程 main 同步接手源码，按索引恢复配置、安装依赖并运行对应测试。保留现有业务规则，私密配置不进入 GitHub。平台 publish 仅用于生产发布。

### 重现历史交接快照

日常接手在两仓的 `main` 上运行后文的开发测试。如需逐文件核对 2026 年 12 月 9 日交接快照，另建一份相邻克隆，在其共同父目录检出下面的固定提交，再按快照中的 `handoff-lock.json` 验证。

```sh
git -C xin-hao-ji-xiu switch --detach cc5a1406a07e7f47a9bee0f35b80b7bfdb90b55f
git -C leqi-platform switch --detach 1f9e9ac510017d8ff42b8b078d290dd35902038f
node xin-hao-ji-xiu/scripts/verify-handoff.mjs
```

## 私密配置恢复

本机另行提供 `码鸭制造-私密配置迁移包-20261208.zip`，不上传 GitHub。包内 `恢复说明.md` 列出实际包含文件和恢复位置。将其内容恢复到共同父目录下的对应路径，保留隐藏文件；不要把整个配置包复制进 Git 仓库。

- `leqi-platform/.env` 保存项目已有的服务端配置，包括密钥和数据库配置。它不是数据库备份，也不包含云端完整部署环境。
- 主眼镜工程和早期样例的 `.aix/agent-id` 单独恢复。升级现有智能体时保留原身份文件；新建另一个智能体再使用新身份。
- 新电脑重新登录 GitHub、微信开发者工具及眼镜开发工具。浏览器 Cookie、GitHub 登录令牌、SSH 私钥和个人微信会话不随项目打包。
- MySQL 业务数据保留在部署环境的持久卷中，Redis 只存临时票据。更换开发电脑不需要迁移生产数据库。

公开仓库仅提供 `.env.example`。没有私密包也可运行纯逻辑测试；真实微信登录、手机号能力和生产头像存储需要对应服务配置与权限。

## 工程与代码定位

建议按 `README → 相关代码 → 对应测试 → CONTRACT` 的顺序阅读。当前眼镜目录名沿用旧名，不代表旧产品。

### 眼镜游戏

以下路径相对于 `xin-hao-ji-xiu/`。

| 修改目标 | 入口 |
| --- | --- |
| 首页昵称、开局、镜腿操作、帮助、返回、结算、暂停和退出 | `pages/index/index.ink` |
| 扫码绑定、解绑、榜单前三、上传重试 | `pages/account/index.ink` |
| 服务域名、API 前缀、游戏标识 | `network/config.js` |
| 请求、凭证校验、绑定、榜单及待传成绩 | `network/client.js` |
| 一局 runId 和整局上传 | `network/score-session.js` |
| navigator.id 与摄像头二维码识别 | `network/device-identity.js`、`network/scanner.js` |
| 战役与挑战共用的 120 个关卡版本（38 种小关和下落、飞行关底，各三档） | `pages/index/campaign-route.js`、`content/games/catalog.json`、`content/games/week-two.json`，改 JSON 后运行 `node scripts/build-game-data.mjs` |
| 眼镜与网页共用的关卡运行逻辑 | `pages/index/round-runtime.js`、`catalog.js` 与各玩法模块 |
| 游戏机制、画面与 Boss | `pages/index/microgames.js`、`catalog-engine.js`、`catalog-art.js`、`catalog-bosses.js` 及各主题游戏模块 |
| 无尽冲分、洗牌和难度进度 | `pages/index/sprint.js`、`sprint-course.js` |
| 积分、本地纪录、本次战役进度与账号历史同步 | `pages/index/score-run.js`、`sprint-record.js`、`campaign-state.js`、`network/player-progress-session.js`；`network/campaign-session.js` 仅旧存档兼容 |
| 小游戏收集、独立最高纪录与头像角色 | `pages/index/minigames.js`、`minigame-gallery.js`、`network/minigame-session.js`、`avatar-sprite.js` |
| 首页与“再来一局”选项轮换 | `pages/index/switch-scan.js` |
| 周榜反馈、语音和音乐 | `pages/index/weekly-feedback.js`、`announcer.js`、`music.js` |
| 音效、8 首原创配乐、图形与音乐制作源程序 | `assets/`、`scripts/compose-music.mjs` |
| 早期独立按键样例、协议源文案 | `examples/aiui-probe/`、`legal-drafts/` |

### API 小程序与管理后台

以下路径相对于 `leqi-platform/`。

| 修改目标 | 入口 |
| --- | --- |
| HTTP 路由与鉴权、依赖装配 | `apps/api/src/app.ts`、`main.ts` |
| 类型、计分校验和北京时间周窗口 | `apps/api/src/domain.ts` |
| MySQL 事务、设备绑定、结算、个人及公开排名 | `apps/api/src/store.ts` |
| Redis 票据与限流、微信适配 | `apps/api/src/tickets.ts`、`wechat.ts` |
| 管理员扫码登录、权限与审计 | `apps/api/src/admin-auth.ts`、`admin-login-store.ts` |
| 头像校验、重编码、直传与 COS 临时凭据 | `apps/api/src/avatar*.ts`、`cos-avatar-storage.ts` |
| 小游戏解锁与独立最高纪录 | `apps/api/src/minigames.ts`、`store.ts`、`apps/api/database/021-minigame-records.sql` |
| 增量数据库迁移 | `apps/api/src/migrate.ts`、`apps/api/database/001-*.sql` 至 `022-*.sql` |
| 小程序首页、绑定、资料自动更新、本周最高单局 | `apps/miniprogram/pages/index/` |
| 私人战绩、分享点赞邀请、管理登录确认 | `apps/miniprogram/pages/personal/`、`pages/share/`、`pages/admin/` |
| 小程序身份、请求恢复、头像上传 | `apps/miniprogram/utils/session.js`、`request.js`、`transport.js`、`profile.js` |
| 小程序域名与开发工具工程 | `apps/miniprogram/utils/config.js`、`project.config.json` |
| 管理网页、同源反代、公开协议 | `apps/admin/public/`、`apps/admin/nginx.conf` |
| 发布流水线、生产 Compose 与恢复操作 | `.github/workflows/ci.yml`、`scripts/ci/`、`deploy/` |
| 选定设计图、创作提示词、平台头像 | `docs/design/`、`docs/brand/` |

## 开发环境与验证

API 使用 Node.js 24 和 pnpm 11.25.0；MySQL 8.4、Redis 8.4。Admin 为原生静态文件，没有 SPA 构建。项目没有根 `package.json`，不要在共同父目录运行依赖安装。

从共同父目录执行：

```sh
node --test xin-hao-ji-xiu/tests/*.test.mjs
pnpm --dir leqi-platform/apps/api install --frozen-lockfile --ignore-scripts
pnpm --dir leqi-platform/apps/api test
pnpm --dir leqi-platform/apps/api build
node --check leqi-platform/apps/admin/public/admin.js
node --test leqi-platform/apps/admin/tests/*.test.mjs
node --test leqi-platform/scripts/ci/*.test.mjs
node leqi-platform/apps/miniprogram/scripts/check.js
node --test leqi-platform/apps/miniprogram/tests/*.test.js
```

真实数据库测试在 `leqi-platform/` 执行，使用独立本机测试容器，集成测试必须串行：

```sh
docker compose -f compose.test.yml up -d --wait
pnpm --dir apps/api test:integration
```

测试默认连接本机 MySQL `13316`、Redis `16386`，只操作 `leqi_test`。不要将生产连接配置用于测试。

2026 年 12 月 9 日的源码快照已通过眼镜 431 项、API 单元 144 项、MySQL/Redis 集成 64 项、小程序 234 项、Admin 与发布脚本 69 项测试，以及 TypeScript 类型检查和小程序静态检查。本次上传前，眼镜 468 项、小程序 232 项、Admin 与发布脚本 69 项测试通过，关卡生成一致性和小程序静态检查通过；本次未重跑 API 与数据库集成测试。各分支的后续验证结果见 GitHub Actions。

旧电脑的 ChatGPT 内置 Node 曾因 macOS 动态库签名限制无法加载 `sharp`；换用已有标准 Node 24 后全部通过。新电脑优先使用标准 Node；这类错误先检查实际 Node 路径和架构。

### 本地服务

在 `leqi-platform/` 恢复 `.env`；没有现成配置时从 `.env.example` 新建，填入独立微信配置和两个不同数据库密码。不要覆盖已恢复的 `.env`。

```sh
docker compose up -d --build --wait
```

访问 `http://127.0.0.1:3000`。API、MySQL、Redis 不发布宿主机端口。直接在 `apps/api/` 运行 `pnpm dev` 不会自动读取仓库根 `.env`，且启动前需先完成迁移；完整本地联调优先按 Compose 文档操作。

当前公开服务为 `https://g.4mr.cn`，API 前缀 `/api/v1`，gameId 为 `leqi-manufacturing`，微信 AppID 为 `wx2675a606d3bd242c`。修改域名时同步眼镜 `network/config.js`、小程序 `utils/config.js`、后端 `PUBLIC_ORIGIN` 和微信合法域名。

生产头像依赖南京 COS 桶及 CVM 角色临时凭据；普通电脑不能靠三个非秘密环境变量获得生产角色。本地 Compose 未启用生产 COS，单元测试使用替身。

### 小程序与眼镜工具

微信开发者工具导入 `leqi-platform/apps/miniprogram/`，使用具备该 AppID 开发权限的账号，保留 `urlCheck: true`。AppSecret 只在后端配置。工具安装器按新电脑操作系统重新安装，不依赖旧 macOS 安装包。

眼镜工程要求 AIUI 引擎 `>=0.21.0-rc.20261126072026`，需要 `navigator.id`、`ImageCapture` 和 `BarcodeDetector`。安装并配置官方 AIUI 开发工具后，在眼镜目录执行：

```sh
aix check .
aix pack . -o ../leqi-platform/artifacts/码鸭制造-设备扫码绑定.aix --engine '>=0.21.0-rc.20261126072026'
```

输出目录不存在时先创建。交接检查没有重新执行 AIX 打包或真机安装。摄像头需 `_blank` 全屏容器及用户授权；桌面预览不能代替真实扫码、手机号授权和眼镜声音验收。

修改音乐后运行 `node scripts/compose-music.mjs`，会重建 8 首 WAV，并向相邻平台的 `artifacts/music/` 输出试听与分析文件。

## 必须保持的业务规则

- 每个挑战大关从共用战役路线取 11 个微游戏加 1 个目标关底；普通成功加 1，关底成功加 3，失败加 0。`score = cleared + 2 * bossCleared`，连击与完美不额外加分。
- 同一局跨大关、周目沿用同一 runId；生命耗尽、Boss 失败或正常退出时整局结算。后台只暂停。上传失败以相同 runId 和相同内容重试。
- 战役无需绑定或网络，每次从第 1 关、四颗生命、零分开始，不继承当前局存档。最高到达关位与最多通过关数先存本机，绑定后作为账号历史纪录同步，不计入挑战榜；换设备或重新绑定同一微信账号会恢复历史纪录，但仍从第 1 关重新游玩。 帮助与后台只暂停本次。前 19 关固定顺序，通过后进入第 20 关无限下落。结束后继续夜市第 21–39 关，第 40 关为「码鸭穿星海」，击破母舰后加速进入下一轮。两款无尽游戏均不扣生命、不计入挑战分。旧 campaign 云存档保留供历史兼容，新纪录使用独立 campaign-record 接口。
- 未绑定首页为战役和绑定，挑战模式只向已核实绑定开放。两款无尽游戏开始游玩即收集（0层或0秒有效），首次结束后显示收集奖励，首页提示“长按镜腿进入小游戏收集”；收集界面单击玩、长按回首页。收藏解锁与小游戏最高纪录先存本机，首次有效绑定会将未归属的本机数据认领并同步到当前微信账号；已归属数据按账号隔离，不会传给其他账号。同一账号重新绑定或换设备会取回收藏、最高纪录和战役历史，合并只升不降。断网可继续游玩，联网后重试同账号待传数据。 头像优先读取匹配本机缓存，用于下落角色和敌方母舰。飞机驾驶员始终是码鸭。
- 成绩榜按每人最高有效单局，同分并列，不跨局累加；周榜按服务端结算时间，北京时间周一 00:00 分周。
- 管理员和 root 不参与成绩、点赞、邀请三类公开榜；可以查询自己的有效战绩。
- 新用户首次授权手机号且首次成功绑定眼镜才计有效邀请；重复绑定不重复计数。点赞按好友与玩家组合去重，不能给自己点赞。
- 新绑定使用 `navigator.id` 加服务端签发凭证，设备 ID 不是登录凭证，不依赖 Rokid 账号权限或开发者 SK。解绑撤销旧设备会话。
- 下 100 层和飞机关在战役、收藏中都屏蔽双击。游玩时长按镜腿暂停，弹出退出确认。左侧「继续游戏」先亮 2.6 秒，随后每 2.1 秒左右轮换。单击选中亮项，继续会恢复原局，选择「退出本关」才结算。其他游戏或结算双击进入帮助，帮助单击继续、长按回首页；首页双击退出智能体。从帮助回首页按已完成挑战结算联网本局。
- 小程序 401 恢复只自动重试 GET；写请求由用户再次确认，不自动重放。头像与昵称按当前小程序源码自动更新，不能依据早期“保存按钮”文案回退交互。

## 当前状态与后续工作

两个仓库的 `main` 包含本次接手的眼镜游戏、设备绑定、战役云存档、微信小程序、API 与 Admin 源码。

1. 在新电脑克隆两个仓库的 `main`，恢复私密配置并运行测试，记录两仓的提交号。
2. 真机确认新版扫码绑定、解绑重绑、旧会话撤销、帮助返回与退出、完整一局提交及失败重试。
3. 确认真实微信手机号授权、管理员扫码确认登录、原生昵称头像、好友分享、朋友圈预览和邀请资格。
4. 按最新源码重测并重新打包，更新安装包、校验值与版本记录。此前眼镜草稿包早于最新首页和返回流程，不能直接当最终包使用。
5. 已存档的眼镜提交与审核记录见 `docs/RELEASE_STATUS.md`，该记录对应此前源码。继续发布新版前，重新核对微信与眼镜平台实时状态及隐私声明。

平台只有 `publish` 晋级生产，路径为 GitHub Actions → 香港 TCR → Portainer 独立 `maya` 栈 → 现有 Watchtower。以 API `/health` 与 Admin `/version.json` 的完整 `gitCommit` 同时匹配作为版本验收。源码推送、小程序上传、微信审核及眼镜审核是不同步骤。

`deploy/README.md` 保存生产操作细节；保留现有数据库卷及共享基础设施。原始 `output/`、`artifacts/` 和旧专项 `handoff/` 中包含本机证据及可能的隐私内容，不作为公开资源整目录上传。公开的精简发布状态见眼镜仓库 `docs/RELEASE_STATUS.md`。
