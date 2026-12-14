# Changelog

## 0.1.41

- Add a title spread, a cast drawn from the active library and a clickable year/month index. Keep saved diary links and original entry counts.
- Turn pages during scrubbing, skip blank dates when enabled, and keep only nearby textures. Support reduced motion and a flat reader without WebGL.
- Use monochrome cloth covers, taped artwork and matte rings. Group the navigation controls and add direct access to the contents.
- Show task states in the workbench week, reopen current previews and prefer the saved poster on the archive screen.

## 0.1.40 — local candidate, not pushed

- Show event photo slots immediately on paste, upload and drop, then update each photo independently. Preview browser-readable formats before compression finishes.
- Preserve the current event text, photo order and selected date while processing; ignore deleted or superseded slots.
- Retain input on processing errors and prevent incomplete photos from being submitted for generation.

## 0.1.39 — local candidate, not pushed

- Fix the actual event image entry point still calling a removed helper after the compression pipeline change. Paste, upload and drop now all use the verified shared photo processor.
- Always release the pending-image counter; preserve event text, photo order and ordinary text paste.
- Add regression checks invoking the actual EventRow handlers for all three entry paths.

## 0.1.38 — local candidate, not pushed

- Synchronize the current verified default workbench, including prior date selection, per-day archive navigation, batch current-chat handoff, progress/footer, connection recovery, archived roles, reader and graph improvements.
- Process new event photos through one portable, automatically prepared image runtime; archive a shared photo version, re-decode and check pixels/orientation/alpha, retain input on failure.
- Keep historical notes unchanged by installation; retain the public repository regression for switching between archived and ready dates.
- Include all verified plugin files when packaging, including newly added files not yet staged in Git.

## Local worktree fix — 2026-10-24, not pushed

- Resolve preview/archive content, stepper and footer from the selected date's actual task status instead of retaining another day's archive screen.
- Include the date in the confirmation button; batch generation still requires independent daily approval.

## 0.1.26 — local candidate, not pushed

- Compact single-row identity/privacy entrances with optional popovers.
- Recommend Codex and ImageGen; keep development acceptance out of user onboarding.
- Restore standalone dated notes and event/photo associations in the workbench, including older saved diaries and pre-upgrade drafts.
- Complete real isolated image-generation and test archival; verify dated notes, matching 3D poster and character graph. Connected-library checks use a separate fictional vault.

## 0.1.25 — local candidate, not published

- Rename standalone storage to 本地日记库 without migrating private files.
- Offer descriptive, photographic or fictional first-use identity choices; accept description-only missing-character sources through the task pipeline and Skill onboarding preview.
- Show local/browser/model data flow, actual archive location and cleanup limitations.
- Include HEIC worker isolation, archived JPEG history previews and storage/connection recovery fixes from the personal release.
- Full new-user generation/archive acceptance remains pending user confirmation of docs/NEW-USER-ACCEPTANCE.md.

## 0.1.19

- Own uploaded/pasted original bytes before storing drafts; migrate legacy unreadable photos to recovery slots without losing text or order.
- Serialize saves, retry after transaction failures, submit the saved image snapshot, and scope missing-photo checks to selected dates.
- Flush on page hide and warn before leaving with pending saves/uploads.
- Add original-byte, reload, failed-transaction and recovery regression checks (`npm run test:draft`).
- Follow the current event photo wardrobe while preserving approved identity cards.


## 0.1.18 — 2026-10-07

- 首次连接失败和本地服务重启后自动恢复工作台连接，支持手动重新连接。
- 恢复日记清单读取，连接状态与预览按钮保持一致。
- 明确的会话过期拒绝刷新连接后重试一次，保留日记文字、原图和排序。

## 0.1.10 — 2026-10-06

- 个人资料与页眉头像在圆形方框内保持居中，并受方框边界约束。
- 人物卡展开时为图谱留出空间；收起按钮位于人物卡左侧边界之外，窄屏时贴合图谱与人物卡分界。
- 收起人物卡后图谱扩展，并可从画布工具栏重新打开人物卡。

## 0.1.9 — 2026-10-05

- 首个默认空白版 GitHub 预发布。
- 工作台包含事件填写、图片粘贴与排序、预览、确认归档和阅读入口。
- 生成交给当前 Codex 聊天，按 bundled Skill 执行；完成回传后展示，不自动归档。
- HEIC 等格式保留原件并生成本地预览。
- 3D 日记本减少被遮挡书页的绘制；人物头像悬浮显示名字。
- 统一插件两种清单版本，增加空库与发行包一致性检查。
- 尚未提交或上架 OpenAI 官方公共目录。
