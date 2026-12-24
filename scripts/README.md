# `scripts/`（`feat/swf2es-web` 分支）

本分支已移除旧 FlashPlayer 启动脚本、Go 服务端/启动器编译脚本与旧 7z 发布装包脚本，保留游戏 SWF 构建与资源校验核心脚本：

- `build_swf.bat`：通过 FFDec 按 `config\build\` 清单从基线构建 `build\game.swf`
- `prepare_build_runtime.bat` / `prepare_build_runtime.ps1`：校验并准备 `swf/` 分包资源到 `build/swf/`
- `verify_current_resource_manifest.ps1` / `verify_golden_manifest.bat` / `create_golden_manifest.bat`：资源哈希清单校验
- `audit_source_baseline.bat` / `verify_reproducible_build.bat`：SWF 源码与可复现构建审计
- `check_modifier.js` / `check_workspace.ps1` / `level_lookup.py`：修改器语法检查、工作区检查与关卡查询

`swf2es` 专属网页封装脚本将在 M1 测试验证通过后落地于 `swf2es-web/`。
