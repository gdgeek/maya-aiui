本文保存两仓共同父目录的 `AGENTS.md`。其中 `项目接手索引.md` 在本仓库对应 [`CODEX_HANDOFF.md`](../CODEX_HANDOFF.md)，两个工程路径均相对于共同父目录。

# 码鸭制造开发入口

先读 [项目接手索引.md](项目接手索引.md)，再读要修改目录下的 AGENTS.md 和 README。

- 当前产品名为“码鸭制造”，`xin-hao-ji-xiu`、`leqi-platform` 和 `leqi-manufacturing` 是现有目录名或内部标识，修改功能时保留这些约定。
- 眼镜游戏与 API、小程序、Admin 分属两个 GitHub 仓库。两仓均从 `main` 克隆并接手，具体操作见索引。
- 先检查当前分支和未提交修改，保留已有工作。跨端改动同时核对 API 契约及相关测试。
- 计分、身份、邀请和榜单规则见索引及 `leqi-platform/CONTRACT.md`；不要使用旧候选包或旧计分规则替代当前实现。
- 密钥、密码、真实手机号、设备标识、二维码、会话及原始真机日志保存在受控配置中，不提交 GitHub。公开配置可以包含 AppID、域名和 gameId。
- 平台 `publish` 分支会触发生产发布。微信及眼镜审核状态按平台实时结果确认。
