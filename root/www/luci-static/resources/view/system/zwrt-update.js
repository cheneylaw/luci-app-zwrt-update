'use strict';
'require view';
'require rpc';
'require poll';

const callStatus = rpc.declare({
	object: 'luci.zwrt_update',
	method: 'status',
	expect: { '': {} },
	reject: true
});

const callCheck = rpc.declare({
	object: 'luci.zwrt_update',
	method: 'check',
	expect: { '': {} },
	reject: true
});

const callUpgrade = rpc.declare({
	object: 'luci.zwrt_update',
	method: 'upgrade',
	params: [ 'tag', 'keep_config' ],
	expect: { '': {} },
	reject: true
});

const callConfig = rpc.declare({
	object: 'luci.zwrt_update',
	method: 'config',
	expect: { '': {} },
	reject: true
});

const callSaveConfig = rpc.declare({
	object: 'luci.zwrt_update',
	method: 'save_config',
	params: [ 'repository', 'api_base', 'download_base', 'auto_retry', 'retry_count', 'connect_timeout', 'checksum_mode', 'mirrors', 'github_token', 'clear_github_token' ],
	expect: { '': {} },
	reject: true
});

const errors = {
	network: '无法访问 GitHub Releases，请检查上网、DNS 或代理设置。',
	no_release: '没有找到当前机型的 Release。',
	metadata: '无法识别当前设备或固件版本信息。',
	no_asset: '该 Release 中没有可用的 sysupgrade 固件。',
	download: '固件或校验文件下载失败。',
	checksum: '固件 SHA-256 校验失败，已拒绝刷入。',
	verify: 'sysupgrade -T 校验镜像失败，已拒绝刷入。',
	flash: 'sysupgrade 执行失败，请查看运行日志。',
	busy: '已有更新任务正在执行，请等待完成。',
	stale: 'Release 已变化，请重新检查更新。',
	invalid: '请求参数无效。',
	interrupted: '更新任务被中断，请重新检查更新。',
	invalid_repository: '仓库格式应为 owner/repo。',
	invalid_api_base: 'API 地址必须是 http:// 或 https:// 开头的有效地址。',
	invalid_download_base: '下载地址必须是 http:// 或 https:// 开头的有效地址。',
	checksum_download: '校验文件下载失败，无法确认固件完整性，已停止升级。',
	invalid_auto_retry: '自动重试开关参数无效。',
	invalid_retry_count: '重试次数应为 1 到 5 次。',
	invalid_connect_timeout: '连接超时时间无效。',
	invalid_mirror: '加速镜像地址必须是 http:// 或 https:// 开头的有效地址。',
	too_many_mirrors: '加速镜像最多添加 10 个。',
	invalid_checksum_mode: '校验文件来源参数无效。',
	invalid_github_token: 'GitHub Token 格式无效，请检查后重试。',
	config: '保存更新设置失败。',
	state: '无法创建更新临时目录。'
};

const busyStates = [ 'checking', 'downloading', 'verifying', 'flashing' ];

const iconGear = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.6.66 1.03 1.28 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
const iconDevice = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>';
const iconLog = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>';
const iconSave = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>';
const iconCheck = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>';
const iconDownload = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 21h14"/></svg>';
const iconExternal = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
const iconShield = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6l8-3z"/><polyline points="9 12 11 14 15 10"/></svg>';
const iconFlash = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>';
const iconInfo = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>';
const iconRetry = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 6.3"/><polyline points="20 4 20 11 13 11"/></svg>';
const iconMirror = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>';
const iconFailed = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>';
const iconLock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';

const styles = `
.zwu-wrap {
	--zwu-card: var(--background-color-high, #ffffff);
	--zwu-bg: #f3f5f9;
	--zwu-text: #1d2736;
	--zwu-text-soft: #44546a;
	--zwu-text-faint: #5b6a7f;
	--zwu-line: #e6ebf2;
	--zwu-card-border: #dfe6ef;
	--zwu-brand: var(--primary-color-high, #2f6fec);
	--zwu-brand-soft: #eaf1ff;
	--zwu-brand-soft: color-mix(in srgb, var(--zwu-brand) 11%, var(--zwu-card));
	--zwu-brand-border: #cddcfb;
	--zwu-brand-border: color-mix(in srgb, var(--zwu-brand) 28%, var(--zwu-card));
	--zwu-success: #148a5a;
	--zwu-success-soft: #e9f8f1;
	--zwu-success-border: #bfe8d6;
	--zwu-warn: #9a6300;
	--zwu-warn-soft: #fff7e8;
	--zwu-warn-border: #f2ddb7;
	--zwu-danger: #d04444;
	--zwu-danger-soft: #fff0f0;
	--zwu-danger-border: #f3cccc;
	--zwu-disabled-bg: #edf0f5;
	--zwu-disabled-border: #dfe4ec;
	--zwu-disabled-text: #8b97a8;
	--zwu-disabled-icon: #9ba6b5;
	--zwu-code-bg: #111927;
	--zwu-code-text: #cfdaea;
	--zwu-shadow: 0 8px 28px rgba(34, 58, 94, 0.07);
	color: var(--zwu-text);
	font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
	line-height: 1.55;
	-webkit-font-smoothing: antialiased;
}

html.dark .zwu-wrap,
body.dark .zwu-wrap,
html[data-theme="dark"] .zwu-wrap,
body[data-theme="dark"] .zwu-wrap,
html[data-darkmode="true"] .zwu-wrap,
.dark .zwu-wrap {
	--zwu-card: #151d29;
	--zwu-bg: #0d131d;
	--zwu-text: #e8eef7;
	--zwu-text-soft: #a9b5c7;
	--zwu-text-faint: #77859a;
	--zwu-line: #243044;
	--zwu-card-border: #273244;
	--zwu-brand: #6fa0ff;
	--zwu-brand-soft: #1a2b48;
	--zwu-brand-border: #2c446b;
	--zwu-success: #49c58e;
	--zwu-success-soft: #112d25;
	--zwu-success-border: #1f5141;
	--zwu-warn: #e9b45d;
	--zwu-warn-soft: #322713;
	--zwu-warn-border: #59451f;
	--zwu-danger: #f07b7b;
	--zwu-danger-soft: #361b1f;
	--zwu-danger-border: #5a2a2f;
	--zwu-disabled-bg: #1c2431;
	--zwu-disabled-border: #293447;
	--zwu-disabled-text: #657389;
	--zwu-disabled-icon: #5c6b80;
	--zwu-code-bg: #0a0f17;
	--zwu-code-text: #b9c7da;
	--zwu-shadow: 0 12px 32px rgba(0, 0, 0, 0.28);
}

.zwu-wrap, .zwu-wrap * { box-sizing: border-box; }

.zwu-page-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 18px;
	margin: 4px 2px 18px;
}

.zwu-title-wrap { min-width: 0; }

.zwu-eyebrow {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 5px;
	color: var(--zwu-brand);
	font-size: 12px;
	font-weight: 700;
	letter-spacing: .04em;
}

.zwu-eyebrow::before {
	content: "";
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--zwu-brand);
}

.zwu-page-title {
	margin: 0;
	color: var(--zwu-text);
	font-size: 26px;
	font-weight: 800;
	line-height: 1.25;
	letter-spacing: -.02em;
}

.zwu-subtitle {
	max-width: 720px;
	margin: 7px 0 0;
	color: var(--zwu-text-soft);
	font-size: 13.5px;
}

.zwu-badge {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
	margin-top: 4px;
	padding: 8px 12px;
	border: 1px solid var(--zwu-line);
	border-radius: 999px;
	background: var(--zwu-bg);
	color: var(--zwu-text-soft);
	font-size: 12.5px;
	font-weight: 700;
	white-space: nowrap;
}

.zwu-badge-dot {
	width: 7px;
	height: 7px;
	border-radius: 50%;
	background: currentColor;
}

.zwu-badge-success { border-color: var(--zwu-success-border); background: var(--zwu-success-soft); color: var(--zwu-success); }
.zwu-badge-error { border-color: var(--zwu-danger-border); background: var(--zwu-danger-soft); color: var(--zwu-danger); }
.zwu-badge-warn { border-color: var(--zwu-warn-border); background: var(--zwu-warn-soft); color: var(--zwu-warn); }
.zwu-badge-info { border-color: var(--zwu-brand-border); background: var(--zwu-brand-soft); color: var(--zwu-brand); }

.zwu-card {
	margin: 0 0 16px;
	overflow: hidden;
	border: 1px solid var(--zwu-card-border);
	border-radius: 14px;
	background: var(--zwu-card);
	box-shadow: var(--zwu-shadow);
}

.zwu-card-head {
	display: flex;
	align-items: flex-start;
	gap: 12px;
	padding: 18px 20px 14px;
}

.zwu-card-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	flex-shrink: 0;
	border: 1px solid var(--zwu-brand-border);
	border-radius: 10px;
	background: var(--zwu-brand-soft);
	color: var(--zwu-brand);
}

.zwu-card-icon svg { display: block; width: 19px; height: 19px; }

.zwu-card-head-text { flex: 1; min-width: 0; }

.zwu-card-title {
	margin: 0;
	color: var(--zwu-text);
	font-size: 17px;
	font-weight: 800;
	line-height: 1.35;
	letter-spacing: -.01em;
}

.zwu-en {
	margin-left: 6px;
	color: var(--zwu-text-faint);
	font-size: 11px;
	font-weight: 700;
	letter-spacing: .06em;
	text-transform: uppercase;
	vertical-align: 2px;
}

.zwu-card-sub {
	margin: 4px 0 0;
	color: var(--zwu-text-soft);
	font-size: 12.5px;
}

.zwu-card-sub code {
	padding: 1px 5px;
	border-radius: 5px;
	background: var(--zwu-bg);
	color: var(--zwu-text);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
	font-size: 11.5px;
}

.zwu-divider {
	height: 1px;
	margin: 0 20px 18px;
	background: var(--zwu-line);
}

.zwu-card-body { padding: 0 20px 20px; }

.zwu-form-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 14px 16px;
}

.zwu-field { min-width: 0; }
.zwu-field.zwu-full { grid-column: 1 / -1; }

.zwu-field-label {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-bottom: 6px;
	color: var(--zwu-text);
	font-size: 12.5px;
	font-weight: 700;
}

.zwu-req { color: var(--zwu-danger); font-weight: 800; }

.zwu-opt {
	padding: 1px 7px;
	border-radius: 999px;
	background: var(--zwu-line);
	color: var(--zwu-text-soft);
	font-size: 11px;
	font-weight: 650;
}

.zwu-wrap .zwu-input {
	width: 100%;
	height: 40px;
	margin: 0;
	padding: 0 12px;
	border: 1px solid var(--zwu-card-border);
	border-radius: 10px;
	background: var(--zwu-bg);
	background: color-mix(in srgb, var(--zwu-card) 86%, var(--zwu-bg));
	color: var(--zwu-text);
	font-size: 13.5px;
	line-height: 1.4;
	outline: none;
	box-shadow: none;
	transition: border-color .15s ease, box-shadow .15s ease, background-color .15s ease;
}

.zwu-wrap .zwu-input::placeholder { color: var(--zwu-text-faint); }

.zwu-wrap .zwu-input:focus {
	border-color: var(--zwu-brand);
	background: var(--zwu-card);
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--zwu-brand) 16%, transparent);
}

.zwu-field-hint {
	margin: 5px 0 0;
	color: var(--zwu-text-faint);
	font-size: 12px;
}

.zwu-field-hint strong { color: var(--zwu-text-soft); font-weight: 700; }

.zwu-field-hint code {
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
	font-size: 11px;
}

.zwu-form-actions, .zwu-actions {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 12px;
	margin-top: 16px;
}

.zwu-actions.zwu-actions-tight { margin-top: 0; }

.zwu-wrap .zwu-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	min-height: 38px;
	padding: 0 14px;
	border: 1px solid transparent;
	border-radius: 10px;
	font-family: inherit;
	font-size: 13px;
	font-weight: 700;
	line-height: 1.2;
	white-space: nowrap;
	text-decoration: none;
	cursor: pointer;
	box-shadow: none;
	transition: transform .08s ease, filter .15s ease, box-shadow .15s ease, background-color .15s ease, border-color .15s ease, color .15s ease;
}

.zwu-wrap .zwu-btn svg { display: block; width: 15px; height: 15px; flex-shrink: 0; }
.zwu-wrap .zwu-btn:active { transform: translateY(1px); }
.zwu-wrap .zwu-btn:focus-visible { outline: 2px solid var(--zwu-brand); outline-offset: 2px; }
.zwu-wrap .zwu-keep-check:focus-visible { outline: 2px solid var(--zwu-brand); outline-offset: 2px; }

.zwu-wrap .zwu-btn-primary {
	background: var(--zwu-brand);
	color: #fff;
	box-shadow: 0 6px 16px color-mix(in srgb, var(--zwu-brand) 28%, transparent);
}

.zwu-wrap .zwu-btn-primary:hover { filter: brightness(1.04); }

.zwu-wrap .zwu-btn-danger {
	border-color: var(--zwu-danger-border);
	background: var(--zwu-danger-soft);
	color: var(--zwu-danger);
}

.zwu-wrap .zwu-btn-danger:hover { filter: brightness(.98); }

.zwu-wrap .zwu-btn-ghost {
	border-color: var(--zwu-card-border);
	background: transparent;
	color: var(--zwu-text-soft);
}

.zwu-wrap .zwu-btn-ghost:hover {
	border-color: var(--zwu-brand-border);
	background: var(--zwu-brand-soft);
	color: var(--zwu-brand);
}

/* 锁定期间保留按钮原位并统一置灰，解除后恢复原样 */
.zwu-wrap .zwu-btn:disabled,
.zwu-wrap .zwu-btn[disabled] {
	border-color: var(--zwu-disabled-border);
	background: var(--zwu-disabled-bg);
	color: var(--zwu-disabled-text);
	opacity: 1;
	filter: none;
	box-shadow: none;
	transform: none;
	cursor: not-allowed;
}
.zwu-wrap .zwu-btn:disabled svg,
.zwu-wrap .zwu-btn[disabled] svg { color: var(--zwu-disabled-icon); opacity: .85; }
.zwu-wrap .zwu-btn:disabled:hover,
.zwu-wrap .zwu-btn[disabled]:hover {
	border-color: var(--zwu-disabled-border);
	background: var(--zwu-disabled-bg);
	color: var(--zwu-disabled-text);
	filter: none;
}

.zwu-lock-hint {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-top: 10px;
	color: var(--zwu-text-faint);
	font-size: 11.5px;
	line-height: 1.5;
}
.zwu-lock-hint[hidden] { display: none; }
.zwu-lock-icon { display: inline-flex; width: 13px; height: 13px; flex-shrink: 0; color: var(--zwu-warn); }
.zwu-lock-icon svg { display: block; width: 100%; height: 100%; }

.zwu-save-hint { color: var(--zwu-text-faint); font-size: 12px; }
.zwu-token-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; }
.zwu-token-clear { padding: 4px 10px; min-height: 0; font-size: 12px; }

.zwu-hint {
	min-height: 0;
	margin: 10px 0 0;
	font-size: 12px;
	line-height: 1.5;
	color: var(--zwu-text-soft);
}

.zwu-hint:empty { display: none; }
.zwu-hint.zwu-hint-error { color: var(--zwu-danger); font-weight: 600; }
.zwu-hint.zwu-hint-ok { color: var(--zwu-success); font-weight: 600; }

.zwu-banner {
	display: flex;
	align-items: flex-start;
	gap: 11px;
	margin-bottom: 16px;
	padding: 12px 14px;
	border: 1px solid var(--zwu-line);
	border-left: 4px solid var(--zwu-text-soft);
	border-radius: 10px;
	background: var(--zwu-bg);
}

.zwu-banner-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	flex-shrink: 0;
	margin-top: 1px;
	border-radius: 50%;
	background: var(--zwu-text-soft);
	color: #fff;
	font-size: 13px;
	font-weight: 800;
	line-height: 1;
}

.zwu-banner-title {
	display: block;
	color: var(--zwu-text-soft);
	font-size: 13.5px;
	font-weight: 800;
	line-height: 1.4;
}

.zwu-banner-sub {
	display: block;
	margin-top: 2px;
	color: var(--zwu-text-soft);
	font-size: 12px;
}

.zwu-banner.zwu-tone-success { border-color: var(--zwu-success-border); border-left-color: var(--zwu-success); background: var(--zwu-success-soft); }
.zwu-banner.zwu-tone-success .zwu-banner-icon { background: var(--zwu-success); }
.zwu-banner.zwu-tone-success .zwu-banner-title,
.zwu-banner.zwu-tone-success .zwu-time-strong { color: var(--zwu-success); }

.zwu-banner.zwu-tone-error { border-color: var(--zwu-danger-border); border-left-color: var(--zwu-danger); background: var(--zwu-danger-soft); }
.zwu-banner.zwu-tone-error .zwu-banner-icon { background: var(--zwu-danger); }
.zwu-banner.zwu-tone-error .zwu-banner-title { color: var(--zwu-danger); }

.zwu-banner.zwu-tone-warn { border-color: var(--zwu-warn-border); border-left-color: var(--zwu-warn); background: var(--zwu-warn-soft); }
.zwu-banner.zwu-tone-warn .zwu-banner-icon { background: var(--zwu-warn); }
.zwu-banner.zwu-tone-warn .zwu-banner-title { color: var(--zwu-warn); }

.zwu-banner.zwu-tone-info { border-color: var(--zwu-brand-border); border-left-color: var(--zwu-brand); background: var(--zwu-brand-soft); }
.zwu-banner.zwu-tone-info .zwu-banner-icon { background: var(--zwu-brand); }
.zwu-banner.zwu-tone-info .zwu-banner-title,
.zwu-banner.zwu-tone-info .zwu-time-strong { color: var(--zwu-brand); }

.zwu-time-strong {
	color: var(--zwu-brand);
	font-size: 15px;
	font-weight: 850;
	letter-spacing: .01em;
}

.zwu-info-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 10px;
}

.zwu-info-item {
	min-width: 0;
	padding: 11px 12px;
	border: 1px solid var(--zwu-line);
	border-radius: 10px;
	background: #f8fafc;
	background: color-mix(in srgb, var(--zwu-card) 72%, var(--zwu-bg));
}

.zwu-info-item.zwu-wide { grid-column: 1 / -1; }

.zwu-info-item.zwu-highlight {
	border-color: var(--zwu-brand-border);
	background: #eef4ff;
	background: color-mix(in srgb, var(--zwu-brand-soft) 68%, var(--zwu-card));
}

.zwu-info-label {
	margin-bottom: 4px;
	color: var(--zwu-text-faint);
	font-size: 12px;
	font-weight: 700;
	letter-spacing: .02em;
}

.zwu-info-value {
	color: var(--zwu-text);
	font-size: 13px;
	font-weight: 650;
	line-height: 1.45;
	overflow-wrap: anywhere;
}

.zwu-info-value.zwu-mono {
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
	font-size: 12px;
	font-weight: 500;
}

.zwu-info-value .zwu-muted { color: var(--zwu-text-faint); font-weight: 500; }
.zwu-info-value.zwu-mono .zwu-time-strong { font-size: 14px; }

.zwu-confirm-box {
	margin-top: 14px;
	padding: 12px 14px;
	border: 1px solid var(--zwu-warn-border);
	border-radius: 10px;
	background: var(--zwu-warn-soft);
}

.zwu-keep-option {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	margin: 0 0 10px;
	padding: 10px 12px;
	border: 1px solid var(--zwu-warn-border);
	border-radius: 10px;
	background: var(--zwu-card);
	background: color-mix(in srgb, var(--zwu-card) 72%, var(--zwu-warn-soft));
	cursor: pointer;
	-webkit-tap-highlight-color: transparent;
}

.zwu-wrap .zwu-keep-check {
	width: 18px;
	height: 18px;
	min-width: 18px;
	margin: 2px 0 0;
	padding: 0;
	flex-shrink: 0;
	accent-color: var(--zwu-brand);
	cursor: pointer;
}

.zwu-keep-text {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.zwu-keep-title {
	color: var(--zwu-text);
	font-size: 13px;
	font-weight: 750;
	line-height: 1.4;
}

.zwu-keep-desc {
	color: var(--zwu-text-soft);
	font-size: 12px;
	line-height: 1.45;
}

.zwu-confirm-box p {
	margin: 0 0 10px;
	color: var(--zwu-warn);
	font-size: 12.5px;
	font-weight: 650;
}

.zwu-confirm-box.zwu-confirm-reset {
	border-color: var(--zwu-danger-border);
	background: var(--zwu-danger-soft);
}

.zwu-confirm-box.zwu-confirm-reset p {
	color: var(--zwu-danger);
}

.zwu-confirm-box.zwu-confirm-reset .zwu-keep-option {
	border-color: var(--zwu-danger-border);
	background: var(--zwu-card);
	background: color-mix(in srgb, var(--zwu-card) 72%, var(--zwu-danger-soft));
}


.zwu-progress-card {
	position: relative;
	border-color: var(--zwu-brand-border);
}

.zwu-progress-card::before {
	content: "";
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	height: 4px;
	background: linear-gradient(90deg, var(--zwu-brand), color-mix(in srgb, var(--zwu-brand) 55%, #7bc8ff));
}

.zwu-progress-body { padding: 0 20px 20px; }

.zwu-progress-topline {
	display: flex;
	align-items: flex-end;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 10px;
}

.zwu-progress-percent {
	color: var(--zwu-brand);
	font-size: 38px;
	font-weight: 850;
	line-height: 1;
	letter-spacing: -.04em;
	font-variant-numeric: tabular-nums;
}

.zwu-progress-percent small {
	margin-left: 2px;
	font-size: 17px;
	font-weight: 800;
}

.zwu-progress-bytes {
	color: var(--zwu-text-soft);
	font-size: 12px;
	font-weight: 600;
	line-height: 1.45;
	text-align: right;
}

.zwu-progress-bytes strong {
	display: block;
	color: var(--zwu-text);
	font-size: 14px;
	font-weight: 800;
	font-variant-numeric: tabular-nums;
}

.zwu-progress-track {
	position: relative;
	height: 10px;
	overflow: hidden;
	border-radius: 999px;
	background: color-mix(in srgb, var(--zwu-brand) 12%, var(--zwu-bg));
}

.zwu-progress-fill {
	position: relative;
	height: 100%;
	width: 0;
	overflow: hidden;
	border-radius: inherit;
	background: linear-gradient(90deg, var(--zwu-brand), color-mix(in srgb, var(--zwu-brand) 70%, #62c6ff));
	transition: width .45s ease;
}

.zwu-progress-fill::after {
	content: "";
	position: absolute;
	inset: 0;
	background: linear-gradient(100deg, transparent 20%, rgba(255, 255, 255, .35) 50%, transparent 80%);
	transform: translateX(-100%);
	animation: zwu-progress-shimmer 1.8s linear infinite;
}

.zwu-progress-verify .zwu-progress-fill::after,
.zwu-progress-flash .zwu-progress-fill::after { animation: none; opacity: 0; }

@keyframes zwu-progress-shimmer { to { transform: translateX(100%); } }

.zwu-progress-meta {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
	margin-top: 14px;
}

.zwu-progress-meta-item {
	min-width: 0;
	padding: 10px 10px 9px;
	border: 1px solid var(--zwu-line);
	border-radius: 9px;
	background: var(--zwu-bg);
}

.zwu-progress-meta-label {
	margin-bottom: 2px;
	color: var(--zwu-text-faint);
	font-size: 11px;
	font-weight: 700;
}

.zwu-progress-meta-value {
	color: var(--zwu-text);
	font-size: 12.5px;
	font-weight: 800;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.zwu-progress-meta-value.zwu-accent { color: var(--zwu-brand); }

.zwu-progress-steps {
	display: flex;
	align-items: flex-start;
	margin: 18px 0 0;
	padding: 0;
	list-style: none;
}

.zwu-progress-step {
	position: relative;
	flex: 1;
	min-width: 0;
	color: var(--zwu-text-faint);
	font-size: 11.5px;
	font-weight: 700;
	text-align: center;
}

.zwu-progress-step::before {
	content: "";
	position: absolute;
	top: 11px;
	left: -50%;
	width: 100%;
	height: 2px;
	background: var(--zwu-line);
	z-index: 0;
}

.zwu-progress-step:first-child::before { display: none; }
.zwu-progress-step.done::before,
.zwu-progress-step.active::before { background: var(--zwu-brand); }

.zwu-progress-step-dot {
	position: relative;
	z-index: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	margin-bottom: 6px;
	border: 2px solid var(--zwu-line);
	border-radius: 50%;
	background: var(--zwu-card);
	color: var(--zwu-text-faint);
	font-size: 11px;
	font-weight: 800;
}

.zwu-progress-step-label { display: block; }
.zwu-progress-step.done { color: var(--zwu-success); }
.zwu-progress-step.done .zwu-progress-step-dot {
	border-color: var(--zwu-success-border);
	background: var(--zwu-success-soft);
	color: var(--zwu-success);
}
.zwu-progress-step.done .zwu-progress-step-dot span { display: none; }
.zwu-progress-step.done .zwu-progress-step-dot::before { content: "✓"; }
.zwu-progress-step.active { color: var(--zwu-brand); }
.zwu-progress-step.active .zwu-progress-step-dot {
	border-color: var(--zwu-brand);
	background: var(--zwu-brand);
	color: #fff;
	box-shadow: 0 0 0 4px color-mix(in srgb, var(--zwu-brand) 14%, transparent);
}
.zwu-progress-step.active .zwu-progress-step-dot span { display: none; }
.zwu-progress-step.active .zwu-progress-step-dot::before {
	content: "";
	width: 8px;
	height: 8px;
	border-radius: 50%;
	background: #fff;
	animation: zwu-progress-pulse 1.4s ease-in-out infinite;
}
@keyframes zwu-progress-pulse {
	0%, 100% { opacity: 1; transform: scale(1); }
	50% { opacity: .45; transform: scale(.82); }
}

.zwu-progress-note {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	margin-top: 16px;
	padding: 10px 12px;
	border: 1px solid var(--zwu-brand-border);
	border-radius: 9px;
	background: var(--zwu-brand-soft);
	color: var(--zwu-text-soft);
	font-size: 12px;
	line-height: 1.5;
}

.zwu-progress-note svg {
	display: block;
	width: 15px;
	height: 15px;
	flex-shrink: 0;
	margin-top: 1px;
	color: var(--zwu-brand);
}

/* 下载通道、重试与镜像回退 */
.zwu-progress-card.zwu-progress-retry { border-color: var(--zwu-warn-border); }
.zwu-progress-card.zwu-progress-retry::before { background: linear-gradient(90deg, var(--zwu-warn), color-mix(in srgb, var(--zwu-warn) 55%, #ffd98a)); }
.zwu-progress-card.zwu-progress-retry .zwu-progress-percent { color: var(--zwu-warn); }
.zwu-progress-card.zwu-progress-retry .zwu-progress-track { background: color-mix(in srgb, var(--zwu-warn) 16%, var(--zwu-bg)); }
.zwu-progress-card.zwu-progress-retry .zwu-progress-fill { background: linear-gradient(90deg, var(--zwu-warn), color-mix(in srgb, var(--zwu-warn) 60%, #ffd98a)); }
.zwu-progress-card.zwu-progress-retry .zwu-progress-meta-value.zwu-accent { color: var(--zwu-warn); }
.zwu-progress-card.zwu-progress-retry .zwu-progress-step.active { color: var(--zwu-warn); }
.zwu-progress-card.zwu-progress-retry .zwu-progress-step.active .zwu-progress-step-dot { border-color: var(--zwu-warn); background: var(--zwu-warn); box-shadow: 0 0 0 4px color-mix(in srgb, var(--zwu-warn) 16%, transparent); }
.zwu-progress-card.zwu-progress-failed { border-color: var(--zwu-danger-border); }
.zwu-progress-card.zwu-progress-failed::before { background: linear-gradient(90deg, var(--zwu-danger), color-mix(in srgb, var(--zwu-danger) 55%, #ff9d9d)); }
.zwu-progress-card.zwu-progress-failed .zwu-progress-percent { color: var(--zwu-danger); }
.zwu-progress-card.zwu-progress-failed .zwu-progress-track { display: none; }
.zwu-progress-card.zwu-progress-failed .zwu-progress-meta-value.zwu-accent { color: var(--zwu-danger); }
.zwu-progress-percent.zwu-progress-word { font-size: 28px; letter-spacing: -.03em; }
.zwu-progress-percent.zwu-progress-word small { margin-left: 5px; font-size: 12px; font-weight: 750; letter-spacing: 0; }
.zwu-card-icon.zwu-tone-warn { border-color: var(--zwu-warn-border); background: var(--zwu-warn-soft); color: var(--zwu-warn); }
.zwu-card-icon.zwu-tone-danger { border-color: var(--zwu-danger-border); background: var(--zwu-danger-soft); color: var(--zwu-danger); }
.zwu-progress-note.zwu-note-warn { border-color: var(--zwu-warn-border); background: var(--zwu-warn-soft); }
.zwu-progress-note.zwu-note-warn svg { color: var(--zwu-warn); }
.zwu-progress-note.zwu-note-danger { border-color: var(--zwu-danger-border); background: var(--zwu-danger-soft); }
.zwu-progress-note.zwu-note-danger svg { color: var(--zwu-danger); }
.zwu-progress-step.error { color: var(--zwu-danger); }
.zwu-progress-step.error .zwu-progress-step-dot { border-color: var(--zwu-danger); background: var(--zwu-danger); color: #fff; }
.zwu-progress-step.error .zwu-progress-step-dot span { display: none; }
.zwu-progress-step.error .zwu-progress-step-dot::before { content: "×"; }

.zwu-channel-box {
	margin-top: 14px;
	overflow: hidden;
	border: 1px solid var(--zwu-line);
	border-radius: 11px;
	background: color-mix(in srgb, var(--zwu-card) 60%, var(--zwu-bg));
}
.zwu-channel-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 10px 12px 8px;
	color: var(--zwu-text-faint);
	font-size: 11.5px;
	font-weight: 750;
}
.zwu-channel-mode { font-weight: 650; }
.zwu-channel-list { margin: 0; padding: 0 12px 4px; list-style: none; }
.zwu-channel-item {
	display: flex;
	align-items: center;
	gap: 9px;
	padding: 8px 0;
	border-top: 1px solid var(--zwu-line);
}
.zwu-channel-item:first-child { border-top: 0; }
.zwu-channel-idx {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 20px;
	height: 20px;
	flex-shrink: 0;
	border: 1px solid var(--zwu-line);
	border-radius: 50%;
	background: var(--zwu-card);
	color: var(--zwu-text-faint);
	font-size: 11px;
	font-weight: 800;
}
.zwu-channel-main { flex: 1; min-width: 0; }
.zwu-channel-name { color: var(--zwu-text); font-size: 12.5px; font-weight: 750; line-height: 1.35; }
.zwu-channel-host { color: var(--zwu-text-faint); font-size: 11px; line-height: 1.35; overflow-wrap: anywhere; }
.zwu-channel-state {
	flex-shrink: 0;
	padding: 3px 8px;
	border: 1px solid var(--zwu-line);
	border-radius: 999px;
	background: var(--zwu-card);
	color: var(--zwu-text-faint);
	font-size: 10.5px;
	font-weight: 750;
	white-space: nowrap;
}
.zwu-channel-item.zwu-channel-active .zwu-channel-idx { border-color: var(--zwu-brand-border); background: var(--zwu-brand-soft); color: var(--zwu-brand); }
.zwu-channel-item.zwu-channel-active .zwu-channel-state { border-color: var(--zwu-brand-border); background: var(--zwu-brand-soft); color: var(--zwu-brand); }
.zwu-channel-item.zwu-channel-success .zwu-channel-idx { border-color: var(--zwu-success-border); background: var(--zwu-success-soft); color: var(--zwu-success); }
.zwu-channel-item.zwu-channel-success .zwu-channel-state { border-color: var(--zwu-success-border); background: var(--zwu-success-soft); color: var(--zwu-success); }
.zwu-channel-item.zwu-channel-fail .zwu-channel-idx { border-color: var(--zwu-danger-border); background: var(--zwu-danger-soft); color: var(--zwu-danger); }
.zwu-channel-item.zwu-channel-fail .zwu-channel-state { border-color: var(--zwu-danger-border); background: var(--zwu-danger-soft); color: var(--zwu-danger); }
.zwu-channel-item.zwu-channel-warn .zwu-channel-idx { border-color: var(--zwu-warn-border); background: var(--zwu-warn-soft); color: var(--zwu-warn); }
.zwu-channel-item.zwu-channel-warn .zwu-channel-state { border-color: var(--zwu-warn-border); background: var(--zwu-warn-soft); color: var(--zwu-warn); }
.zwu-channel-item.zwu-channel-standby { opacity: .58; }
.zwu-checksum-row {
	display: flex;
	align-items: flex-start;
	gap: 8px;
	padding: 9px 12px;
	border-top: 1px solid var(--zwu-line);
	background: color-mix(in srgb, var(--zwu-success-soft) 55%, var(--zwu-card));
	color: var(--zwu-text-soft);
	font-size: 11.5px;
	line-height: 1.45;
}
.zwu-checksum-row svg { display: block; width: 14px; height: 14px; flex-shrink: 0; margin-top: 1px; color: var(--zwu-success); }
.zwu-checksum-row strong { color: var(--zwu-success); font-weight: 750; }
.zwu-progress-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.zwu-progress-actions .zwu-btn { flex: 1 1 140px; }
.zwu-hidden { display: none !important; }

/* 下载源与容错设置 */
.zwu-setting-row {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 14px;
	padding: 13px 0;
	border-top: 1px solid var(--zwu-line);
}
.zwu-setting-row:first-child { border-top: 0; padding-top: 0; }
.zwu-setting-main { flex: 1; min-width: 0; }
.zwu-setting-name { color: var(--zwu-text); font-size: 13.5px; font-weight: 750; }
.zwu-setting-desc { margin-top: 3px; color: var(--zwu-text-faint); font-size: 11.5px; line-height: 1.5; }
.zwu-wrap .zwu-switch {
	position: relative;
	appearance: none;
	flex-shrink: 0;
	width: 42px;
	height: 24px;
	margin: 1px 0 0;
	padding: 0;
	border: 1px solid var(--zwu-card-border);
	border-radius: 999px;
	background: var(--zwu-bg);
	cursor: pointer;
	box-shadow: none;
	transition: background .18s ease, border-color .18s ease;
}
.zwu-wrap .zwu-switch::after {
	content: "";
	position: absolute;
	top: 2px;
	left: 2px;
	width: 18px;
	height: 18px;
	border-radius: 50%;
	background: #fff;
	box-shadow: 0 1px 4px rgba(0, 0, 0, .2);
	transition: transform .18s ease;
}
.zwu-wrap .zwu-switch.zwu-on { border-color: var(--zwu-brand); background: var(--zwu-brand); }
.zwu-wrap .zwu-switch.zwu-on::after { transform: translateX(18px); }
.zwu-wrap .zwu-switch.zwu-small { width: 34px; height: 20px; }
.zwu-wrap .zwu-switch.zwu-small::after { width: 14px; height: 14px; }
.zwu-wrap .zwu-switch.zwu-small.zwu-on::after { transform: translateX(14px); }
.zwu-wrap .zwu-switch:disabled { opacity: .65; cursor: default; }
.zwu-wrap .zwu-select {
	width: 100%;
	height: 40px;
	margin: 0;
	padding: 0 34px 0 12px;
	border: 1px solid var(--zwu-card-border);
	border-radius: 10px;
	background: var(--zwu-bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7a8f' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E") no-repeat right 12px center;
	color: var(--zwu-text);
	font-family: inherit;
	font-size: 13px;
	font-weight: 650;
	outline: none;
	box-shadow: none;
}
.zwu-subhead {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 10px;
	margin: 4px 0 8px;
	color: var(--zwu-text);
	font-size: 12.5px;
	font-weight: 800;
}
.zwu-subhead small { color: var(--zwu-text-faint); font-size: 11px; font-weight: 650; }
.zwu-mirror-list { display: flex; flex-direction: column; gap: 8px; }
.zwu-mirror-item {
	display: flex;
	align-items: center;
	gap: 7px;
	padding: 8px;
	border: 1px solid var(--zwu-line);
	border-radius: 10px;
	background: var(--zwu-bg);
}
.zwu-mirror-item.zwu-default { border-style: dashed; }
.zwu-drag { width: 16px; flex-shrink: 0; color: var(--zwu-text-faint); font-size: 15px; line-height: 1; text-align: center; user-select: none; cursor: grab; touch-action: none; }
.zwu-mirror-item.zwu-dragging { opacity: .65; border-color: var(--zwu-brand); }
.zwu-mirror-info { flex: 1; min-width: 0; }
.zwu-mirror-tag { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; color: var(--zwu-text-faint); font-size: 10.5px; font-weight: 750; }
.zwu-mirror-official { padding: 1px 5px; border: 1px solid var(--zwu-brand-border); border-radius: 4px; background: var(--zwu-brand-soft); color: var(--zwu-brand); }
.zwu-wrap .zwu-mirror-url {
	width: 100%;
	height: 28px;
	margin: 0;
	padding: 0 7px;
	border: 1px solid transparent;
	border-radius: 6px;
	background: transparent;
	color: var(--zwu-text-soft);
	font-family: inherit;
	font-size: 11.5px;
	font-weight: 650;
	outline: none;
	box-shadow: none;
}
.zwu-wrap .zwu-mirror-url:focus { border-color: var(--zwu-brand-border); background: var(--zwu-card); }
.zwu-wrap .zwu-mirror-item.zwu-default .zwu-mirror-url { padding-left: 0; }
.zwu-wrap .zwu-icon-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	flex-shrink: 0;
	padding: 0;
	border: 0;
	border-radius: 7px;
	background: transparent;
	color: var(--zwu-text-faint);
	font-size: 17px;
	line-height: 1;
	cursor: pointer;
	box-shadow: none;
}
.zwu-wrap .zwu-icon-btn:hover { background: var(--zwu-danger-soft); color: var(--zwu-danger); }
.zwu-wrap .zwu-add-mirror {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	width: 100%;
	min-height: 36px;
	margin-top: 8px;
	padding: 0 10px;
	border: 1px dashed var(--zwu-brand-border);
	border-radius: 10px;
	background: transparent;
	color: var(--zwu-brand);
	font-family: inherit;
	font-size: 12px;
	font-weight: 750;
	cursor: pointer;
	box-shadow: none;
}
.zwu-wrap .zwu-add-mirror:hover { background: var(--zwu-brand-soft); }
.zwu-radio-list { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; }
.zwu-radio-card {
	display: flex;
	align-items: flex-start;
	gap: 9px;
	padding: 10px 11px;
	border: 1px solid var(--zwu-line);
	border-radius: 10px;
	background: var(--zwu-bg);
	cursor: pointer;
}
.zwu-radio-card.zwu-selected { border-color: var(--zwu-brand-border); background: var(--zwu-brand-soft); }
.zwu-radio-dot {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 16px;
	height: 16px;
	flex-shrink: 0;
	margin-top: 1px;
	border: 1.5px solid var(--zwu-card-border);
	border-radius: 50%;
	background: var(--zwu-card);
}
.zwu-radio-card.zwu-selected .zwu-radio-dot { border-color: var(--zwu-brand); }
.zwu-radio-card.zwu-selected .zwu-radio-dot::after { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--zwu-brand); }
.zwu-radio-main { flex: 1; min-width: 0; }
.zwu-radio-name { color: var(--zwu-text); font-size: 12.5px; font-weight: 750; }
.zwu-radio-desc { margin-top: 2px; color: var(--zwu-text-faint); font-size: 11px; line-height: 1.45; }
.zwu-fault-grid { margin-top: 4px; }
.zwu-fault-columns {
	display: grid;
	grid-template-columns: minmax(0, 1.08fr) minmax(0, .92fr);
	gap: 20px;
	align-items: start;
	margin-top: 14px;
}
.zwu-fault-col { min-width: 0; }
.zwu-fault-col .zwu-subhead { margin-top: 0; }

.zwu-log-box {
	max-height: 260px;
	margin: 0;
	padding: 12px 14px;
	overflow: auto;
	border: 1px solid var(--zwu-card-border);
	border-radius: 10px;
	background: var(--zwu-code-bg);
	color: var(--zwu-code-text);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
	font-size: 11.5px;
	line-height: 1.65;
	white-space: pre-wrap;
	word-break: break-word;
}

.zwu-log-box.zwu-log-empty { color: #74849a; }

.zwu-tip {
	display: flex;
	align-items: flex-start;
	gap: 10px;
	padding: 12px 14px;
	border: 1px solid var(--zwu-warn-border);
	border-radius: 10px;
	background: var(--zwu-warn-soft);
	color: var(--zwu-text-soft);
	font-size: 12px;
}

.zwu-tip-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 18px;
	height: 18px;
	flex-shrink: 0;
	margin-top: 1px;
	border-radius: 50%;
	background: var(--zwu-warn-soft);
	color: var(--zwu-warn);
	font-size: 12px;
	font-weight: 800;
}

.zwu-tip strong { color: var(--zwu-warn); font-weight: 750; }

/* 标签页导航 */
.zwu-tabs {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 6px;
	margin: 0 0 16px;
	padding: 6px;
	border: 1px solid var(--zwu-card-border);
	border-radius: 14px;
	background: var(--zwu-card);
	box-shadow: var(--zwu-shadow);
}

.zwu-tab {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 7px;
	min-height: 44px;
	padding: 8px 10px;
	border: 1px solid transparent;
	border-radius: 10px;
	background: transparent;
	color: var(--zwu-text-soft);
	font-family: inherit;
	font-size: 13px;
	font-weight: 750;
	line-height: 1.2;
	white-space: nowrap;
	cursor: pointer;
	transition: background .18s ease, color .18s ease, border-color .18s ease;
}

.zwu-tab:hover { background: color-mix(in srgb, var(--zwu-brand-soft) 55%, transparent); color: var(--zwu-text); }
.zwu-tab.zwu-active { border-color: var(--zwu-brand-border); background: var(--zwu-brand-soft); color: var(--zwu-brand); }
.zwu-tab:focus-visible { outline: 2px solid var(--zwu-brand); outline-offset: 2px; }
.zwu-tab-icon { display: inline-flex; width: 16px; height: 16px; flex-shrink: 0; }
.zwu-tab-icon svg { display: block; width: 100%; height: 100%; }

.zwu-tab-dot {
	display: none;
	width: 6px;
	height: 6px;
	flex-shrink: 0;
	margin-left: 1px;
	border-radius: 50%;
}
.zwu-tab-dot.zwu-tab-dot-ok { display: inline-block; background: var(--zwu-success); box-shadow: 0 0 0 3px color-mix(in srgb, var(--zwu-success) 16%, transparent); }
.zwu-tab-dot.zwu-tab-dot-busy { display: inline-block; background: var(--zwu-brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--zwu-brand) 18%, transparent); animation: zwu-tab-dot-pulse 1.4s ease-in-out infinite; }
.zwu-tab-dot.zwu-tab-dot-error { display: inline-block; background: var(--zwu-danger); box-shadow: 0 0 0 3px color-mix(in srgb, var(--zwu-danger) 16%, transparent); }

@keyframes zwu-tab-dot-pulse {
	0%, 100% { opacity: 1; transform: scale(1); }
	50% { opacity: .45; transform: scale(.8); }
}

.zwu-tab-dirty {
	display: none;
	width: 6px;
	height: 6px;
	flex-shrink: 0;
	margin-left: 1px;
	border-radius: 50%;
	background: var(--zwu-warn);
	box-shadow: 0 0 0 3px color-mix(in srgb, var(--zwu-warn) 15%, transparent);
}
.zwu-tab.zwu-dirty .zwu-tab-dirty { display: inline-block; }

.zwu-tab-panel { animation: zwu-tab-panel-in .18s ease; }
@keyframes zwu-tab-panel-in {
	from { opacity: 0; transform: translateY(4px); }
	to { opacity: 1; transform: none; }
}

.zwu-confirm-target {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 4px 8px;
	margin: 0 0 10px;
	color: var(--zwu-text);
	font-size: 12.5px;
	font-weight: 650;
}

.zwu-confirm-target strong {
	color: var(--zwu-warn);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
	font-size: 12px;
	font-weight: 800;
	overflow-wrap: anywhere;
}
.zwu-confirm-target > span { color: var(--zwu-text-soft); font-size: 11.5px; font-weight: 600; }
.zwu-confirm-box.zwu-confirm-reset .zwu-confirm-target strong { color: var(--zwu-danger); }

.zwu-config-note {
	display: flex;
	align-items: flex-start;
	gap: 9px;
	margin-top: 14px;
	padding: 11px 12px;
	border: 1px solid var(--zwu-brand-border);
	border-radius: 10px;
	background: color-mix(in srgb, var(--zwu-brand-soft) 55%, var(--zwu-card));
	color: var(--zwu-text-soft);
	font-size: 11.5px;
	line-height: 1.55;
}

.zwu-config-note-icon { display: inline-flex; width: 15px; height: 15px; flex-shrink: 0; margin-top: 2px; color: var(--zwu-brand); }
.zwu-config-note-icon svg { display: block; width: 100%; height: 100%; }
.zwu-config-note code {
	padding: 1px 5px;
	border-radius: 5px;
	background: color-mix(in srgb, var(--zwu-brand-soft) 72%, var(--zwu-bg));
	color: var(--zwu-brand);
	font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
	font-size: 10.5px;
}

@media (max-width: 640px) {
	.zwu-page-head { flex-direction: column; align-items: flex-start; gap: 10px; margin-bottom: 14px; }
	.zwu-page-title { font-size: 22px; }
	.zwu-subtitle { font-size: 12.5px; }
	.zwu-badge { margin-top: 0; padding: 6px 10px; font-size: 12px; }
	.zwu-tabs { gap: 4px; margin-bottom: 12px; padding: 5px; border-radius: 12px; }
	.zwu-tab { min-height: 40px; gap: 2px; padding: 7px 2px; border-radius: 8px; font-size: 12px; }
	.zwu-tab-icon { width: 12px; height: 12px; }
	.zwu-tab-dot, .zwu-tab-dirty { width: 5px; height: 5px; margin-left: 0; }
	.zwu-card { border-radius: 12px; margin-bottom: 12px; }
	.zwu-card-head { gap: 10px; padding: 14px 14px 12px; }
	.zwu-card-body { padding: 0 14px 16px; }
	.zwu-progress-body { padding: 0 14px 16px; }
	.zwu-progress-percent { font-size: 33px; }
	.zwu-progress-meta { gap: 6px; }
	.zwu-progress-meta-item { padding: 9px 8px; }
	.zwu-progress-meta-value { font-size: 11.5px; }
	.zwu-mirror-item { gap: 5px; padding: 7px; }
	.zwu-wrap .zwu-mirror-url { font-size: 11px; }
	.zwu-channel-head { padding: 9px 10px 7px; }
	.zwu-channel-list { padding: 0 10px 4px; }
	.zwu-checksum-row { padding: 8px 10px; }
	.zwu-divider { margin: 0 14px 14px; }
	.zwu-card-title { font-size: 15.5px; }
	.zwu-en { display: none; }
	.zwu-card-sub { font-size: 12px; }
	.zwu-form-grid { grid-template-columns: 1fr; gap: 12px; }
	.zwu-fault-columns { grid-template-columns: 1fr; gap: 16px; margin-top: 12px; }
	.zwu-info-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
	.zwu-info-item { padding: 9px 9px; border-radius: 9px; }
	.zwu-info-label { margin-bottom: 3px; font-size: 11px; }
	.zwu-info-value { font-size: 11.5px; line-height: 1.45; }
	.zwu-info-value.zwu-mono { font-size: 10.5px; }
	.zwu-info-value.zwu-mono .zwu-time-strong { font-size: 12px; }
	.zwu-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
	.zwu-actions .zwu-btn { width: 100%; }
	.zwu-actions .zwu-btn-ghost { grid-column: 1 / -1; }
	.zwu-form-actions .zwu-btn { flex: 1 1 auto; }
	.zwu-confirm-target { font-size: 12px; }
	.zwu-config-note { padding: 10px; font-size: 11px; }
}

@media (max-width: 360px) {
	.zwu-tab { font-size: 11px; }
	.zwu-tab-icon { display: none; }
}
`;

function errorText(code) {
	if (!code) return '';
	return errors[code] || String(code);
}

function formatSize(bytes) {
	const n = Number(bytes);
	if (!n || n <= 0) return '';
	return (n / 1048576).toFixed(1) + ' MB';
}

function formatBytes(bytes) {
	const n = Number(bytes);
	if (!isFinite(n) || n < 0) return '0.0 MB';
	return (n / 1048576).toFixed(1) + ' MB';
}

function formatSpeed(bytes) {
	const n = Number(bytes);
	if (!isFinite(n) || n <= 0) return '—';
	if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB/s';
	if (n >= 1024) return Math.round(n / 1024) + ' KB/s';
	return Math.round(n) + ' B/s';
}

function formatEta(seconds) {
	const n = Number(seconds);
	if (!isFinite(n) || n <= 0) return '—';
	if (n < 60) return '约 ' + Math.round(n) + ' 秒';
	const m = Math.floor(n / 60);
	const sec = Math.round(n % 60);
	return '约 ' + m + ' 分' + (sec ? ' ' + sec + ' 秒' : '');
}

function splitTagTime(tag) {
	const text = String(tag || '');
	const m = text.match(/^(.*?)(\d{6}-\d{4})$/);
	if (!m) return { prefix: '', time: text };
	return { prefix: m[1], time: m[2] };
}

function readableTagTime(ts) {
	const m = String(ts || '').match(/^(\d{2})(\d{2})(\d{2})-(\d{2})(\d{2})$/);
	if (!m) return '';
	return '20' + m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
}

function parseMirrorLines(text) {
	const out = [];
	String(text || '').split(/\r?\n/).forEach(function(line) {
		const entry = line.trim();
		if (!entry) return;
		const pos = entry.indexOf('|');
		let enabled = true;
		let url = entry;
		if (pos >= 0) {
			enabled = entry.slice(0, pos) !== '0';
			url = entry.slice(pos + 1).trim();
		}
		if (url) out.push({ enabled: enabled, url: url });
	});
	return out;
}

function enabledMirrorUrls(text) {
	return parseMirrorLines(text).filter(function(x) { return x.enabled; }).map(function(x) { return x.url; });
}

function urlHost(url) {
	const m = String(url || '').match(/^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/]+)/);
	return m ? m[1] : String(url || '');
}

return view.extend({
	load: function() {
		return Promise.all([ callStatus(), callConfig() ]);
	},

	render: function(data) {
		let st = (data && data[0]) || {};
		let cfg = (data && data[1]) || {};
		let confirmOpen = false;
		let lastKeepConfig = '1';
		let checkPending = false;
		let upgradePending = false;

		const repoInput = E('input', {
			'id': 'zwu-repo',
			'class': 'zwu-input',
			'type': 'text',
			'placeholder': 'owner/repo',
			'spellcheck': 'false',
			'autocomplete': 'off'
		});
		const apiInput = E('input', {
			'id': 'zwu-api',
			'class': 'zwu-input',
			'type': 'text',
			'placeholder': 'https://api.github.com',
			'spellcheck': 'false',
			'autocomplete': 'off'
		});
		const downloadInput = E('input', {
			'id': 'zwu-dl',
			'class': 'zwu-input',
			'type': 'text',
			'placeholder': 'https://github.com',
			'spellcheck': 'false',
			'autocomplete': 'off'
		});
		const tokenInput = E('input', {
			'id': 'zwu-github-token',
			'class': 'zwu-input',
			'type': 'password',
			'placeholder': 'github_pat_...',
			'spellcheck': 'false',
			'autocomplete': 'new-password'
		});
		const tokenStatus = E('span', { 'class': 'zwu-save-hint' });
		const cfgMsg = E('p', { 'class': 'zwu-hint', 'role': 'status', 'aria-live': 'polite' });
		const tokenClearBtn = button('zwu-btn zwu-btn-ghost zwu-token-clear', '清除 Token', null, function() { doSaveConfig(true); });
		const saveCfgBtn = button('zwu-btn zwu-btn-primary', '保存仓库设置', iconSave, function() { doSaveConfig(); });

		const autoRetrySwitch = E('button', {
			'class': 'zwu-switch zwu-on',
			'type': 'button',
			'role': 'switch',
			'aria-checked': 'true',
			'aria-label': '自动重试与镜像回退'
		});
		autoRetrySwitch.addEventListener('click', function() {
			const on = autoRetrySwitch.classList.toggle('zwu-on');
			autoRetrySwitch.setAttribute('aria-checked', String(on));
		});
		const retrySelect = E('select', { 'id': 'zwu-retry-count', 'class': 'zwu-select' }, [
			E('option', { 'value': '1' }, [ '1 次' ]),
			E('option', { 'value': '2' }, [ '2 次' ]),
			E('option', { 'value': '3' }, [ '3 次' ]),
			E('option', { 'value': '4' }, [ '4 次' ]),
			E('option', { 'value': '5' }, [ '5 次' ])
		]);
		const timeoutSelect = E('select', { 'id': 'zwu-connect-timeout', 'class': 'zwu-select' }, [
			E('option', { 'value': '8' }, [ '8 秒' ]),
			E('option', { 'value': '15' }, [ '15 秒' ]),
			E('option', { 'value': '30' }, [ '30 秒' ])
		]);
		const checksumOfficialCard = E('div', {
			'class': 'zwu-radio-card zwu-selected',
			'role': 'radio',
			'aria-checked': 'true',
			'tabindex': '0',
			'data-mode': 'official'
		}, [
			E('span', { 'class': 'zwu-radio-dot' }),
			E('div', { 'class': 'zwu-radio-main' }, [
				E('div', { 'class': 'zwu-radio-name' }, [ 'GitHub 官方（推荐）' ]),
				E('div', { 'class': 'zwu-radio-desc' }, [ '优先从 api.github.com 的 Release digest 获取；失败时直连下载 sha256sums.txt。' ])
			])
		]);
		const checksumFollowCard = E('div', {
			'class': 'zwu-radio-card',
			'role': 'radio',
			'aria-checked': 'false',
			'tabindex': '0',
			'data-mode': 'follow'
		}, [
			E('span', { 'class': 'zwu-radio-dot' }),
			E('div', { 'class': 'zwu-radio-main' }, [
				E('div', { 'class': 'zwu-radio-name' }, [ '跟随当前下载源' ]),
				E('div', { 'class': 'zwu-radio-desc' }, [ '镜像站连通性更好，但校验值与固件来自同一通道，安全性较低。' ])
			])
		]);
		const checksumCards = [ checksumOfficialCard, checksumFollowCard ];
		checksumCards.forEach(function(item) {
			item.addEventListener('click', function() { setChecksumMode(item.getAttribute('data-mode')); });
			item.addEventListener('keydown', function(ev) {
				if (ev.key === 'Enter' || ev.key === ' ') {
					ev.preventDefault();
					item.click();
				}
			});
		});
		const mirrorRows = E('div', { 'class': 'zwu-mirror-list' });
		const addMirrorBtn = E('button', { 'class': 'zwu-add-mirror', 'type': 'button' }, [ '＋ 添加加速镜像' ]);
		const faultMsg = E('p', { 'class': 'zwu-hint', 'role': 'status', 'aria-live': 'polite' });
		const saveFaultBtn = button('zwu-btn zwu-btn-primary', '保存并应用', iconSave, function() { doSaveConfig(); });
		const resetFaultBtn = button('zwu-btn zwu-btn-ghost', '恢复默认', null, function() {
			applyFaultDefaults();
			setFaultMessage('已恢复默认设置，点击“保存并应用”生效。', false);
		});

		const topBadge = E('div', { 'class': 'zwu-badge' });
		const topBadgeDot = E('span', { 'class': 'zwu-badge-dot' });
		const topBadgeLabel = E('span', {}, [ '未检查' ]);
		topBadge.appendChild(topBadgeDot);
		topBadge.appendChild(topBadgeLabel);

		const banner = E('div', { 'class': 'zwu-banner zwu-tone-neutral', 'role': 'status', 'aria-live': 'polite' });
		const bannerIcon = E('span', { 'class': 'zwu-banner-icon', 'aria-hidden': 'true' }, [ '·' ]);
		const bannerTitle = E('strong', { 'class': 'zwu-banner-title' });
		const bannerSub = E('span', { 'class': 'zwu-banner-sub' });
		banner.appendChild(bannerIcon);
		banner.appendChild(E('div', {}, [ bannerTitle, bannerSub ]));

		const deviceEl = E('div', { 'class': 'zwu-info-value' }, [ '-' ]);
		const currentEl = E('div', { 'class': 'zwu-info-value zwu-mono' }, [ '-' ]);
		const latestEl = E('div', { 'class': 'zwu-info-value zwu-mono' }, [ '-' ]);
		const latestTimeEl = E('div', { 'class': 'zwu-info-value zwu-mono' }, [ '-' ]);
		const repoEl = E('div', { 'class': 'zwu-info-value zwu-mono' }, [ '-' ]);
		const checkedEl = E('div', { 'class': 'zwu-info-value zwu-mono' }, [ '-' ]);
		const assetEl = E('div', { 'class': 'zwu-info-value zwu-mono' }, [ '-' ]);
		const currentDescEl = E('div', { 'class': 'zwu-info-value' }, [ '-' ]);

		const checkBtn = button('zwu-btn zwu-btn-primary', '检查更新', iconCheck, function() { doCheck(); });
		const confirmTarget = E('div', { 'class': 'zwu-confirm-target' });
		const confirmText = E('p', {});
		const confirmKeep = E('input', {
			'id': 'zwu-keep-config',
			'class': 'zwu-keep-check',
			'type': 'checkbox'
		});
		confirmKeep.checked = true;
		const confirmKeepDesc = E('span', { 'class': 'zwu-keep-desc' });
		confirmKeep.addEventListener('change', function() { updateConfirm(); });
		const confirmKeepOption = E('label', { 'class': 'zwu-keep-option', 'for': 'zwu-keep-config' }, [
			confirmKeep,
			E('span', { 'class': 'zwu-keep-text' }, [
				E('span', { 'class': 'zwu-keep-title' }, [ '保留配置更新' ]),
				confirmKeepDesc
			])
		]);
		const upgradeBtn = button('zwu-btn zwu-btn-danger', '下载并刷入', iconDownload, function() {
			if (confirmOpen || checkPending || upgradePending) return;
			if (st.state !== 'available' || !st.tag) return;
			confirmOpen = true;
			confirmKeep.checked = true;
			updateConfirm();
			syncActions();
			try { cancelBtn.focus({ preventScroll: true }); } catch (e) { cancelBtn.focus(); }
			try { confirmBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
		});
		const releaseLink = button('zwu-btn zwu-btn-ghost', '查看 Release', iconExternal, function() {
			if (releaseLink.disabled) return;
			const releaseUrl = st.url && /^https?:\/\//.test(st.url) ? st.url : '';
			if (releaseUrl) window.open(releaseUrl, '_blank', 'noopener,noreferrer');
		});
		const statusActions = E('div', { 'class': 'zwu-actions' }, [ checkBtn, upgradeBtn, releaseLink ]);
		const lockHintIcon = E('span', { 'class': 'zwu-lock-icon', 'aria-hidden': 'true' });
		lockHintIcon.innerHTML = iconLock;
		const lockHintText = E('span', {});
		const lockHint = E('div', { 'class': 'zwu-lock-hint', 'role': 'status', 'aria-live': 'polite', 'hidden': 'hidden' }, [
			lockHintIcon,
			lockHintText
		]);

		const confirmBtn = button('zwu-btn zwu-btn-danger', '确认下载并刷入', null, function() { doUpgrade(); });
		const cancelBtn = button('zwu-btn zwu-btn-ghost', '取消', null, function() { closeConfirm(true); });
		const confirmBox = E('div', { 'class': 'zwu-confirm-box', 'style': 'display:none;' }, [
			confirmTarget,
			confirmKeepOption,
			confirmText,
			E('div', { 'class': 'zwu-actions zwu-actions-tight' }, [ confirmBtn, cancelBtn ])
		]);
		confirmBox.addEventListener('keydown', function(ev) {
			if (ev.key === 'Escape' && confirmOpen) {
				ev.preventDefault();
				closeConfirm(true);
			}
		});

		const progressIcon = E('div', { 'class': 'zwu-card-icon', 'aria-hidden': 'true' });
		progressIcon.innerHTML = iconDownload;
		const progressTitleLabel = E('span', {}, [ '正在下载固件' ]);
		const progressTitle = E('h2', { 'class': 'zwu-card-title' }, [
			progressTitleLabel,
			E('span', { 'class': 'zwu-en' }, [ 'Update Progress' ])
		]);
		const progressSub = E('p', { 'class': 'zwu-card-sub' }, [ '任务在后台运行，可离开本页；返回后会自动恢复最新进度。' ]);
		const progressPercent = E('div', { 'class': 'zwu-progress-percent' }, [ '0', E('small', {}, [ '%' ]) ]);
		const progressBytes = E('div', { 'class': 'zwu-progress-bytes' });
		const progressFill = E('div', { 'class': 'zwu-progress-fill' });
		const progressTrack = E('div', {
			'class': 'zwu-progress-track',
			'role': 'progressbar',
			'aria-valuemin': '0',
			'aria-valuemax': '100',
			'aria-valuenow': '0'
		}, [ progressFill ]);
		const progressDownloaded = E('div', { 'class': 'zwu-progress-meta-value' }, [ '-' ]);
		const progressSpeedLabel = E('div', { 'class': 'zwu-progress-meta-label' }, [ '下载速度' ]);
		const progressSpeed = E('div', { 'class': 'zwu-progress-meta-value zwu-accent' }, [ '-' ]);
		const progressEtaLabel = E('div', { 'class': 'zwu-progress-meta-label' }, [ '预计剩余' ]);
		const progressEta = E('div', { 'class': 'zwu-progress-meta-value' }, [ '-' ]);
		const progressNote = E('span', {}, [ '下载完成后会自动校验并继续刷入，无需保持页面打开；请勿在刷写完成前断电。' ]);
		const progressNoteIcon = E('span', { 'aria-hidden': 'true' });
		progressNoteIcon.innerHTML = iconInfo;
		const progressNoteBox = E('div', { 'class': 'zwu-progress-note' }, [ progressNoteIcon, progressNote ]);

		const channelList = E('ul', { 'class': 'zwu-channel-list' });
		const checksumText = E('span');
		const checksumIcon = E('span', { 'aria-hidden': 'true' });
		checksumIcon.innerHTML = iconShield;
		const checksumRow = E('div', { 'class': 'zwu-checksum-row' }, [ checksumIcon, checksumText ]);
		const channelBox = E('div', { 'class': 'zwu-channel-box' }, [
			E('div', { 'class': 'zwu-channel-head' }, [
				E('span', {}, [ '下载通道' ]),
				E('span', { 'class': 'zwu-channel-mode' }, [ '直连优先 · 自动回退' ])
			]),
			channelList,
			checksumRow
		]);

		const retryDownloadBtn = button('zwu-btn zwu-btn-primary', '重试下载', iconRetry, function() { doRetryDownload(); });
		const manualUploadBtn = button('zwu-btn zwu-btn-ghost', '手动上传固件', null, null);
		manualUploadBtn.setAttribute('href', '/cgi-bin/luci/admin/system/flash');
		const progressActions = E('div', { 'class': 'zwu-progress-actions zwu-hidden' }, [
			retryDownloadBtn,
			manualUploadBtn
		]);

		function progressMeta(labelEl, valueEl) {
			return E('div', { 'class': 'zwu-progress-meta-item' }, [ labelEl, valueEl ]);
		}

		function progressStep(label, num) {
			return E('li', { 'class': 'zwu-progress-step' }, [
				E('span', { 'class': 'zwu-progress-step-dot' }, [
					E('span', {}, [ String(num) ])
				]),
				E('span', { 'class': 'zwu-progress-step-label' }, [ label ])
			]);
		}

		const progressStepDownload = progressStep('下载固件', 1);
		const progressStepVerify = progressStep('校验镜像', 2);
		const progressStepFlash = progressStep('刷入并重启', 3);

		const progressCard = E('section', {
			'class': 'zwu-card zwu-progress-card',
			'style': 'display:none;'
		}, [
			E('div', { 'class': 'zwu-card-head' }, [
				progressIcon,
				E('div', { 'class': 'zwu-card-head-text' }, [
					progressTitle,
					progressSub
				])
			]),
			E('div', { 'class': 'zwu-divider' }),
			E('div', { 'class': 'zwu-progress-body' }, [
				E('div', { 'class': 'zwu-progress-topline' }, [ progressPercent, progressBytes ]),
				progressTrack,
				E('div', { 'class': 'zwu-progress-meta' }, [
					progressMeta(E('div', { 'class': 'zwu-progress-meta-label' }, [ '已下载' ]), progressDownloaded),
					progressMeta(progressSpeedLabel, progressSpeed),
					progressMeta(progressEtaLabel, progressEta)
				]),
				channelBox,
				E('ol', { 'class': 'zwu-progress-steps', 'aria-label': '升级步骤' }, [
					progressStepDownload,
					progressStepVerify,
					progressStepFlash
				]),
				progressNoteBox,
				progressActions
			])
		]);

		const logEl = E('pre', { 'class': 'zwu-log-box zwu-log-empty' }, [ '暂无运行日志。' ]);

		function button(classes, label, iconHtml, onclick) {
			const attrs = onclick
				? { 'class': classes, 'type': 'button', 'click': onclick }
				: { 'class': classes };
			const el = E(onclick ? 'button' : 'a', attrs);
			if (iconHtml) el.innerHTML = iconHtml;
			el.appendChild(document.createTextNode(label));
			return el;
		}

		function card(iconHtml, title, en, sub, body) {
			const icon = E('div', { 'class': 'zwu-card-icon', 'aria-hidden': 'true' });
			icon.innerHTML = iconHtml;
			const titleEl = E('h2', { 'class': 'zwu-card-title' }, [ title ]);
			if (en) titleEl.appendChild(E('span', { 'class': 'zwu-en' }, [ en ]));
			return E('section', { 'class': 'zwu-card' }, [
				E('div', { 'class': 'zwu-card-head' }, [
					icon,
					E('div', { 'class': 'zwu-card-head-text' }, [
						titleEl,
						E('p', { 'class': 'zwu-card-sub' }, [ sub ])
					])
				]),
				E('div', { 'class': 'zwu-divider' }),
				E('div', { 'class': 'zwu-card-body' }, body)
			]);
		}

		function field(label, badge, input, hint, full) {
			const labelEl = E('label', { 'class': 'zwu-field-label', 'for': input.id }, [ label ]);
			if (badge) {
				labelEl.appendChild(document.createTextNode(' '));
				labelEl.appendChild(E('span', { 'class': badge === '*' ? 'zwu-req' : 'zwu-opt' }, [ badge ]));
			}
			const nodes = [ labelEl, input ];
			if (hint) nodes.push(E('p', { 'class': 'zwu-field-hint' }, Array.isArray(hint) ? hint : [ hint ]));
			return E('div', { 'class': 'zwu-field' + (full ? ' zwu-full' : '') }, nodes);
		}

		function infoItem(label, valueEl, cls) {
			return E('div', { 'class': 'zwu-info-item' + (cls ? ' ' + cls : '') }, [
				E('div', { 'class': 'zwu-info-label' }, [ label ]),
				valueEl
			]);
		}

		function setBanner(tone, titleNodes, subText) {
			banner.className = 'zwu-banner zwu-tone-' + tone;
			bannerIcon.textContent = tone === 'success' ? '✓' : (tone === 'error' || tone === 'warn') ? '!' : tone === 'info' ? 'i' : '·';
			bannerTitle.textContent = '';
			(titleNodes || []).forEach(function(node) {
				if (typeof node === 'string') bannerTitle.appendChild(document.createTextNode(node));
				else if (node) bannerTitle.appendChild(node);
			});
			bannerSub.textContent = subText || '';
			bannerSub.style.display = subText ? '' : 'none';
		}

		function setMessage(text, isError, tone, subText) {
			setBanner(tone || (isError ? 'error' : 'info'), [ text || '' ], subText || '');
		}

		function setTopBadge(tone, label) {
			topBadge.className = 'zwu-badge' + (tone && tone !== 'neutral' ? ' zwu-badge-' + tone : '');
			topBadgeLabel.textContent = label;
		}

		function setCfgMessage(text, isError) {
			cfgMsg.textContent = text || '';
			cfgMsg.className = 'zwu-hint' + (isError ? ' zwu-hint-error' : (text && !/正在/.test(text) ? ' zwu-hint-ok' : ''));
		}

		function setFaultMessage(text, isError) {
			faultMsg.textContent = text || '';
			faultMsg.className = 'zwu-hint' + (isError ? ' zwu-hint-error' : (text && !/正在/.test(text) ? ' zwu-hint-ok' : ''));
		}

		const defaultMirrors = [
			{ enabled: true, url: 'https://ghproxy.net/https://github.com' },
			{ enabled: true, url: 'https://gh-proxy.com/https://github.com' }
		];

		function setSelectValue(select, value, suffix) {
			const v = String(value || '');
			let found = false;
			Array.prototype.forEach.call(select.options, function(opt) {
				if (opt.value === v) found = true;
			});
			if (!found && v) select.appendChild(E('option', { 'value': v }, [ v + (suffix || '') ]));
			select.value = v;
		}

		function setChecksumMode(mode) {
			checksumCards.forEach(function(item) {
				const on = item.getAttribute('data-mode') === mode;
				item.classList.toggle('zwu-selected', on);
				item.setAttribute('aria-checked', String(on));
			});
		}

		function getChecksumMode() {
			const selected = checksumCards.filter(function(item) {
				return item.classList.contains('zwu-selected');
			})[0];
			return selected ? selected.getAttribute('data-mode') : 'official';
		}

		function enableMirrorDrag(row) {
			const handle = row.querySelector('.zwu-drag');
			if (!handle) return;
			let dragging = false;
			function moveTo(clientY) {
				const rows = mirrorRows.querySelectorAll('.zwu-mirror-item:not(.zwu-default)');
				let target = null;
				for (let i = 0; i < rows.length; i++) {
					const other = rows[i];
					if (other === row) continue;
					const rect = other.getBoundingClientRect();
					if (clientY < rect.top + rect.height / 2) { target = other; break; }
				}
				if (target) {
					if (row.nextElementSibling !== target) mirrorRows.insertBefore(row, target);
				} else if (mirrorRows.lastElementChild !== row) {
					mirrorRows.appendChild(row);
				}
				renumberMirrors();
			}
			handle.addEventListener('pointerdown', function(ev) {
				if (ev.button !== undefined && ev.button !== 0) return;
				ev.preventDefault();
				dragging = true;
				row.classList.add('zwu-dragging');
				try { handle.setPointerCapture(ev.pointerId); } catch (e) {}
				function onMove(e) { if (dragging) moveTo(e.clientY); }
				function onEnd() {
					dragging = false;
					row.classList.remove('zwu-dragging');
					document.removeEventListener('pointermove', onMove);
					document.removeEventListener('pointerup', onEnd);
					document.removeEventListener('pointercancel', onEnd);
				}
				document.addEventListener('pointermove', onMove);
				document.addEventListener('pointerup', onEnd);
				document.addEventListener('pointercancel', onEnd);
			});
		}

		function appendMirrorRow(item, idx) {
			const input = E('input', {
				'class': 'zwu-mirror-url',
				'type': 'text',
				'placeholder': 'https://镜像站/https://github.com',
				'spellcheck': 'false',
				'autocomplete': 'off'
			});
			input.value = item && item.url ? item.url : '';
			input.setAttribute('aria-label', '加速镜像 ' + idx + ' 地址');
			const sw = E('button', {
				'class': 'zwu-switch zwu-small' + (item && item.enabled === false ? '' : ' zwu-on'),
				'type': 'button',
				'role': 'switch',
				'aria-checked': item && item.enabled === false ? 'false' : 'true',
				'aria-label': '启用加速镜像 ' + idx
			});
			sw.addEventListener('click', function() {
				const on = sw.classList.toggle('zwu-on');
				sw.setAttribute('aria-checked', String(on));
			});
			const removeBtn = E('button', {
				'class': 'zwu-icon-btn',
				'type': 'button',
				'aria-label': '删除加速镜像 ' + idx
			}, [ '×' ]);
			const tag = E('span', { 'class': 'zwu-mirror-label' }, [ '加速镜像 ' + idx ]);
			const row = E('div', { 'class': 'zwu-mirror-item' }, [
				E('span', { 'class': 'zwu-drag', 'aria-hidden': 'true' }, [ '⋮⋮' ]),
				E('div', { 'class': 'zwu-mirror-info' }, [
					E('div', { 'class': 'zwu-mirror-tag' }, [ tag ]),
					input
				]),
				sw,
				removeBtn
			]);
			removeBtn.addEventListener('click', function() {
				row.remove();
				renumberMirrors();
			});
			mirrorRows.appendChild(row);
			enableMirrorDrag(row);
			return input;
		}

		function renumberMirrors() {
			const rows = mirrorRows.querySelectorAll('.zwu-mirror-item:not(.zwu-default)');
			Array.prototype.forEach.call(rows, function(row, i) {
				const n = i + 1;
				const label = row.querySelector('.zwu-mirror-label');
				const input = row.querySelector('.zwu-mirror-url');
				const sw = row.querySelector('.zwu-switch');
				const removeBtn = row.querySelector('.zwu-icon-btn');
				if (label) label.textContent = '加速镜像 ' + n;
				if (input) input.setAttribute('aria-label', '加速镜像 ' + n + ' 地址');
				if (sw) sw.setAttribute('aria-label', '启用加速镜像 ' + n);
				if (removeBtn) removeBtn.setAttribute('aria-label', '删除加速镜像 ' + n);
			});
		}

		function renderMirrorRows(list) {
			mirrorRows.textContent = '';
			const directUrl = E('input', {
				'class': 'zwu-mirror-url',
				'type': 'text',
				'aria-label': 'GitHub 官方地址'
			});
			directUrl.value = 'https://github.com';
			directUrl.readOnly = true;
			const directSwitch = E('button', {
				'class': 'zwu-switch zwu-small zwu-on',
				'type': 'button',
				'role': 'switch',
				'aria-checked': 'true',
				'aria-label': '启用 GitHub 直连'
			});
			directSwitch.disabled = true;
			mirrorRows.appendChild(E('div', { 'class': 'zwu-mirror-item zwu-default' }, [
				E('span', { 'class': 'zwu-drag', 'aria-hidden': 'true' }, [ '⋮⋮' ]),
				E('div', { 'class': 'zwu-mirror-info' }, [
					E('div', { 'class': 'zwu-mirror-tag' }, [
						E('span', {}, [ '默认通道' ]),
						E('span', { 'class': 'zwu-mirror-official' }, [ '官方' ])
					]),
					directUrl
				]),
				directSwitch
			]));
			(list || []).forEach(function(item, i) {
				appendMirrorRow(item, i + 1);
			});
		}

		function applyFaultDefaults() {
			autoRetrySwitch.classList.add('zwu-on');
			autoRetrySwitch.setAttribute('aria-checked', 'true');
			setSelectValue(retrySelect, '3', ' 次');
			setSelectValue(timeoutSelect, '15', ' 秒');
			setChecksumMode('official');
			renderMirrorRows(defaultMirrors.map(function(x) { return { enabled: x.enabled, url: x.url }; }));
		}

		function collectMirrorLines() {
			const rows = mirrorRows.querySelectorAll('.zwu-mirror-item:not(.zwu-default)');
			const out = [];
			for (let i = 0; i < rows.length; i++) {
				const input = rows[i].querySelector('.zwu-mirror-url');
				const sw = rows[i].querySelector('.zwu-switch');
				const url = (input && input.value ? input.value : '').trim();
				if (!url) return { error: '加速镜像 ' + (i + 1) + ' 的地址不能为空。' };
				if (!/^https?:\/\/[^\s]+$/i.test(url)) return { error: '加速镜像 ' + (i + 1) + ' 的地址必须以 http:// 或 https:// 开头。' };
				out.push((sw && sw.classList.contains('zwu-on') ? '1' : '0') + '|' + url);
			}
			return { value: out.join('\n') };
		}

		addMirrorBtn.addEventListener('click', function() {
			const rows = mirrorRows.querySelectorAll('.zwu-mirror-item:not(.zwu-default)');
			const input = appendMirrorRow({ enabled: true, url: '' }, rows.length + 1);
			if (input) input.focus();
		});

		function appendWithStrongTime(el, text) {
			el.textContent = '';
			const value = String(text || '');
			const m = value.match(/\d{6}-\d{4}/);
			if (!m) {
				el.textContent = value;
				return;
			}
			if (m.index > 0) el.appendChild(document.createTextNode(value.slice(0, m.index)));
			el.appendChild(E('strong', { 'class': 'zwu-time-strong' }, [ m[0] ]));
			if (m.index + m[0].length < value.length)
				el.appendChild(document.createTextNode(value.slice(m.index + m[0].length)));
		}

		function fillLatest(tag) {
			latestEl.textContent = '';
			if (!tag) {
				latestEl.textContent = '-';
				return;
			}
			const parts = splitTagTime(tag);
			if (parts.prefix) latestEl.appendChild(document.createTextNode(parts.prefix));
			if (parts.time) latestEl.appendChild(E('strong', { 'class': 'zwu-time-strong' }, [ parts.time ]));
			if (!parts.prefix && !parts.time) latestEl.textContent = '-';
		}

		function fillLatestTime(ts) {
			latestTimeEl.textContent = '';
			if (!ts) {
				latestTimeEl.textContent = '-';
				return;
			}
			latestTimeEl.appendChild(E('strong', { 'class': 'zwu-time-strong' }, [ ts ]));
			const readable = readableTagTime(ts);
			if (readable)
				latestTimeEl.appendChild(E('span', { 'class': 'zwu-muted' }, [ ' · ' + readable ]));
		}

		function fillConfig(c) {
			const v = c || {};
			repoInput.value = v.repository || '';
			apiInput.value = v.api_base || '';
			downloadInput.value = v.download_base || '';
			const tokenConfigured = v.token_configured === true || String(v.token_configured) === '1';
			tokenInput.value = '';
			tokenInput.placeholder = tokenConfigured ? '已配置，留空保持不变' : 'github_pat_...';
			tokenStatus.textContent = tokenConfigured
				? '已配置：请求 GitHub API 时使用（Token 只发送给 api.github.com）'
				: '未配置：使用匿名访问，每小时受 GitHub 60 次限制';
			tokenClearBtn.style.display = tokenConfigured ? '' : 'none';
			const autoOn = v.auto_retry === undefined ? true : String(v.auto_retry) === '1';
			autoRetrySwitch.classList.toggle('zwu-on', autoOn);
			autoRetrySwitch.setAttribute('aria-checked', String(autoOn));
			setSelectValue(retrySelect, v.retry_count || '3', ' 次');
			setSelectValue(timeoutSelect, v.connect_timeout || '15', ' 秒');
			setChecksumMode(v.checksum_mode === 'follow' ? 'follow' : 'official');
			if (typeof v.mirrors === 'string') {
				renderMirrorRows(parseMirrorLines(v.mirrors));
			} else if (!mirrorRows.querySelector('.zwu-mirror-item:not(.zwu-default)')) {
				renderMirrorRows(defaultMirrors);
			}
		}

		async function doSaveConfig(clearToken) {
			clearToken = clearToken === true;
			const pendingMsg = clearToken ? '正在清除 Token…' : '正在保存设置…';
			saveCfgBtn.disabled = true;
			saveFaultBtn.disabled = true;
			tokenClearBtn.disabled = true;
			setCfgMessage(pendingMsg, false);
			setFaultMessage(pendingMsg, false);
			const mirrors = collectMirrorLines();
			if (mirrors.error) {
				setCfgMessage('保存失败：' + mirrors.error, true);
				setFaultMessage('保存失败：' + mirrors.error, true);
				saveCfgBtn.disabled = false;
				saveFaultBtn.disabled = false;
				tokenClearBtn.disabled = false;
				return;
			}
			const autoRetry = autoRetrySwitch.classList.contains('zwu-on') ? '1' : '0';
			try {
				const res = await callSaveConfig(
					repoInput.value.trim(),
					apiInput.value.trim(),
					downloadInput.value.trim(),
					autoRetry,
					retrySelect.value,
					timeoutSelect.value,
					getChecksumMode(),
					mirrors.value,
					tokenInput.value.trim(),
					clearToken ? '1' : '0'
				);
				if (res && res.error) {
					const msg = '保存失败：' + errorText(res.error);
					setCfgMessage(msg, true);
					setFaultMessage(msg, true);
					return;
				}
				fillConfig(res);
				paint(await callStatus());
				clearSettingsDirty();
				if (clearToken) {
					setCfgMessage('Token 已清除，后续请求将匿名访问 GitHub API。', false);
					setFaultMessage('Token 已清除。', false);
				} else {
					setCfgMessage('已保存，点击“检查更新”使用新仓库。', false);
					setFaultMessage('已保存，下次下载将按新的重试与镜像策略执行。', false);
				}
			} catch (e) {
				const msg = '保存失败：' + (e.message || e);
				setCfgMessage(msg, true);
				setFaultMessage(msg, true);
			} finally {
				saveCfgBtn.disabled = false;
				saveFaultBtn.disabled = false;
				tokenClearBtn.disabled = false;
			}
		}

		function closeConfirm(returnFocus) {
			if (!confirmOpen) return;
			confirmOpen = false;
			syncActions();
			if (returnFocus) {
				try { upgradeBtn.focus({ preventScroll: true }); } catch (e) {
					try { upgradeBtn.focus(); } catch (e2) {}
				}
			}
		}

		function syncActions() {
			const busy = busyStates.indexOf(st.state) >= 0;
			const available = st.state === 'available' && !!st.tag;
			const locked = busy || checkPending || upgradePending;
			if (confirmOpen && (!available || locked)) confirmOpen = false;
			const showConfirm = confirmOpen && available && !locked;
			const releaseUrl = st.url && /^https?:\/\//.test(st.url) ? st.url : '';

			// 主操作按钮始终保留原位，锁定期间只置灰禁用，不隐藏整行。
			checkBtn.disabled = locked || showConfirm;
			upgradeBtn.disabled = !available || locked || showConfirm;
			releaseLink.disabled = !releaseUrl || locked || showConfirm;
			confirmBtn.disabled = upgradePending;

			confirmBox.style.display = showConfirm ? '' : 'none';
			if (showConfirm) {
				lockHintText.textContent = '请先确认或取消下方操作，其他按钮已暂时锁定。';
			} else if (checkPending || st.state === 'checking') {
				lockHintText.textContent = '正在检查 GitHub Releases，完成后按钮会自动恢复。';
			} else if (locked) {
				lockHintText.textContent = '固件任务进行中，按钮保持置灰，任务结束后恢复。';
			}
			lockHint.hidden = !(showConfirm || locked);
		}

		function updateFirmwareTabDot(next) {
			if (!firmwareTabDot) return;
			const state = next && next.state;
			firmwareTabDot.className = 'zwu-tab-dot';
			firmwareTabDot.removeAttribute('title');
			firmwareTabDot.setAttribute('aria-label', '');
			if (state === 'checking') {
				firmwareTabDot.classList.add('zwu-tab-dot-busy');
				firmwareTabDot.title = '正在检查更新';
				firmwareTabDot.setAttribute('aria-label', '正在检查更新');
			} else if (state === 'downloading' || state === 'verifying' || state === 'flashing') {
				firmwareTabDot.classList.add('zwu-tab-dot-busy');
				firmwareTabDot.title = '固件更新任务进行中';
				firmwareTabDot.setAttribute('aria-label', '固件更新任务进行中');
			} else if (state === 'available') {
				firmwareTabDot.classList.add('zwu-tab-dot-ok');
				firmwareTabDot.title = '发现新固件';
				firmwareTabDot.setAttribute('aria-label', '发现新固件');
			} else if (state === 'failed') {
				firmwareTabDot.classList.add('zwu-tab-dot-error');
				firmwareTabDot.title = '上次更新检查或刷入失败';
				firmwareTabDot.setAttribute('aria-label', '上次更新检查或刷入失败');
			}
		}

		function updateConfirm() {
			const keep = confirmKeep.checked;
			confirmTarget.textContent = '';
			confirmTarget.appendChild(document.createTextNode('即将刷入：'));
			confirmTarget.appendChild(E('strong', {}, [ st.tag || '—' ]));
			if (st.current)
				confirmTarget.appendChild(E('span', {}, [ '当前固件 ' + st.current ]));
			confirmText.textContent = keep
				? '将下载固件并执行 sysupgrade，刷入后保留当前配置。刷入期间不要断电，也不要关闭页面。'
				: '将下载固件并执行 sysupgrade -n，刷入后不保留当前配置（所有设置恢复默认）。刷入期间不要断电，也不要关闭页面。';
			confirmKeepDesc.textContent = keep
				? '保留当前系统设置与账号密码（推荐）'
				: '清空当前配置，刷入后需重新设置网络和密码';
			confirmBox.classList.toggle('zwu-confirm-reset', !keep);
		}

		function paintProgress(next) {
			const state = next.state;
			const downloadFailed = state === 'failed' && next.error === 'download';
			const visible = state === 'downloading' || state === 'verifying' || state === 'flashing' || downloadFailed;
			progressCard.style.display = visible ? '' : 'none';
			if (!visible) return;

			const mirrorUrls = enabledMirrorUrls(next.mirrors || '');
			const checksumMode = next.checksum_mode === 'follow' ? 'follow' : 'official';
			const phase = next.progress_phase || '';
			const channel = next.progress_channel || 'direct';
			const channelIndex = Number(next.progress_channel_index) || 0;
			const directFailed = String(next.progress_direct_failed) === '1';
			const attempt = Math.max(1, Number(next.progress_attempt) || 1);
			const retryCount = Math.max(1, Number(next.progress_retry_count) || Number(next.retry_count) || 3);
			const retryNumber = Math.max(0, Number(next.progress_retry_number) || 0);
			const retryIn = Math.max(0, Number(next.progress_retry_in) || 0);
			const isRetryWait = state === 'downloading' && phase === 'retry_wait';
			const isMirror = state === 'downloading' && channel === 'mirror';
			const tagLabel = next.latest || splitTagTime(next.tag || '').time || '';
			const total = Math.max(0, Number(next.progress_total) || Number(next.size) || 0);
			let downloaded = Math.max(0, Number(next.progress_downloaded) || 0);
			let percent = state === 'downloading' ? Number(next.progress) : 100;
			if (!isFinite(percent)) percent = 0;
			percent = Math.max(0, Math.min(100, percent));

			const officialNote = checksumMode === 'follow'
				? '校验值跟随当前下载源；固件下载完成后仍会强制校验 SHA-256。'
				: '校验值已从 GitHub 官方获取；下载完成后会强制校验 SHA-256。';
			let title = '正在下载固件';
			let sub = '正在通过 GitHub 直连下载，失败会自动重试并切换镜像。';
			let note = officialNote;
			let noteClass = '';
			let icon = iconDownload;
			let iconTone = '';
			let cardExtra = '';
			let percentHtml = String(Math.round(percent)) + '<small>%</small>';
			let percentClass = '';
			let bytesStrong = '';
			let bytesText = '';
			let downloadedText = '';
			let speedLabel = '下载速度';
			let speedText = formatSpeed(next.progress_speed);
			let etaLabel = '预计剩余';
			let etaText = formatEta(next.progress_eta);
			let fill = percent;
			let steps = [ 'active', '', '' ];
			const totalText = total > 0 ? ' / ' + formatBytes(total) : '';

			if (downloadFailed) {
				const mirrorCount = mirrorUrls.length;
				title = '所有下载通道均失败';
				sub = 'GitHub 直连' + (mirrorCount ? ' 与 ' + mirrorCount + ' 个加速镜像' : '') + '都未能连接成功，任务已停止。';
				note = '公共镜像可能临时不可用。可以稍后重试，或在电脑/手机下载固件后使用“手动上传固件”。';
				noteClass = ' zwu-note-danger';
				icon = iconFailed;
				iconTone = ' zwu-tone-danger';
				cardExtra = ' zwu-progress-failed';
				percentHtml = '失败<small>下载中止</small>';
				percentClass = ' zwu-progress-word';
				bytesStrong = tagLabel || '固件下载失败';
				bytesText = '保留配置 · 未刷写';
				downloadedText = '0.0 MB';
				speedLabel = '已尝试';
				speedText = (mirrorCount + 1) + ' 个通道';
				etaLabel = '建议';
				etaText = '手动上传';
				fill = 0;
				steps = [ 'error', '', '' ];
			} else if (isRetryWait) {
				const shownRetry = retryNumber || 1;
				title = '连接超时，正在重试';
				sub = 'GitHub 直连 ' + (Number(next.connect_timeout) || 15) + ' 秒内未连接成功，'
					+ (retryIn > 0 ? retryIn + ' 秒后' : '即将') + '自动进行第 ' + shownRetry + ' 次重试。';
				note = '重试仍使用 GitHub 官方直连；' + retryCount + ' 次重试都失败后会按顺序切换加速镜像。';
				noteClass = ' zwu-note-warn';
				icon = iconRetry;
				iconTone = ' zwu-tone-warn';
				cardExtra = ' zwu-progress-retry';
				percentHtml = '重试<small>' + shownRetry + '/' + retryCount + '</small>';
				percentClass = ' zwu-progress-word';
				bytesStrong = formatBytes(0) + totalText;
				bytesText = (tagLabel ? tagLabel + ' · ' : '') + '连接超时';
				downloadedText = formatBytes(0) + totalText;
				speedLabel = '重试进度';
				speedText = '第 ' + shownRetry + ' / ' + retryCount + ' 次';
				etaLabel = '等待';
				etaText = retryIn > 0 ? retryIn + ' 秒后' : '即将重试';
				fill = 3;
				steps = [ 'active', '', '' ];
			} else if (state === 'downloading' && isMirror) {
				title = '正在通过加速镜像下载';
				sub = 'GitHub 直连不可用，已自动切换到镜像 ' + (channelIndex || 1)
					+ (next.progress_channel_host ? '（' + next.progress_channel_host + '）' : '') + '。';
				note = checksumMode === 'follow'
					? '校验值跟随当前下载源；固件下载完成后仍会强制校验 SHA-256。'
					: '校验值仍来自 GitHub 官方；镜像仅传输固件，完成后会强制校验 SHA-256。';
				icon = iconMirror;
				bytesStrong = formatBytes(downloaded) + totalText;
				bytesText = (tagLabel ? tagLabel + ' · ' : '') + '后台下载中';
				downloadedText = formatBytes(downloaded) + totalText;
				speedLabel = '下载速度';
				speedText = formatSpeed(next.progress_speed);
				etaLabel = '预计剩余';
				etaText = formatEta(next.progress_eta);
				fill = percent;
				steps = [ 'active', '', '' ];
			} else if (state === 'downloading') {
				const retrying = attempt > 1;
				title = retrying ? '正在通过 GitHub 重试下载' : '正在下载固件';
				sub = '正在通过 GitHub 直连下载，失败会自动重试并切换镜像。'
					+ (retrying ? '（第 ' + (attempt - 1) + ' / ' + retryCount + ' 次重试）' : '');
				bytesStrong = formatBytes(downloaded) + totalText;
				bytesText = (tagLabel ? tagLabel + ' · ' : '') + '后台下载中';
				downloadedText = formatBytes(downloaded) + totalText;
				speedLabel = '下载速度';
				speedText = formatSpeed(next.progress_speed);
				etaLabel = '预计剩余';
				etaText = formatEta(next.progress_eta);
				fill = percent;
				steps = [ 'active', '', '' ];
			} else if (state === 'verifying') {
				title = '正在校验固件';
				sub = '下载已完成，正在校验 SHA-256 与 sysupgrade 镜像兼容性。';
				note = '校验期间请保持设备供电，校验通过后会自动进入刷写阶段。';
				icon = iconShield;
				cardExtra = ' zwu-progress-verify';
				percentHtml = '100<small>%</small>';
				bytesStrong = total > 0 ? formatBytes(total) + ' / ' + formatBytes(total) : '校验中';
				bytesText = (tagLabel ? tagLabel + ' · ' : '') + '校验通过后自动刷写';
				downloadedText = bytesStrong;
				speedLabel = '当前阶段';
				speedText = 'SHA-256';
				etaLabel = '下一步';
				etaText = '刷入固件';
				fill = 100;
				steps = [ 'done', 'active', '' ];
			} else {
				title = '正在刷入固件';
				sub = '镜像校验通过，正在写入固件，完成后设备会自动重启。';
				note = '刷写和重启期间请不要断电或强制关机，等待设备重新上线即可。';
				icon = iconFlash;
				cardExtra = ' zwu-progress-flash';
				percentHtml = '100<small>%</small>';
				bytesStrong = '正在写入固件';
				bytesText = (tagLabel ? tagLabel + ' · ' : '') + '刷入完成后自动重启';
				downloadedText = '写入中';
				speedLabel = '当前阶段';
				speedText = '刷写';
				etaLabel = '完成后';
				etaText = '自动重启';
				fill = 100;
				steps = [ 'done', 'done', 'active' ];
				if (!downloaded && total) downloaded = total;
			}

			progressTitleLabel.textContent = title;
			progressSub.textContent = sub;
			progressNote.textContent = note;
			progressNoteBox.className = 'zwu-progress-note' + noteClass;
			progressIcon.className = 'zwu-card-icon' + iconTone;
			progressIcon.innerHTML = icon;
			progressCard.className = 'zwu-card zwu-progress-card' + cardExtra;

			progressPercent.className = 'zwu-progress-percent' + percentClass;
			progressPercent.innerHTML = percentHtml;
			progressFill.style.width = fill + '%';
			progressTrack.setAttribute('aria-valuenow', String(Math.round(percent)));
			progressBytes.textContent = '';
			progressBytes.appendChild(E('strong', {}, [ bytesStrong ]));
			progressBytes.appendChild(document.createTextNode(bytesText));
			progressDownloaded.textContent = downloadedText;
			progressSpeedLabel.textContent = speedLabel;
			progressSpeed.textContent = speedText;
			progressEtaLabel.textContent = etaLabel;
			progressEta.textContent = etaText;
			progressActions.classList.toggle('zwu-hidden', !downloadFailed);

			if (checksumMode === 'follow') {
				checksumText.innerHTML = '<strong>校验值来源跟随当前下载源</strong> · 下载完成后仍强制校验 SHA-256';
			} else {
				checksumText.innerHTML = '<strong>校验值来源 GitHub 官方</strong> · 已获取 sha256sums.txt，镜像仅传输固件';
			}

			const channels = [];
			const directHost = urlHost(downloadInput.value || 'https://github.com');
			if (downloadFailed) {
				channels.push({ idx: '1', name: 'GitHub 直连', host: directHost, state: '连接超时', cls: 'fail' });
				mirrorUrls.forEach(function(url, i) {
					channels.push({ idx: String(i + 2), name: '加速镜像 ' + (i + 1), host: urlHost(url), state: '连接超时', cls: 'fail' });
				});
			} else if (isRetryWait) {
				channels.push({ idx: '1', name: 'GitHub 直连', host: directHost, state: '重试 ' + (retryNumber || 1) + '/' + retryCount, cls: 'warn' });
				mirrorUrls.forEach(function(url, i) {
					channels.push({ idx: String(i + 2), name: '加速镜像 ' + (i + 1), host: urlHost(url), state: '待命', cls: 'standby' });
				});
			} else if (state === 'downloading' && isMirror) {
				channels.push({ idx: '1', name: 'GitHub 直连', host: directHost, state: '连接超时', cls: 'fail' });
				mirrorUrls.forEach(function(url, i) {
					const n = i + 1;
					let stCls = 'standby';
					let stText = '待命';
					if (n < channelIndex) { stCls = 'fail'; stText = '连接超时'; }
					else if (n === channelIndex) { stCls = 'active'; stText = '下载 ' + Math.round(percent) + '%'; }
					channels.push({ idx: String(n + 1), name: '加速镜像 ' + n, host: urlHost(url), state: stText, cls: stCls });
				});
			} else if (state === 'downloading') {
				const directState = attempt > 1 ? ('重试 ' + (attempt - 1) + '/' + retryCount) : '下载中';
				channels.push({ idx: '1', name: 'GitHub 直连', host: directHost, state: directState, cls: attempt > 1 ? 'warn' : 'active' });
				mirrorUrls.forEach(function(url, i) {
					channels.push({ idx: String(i + 2), name: '加速镜像 ' + (i + 1), host: urlHost(url), state: '待命', cls: 'standby' });
				});
			} else {
				const activeIdx = channel === 'mirror' ? channelIndex : 0;
				if (activeIdx === 0) {
					channels.push({ idx: '1', name: 'GitHub 直连', host: directHost, state: '已完成', cls: 'success' });
				} else {
					channels.push({ idx: '1', name: 'GitHub 直连', host: directHost, state: '连接超时', cls: 'fail' });
				}
				mirrorUrls.forEach(function(url, i) {
					const n = i + 1;
					let stCls = 'standby';
					let stText = '待命';
					if (n === activeIdx) { stCls = 'success'; stText = '已完成'; }
					else if (n < activeIdx || directFailed) { stCls = 'fail'; stText = '连接超时'; }
					channels.push({ idx: String(n + 1), name: '加速镜像 ' + n, host: urlHost(url), state: stText, cls: stCls });
				});
			}

			channelList.textContent = '';
			channels.forEach(function(c) {
				channelList.appendChild(E('li', { 'class': 'zwu-channel-item' + (c.cls ? ' zwu-channel-' + c.cls : '') }, [
					E('span', { 'class': 'zwu-channel-idx' }, [ c.idx ]),
					E('div', { 'class': 'zwu-channel-main' }, [
						E('div', { 'class': 'zwu-channel-name' }, [ c.name ]),
						E('div', { 'class': 'zwu-channel-host' }, [ c.host ])
					]),
					E('span', { 'class': 'zwu-channel-state' }, [ c.state ])
				]));
			});

			function setStep(el, cls) {
				el.className = 'zwu-progress-step' + (cls ? ' ' + cls : '');
			}
			steps.forEach(function(cls, i) {
				setStep([ progressStepDownload, progressStepVerify, progressStepFlash ][i], cls);
			});
		}

		function paint(next) {
			st = next || {};
			const available = st.state === 'available' && !!st.tag;
			paintProgress(st);
			updateFirmwareTabDot(checkPending ? { state: 'checking' } : (upgradePending ? { state: 'downloading' } : st));
			updateConfirm();
			syncActions();

			const latestTag = st.tag || '';
			const latestTime = st.latest || splitTagTime(latestTag).time;

			deviceEl.textContent = (st.model || st.device || '-') + (st.model && st.device ? ' (' + st.device + ')' : '');
			currentEl.textContent = st.current || '-';
			fillLatest(latestTag);
			fillLatestTime(latestTime);
			if (st.asset)
				appendWithStrongTime(assetEl, st.asset + (st.size ? ' · ' + formatSize(st.size) : ''));
			else
				assetEl.textContent = '-';
			repoEl.textContent = st.repository || '-';
			checkedEl.textContent = st.checked_at || '-';
			currentDescEl.textContent = st.current_desc || '-';

			if (checkPending) {
				setMessage('正在检查 GitHub Releases…', false, 'info');
				setTopBadge('info', '检查中');
			} else if (upgradePending) {
				setMessage('正在启动下载任务…', false, 'info');
				setTopBadge('info', '准备下载');
			} else if (st.state === 'failed') {
				setMessage('更新失败：' + errorText(st.error), true, 'error');
				setTopBadge('error', st.error === 'download' ? '下载失败' : '更新失败');
			} else if (available) {
				const parts = splitTagTime(latestTag);
				setBanner('success', [
					'发现新固件：',
					parts.prefix,
					E('span', { 'class': 'zwu-time-strong' }, [ parts.time ])
				], '当前固件 ' + (st.current || '-') + '，可下载并刷入新版本。');
				setTopBadge('success', '发现新固件');
			} else if (st.state === 'up_to_date') {
				setMessage('当前已是最新固件。', false, 'success', st.current ? '当前固件 ' + st.current : '');
				setTopBadge('success', '已是最新');
			} else if (st.state === 'unsupported') {
				setMessage('该机型没有可在线刷入的 sysupgrade 固件。', false, 'warn');
				setTopBadge('warn', '不支持');
			} else if (st.state === 'checking') {
				setMessage('正在检查 GitHub Releases…', false, 'info');
				setTopBadge('info', '检查中');
			} else if (st.state === 'downloading') {
				const pct = Math.max(0, Math.min(100, Number(st.progress) || 0));
				const dl = Number(st.progress_downloaded) || 0;
				const total = Number(st.progress_total) || Number(st.size) || 0;
				const sub = dl > 0 ? formatBytes(dl) + (total > 0 ? ' / ' + formatBytes(total) : '') : '';
				if (st.progress_phase === 'retry_wait') {
					const rn = Number(st.progress_retry_number) || 1;
					const rc = Number(st.progress_retry_count) || Number(st.retry_count) || 3;
					const wait = Number(st.progress_retry_in) || 0;
					setMessage('连接超时，正在重试（' + rn + '/' + rc + '）…', false, 'warn',
						wait > 0 ? wait + ' 秒后自动重试' : '即将开始下一次重试');
					setTopBadge('warn', '重试 ' + rn + '/' + rc);
				} else if (st.progress_channel === 'mirror') {
					const idx = Number(st.progress_channel_index) || 1;
					setMessage('正在通过加速镜像 ' + idx + ' 下载固件…' + (pct ? ' ' + Math.round(pct) + '%' : ''), false, 'info', sub);
					setTopBadge('info', pct ? '正在下载 ' + Math.round(pct) + '% · 镜像 ' + idx : '正在通过镜像下载');
				} else {
					const attempt = Number(st.progress_attempt) || 1;
					const rc = Number(st.progress_retry_count) || Number(st.retry_count) || 3;
					const retryLabel = attempt > 1 ? ' · 重试 ' + (attempt - 1) + '/' + rc : '';
					setMessage('正在下载固件…' + (pct ? ' ' + Math.round(pct) + '%' : ''), false, 'info', sub);
					setTopBadge('info', pct ? '正在下载 ' + Math.round(pct) + '%' + retryLabel : '正在下载');
				}
			} else if (st.state === 'verifying') {
				setMessage('正在校验固件…', false, 'info');
				setTopBadge('info', '正在校验镜像');
			} else if (st.state === 'flashing') {
				setMessage('正在刷入固件，设备即将重启，请勿断电…', false, 'info');
				setTopBadge('info', '正在刷入固件');
			} else if (st.state === 'success') {
				setMessage('固件刷入完成，设备正在重启…', false, 'success');
				setTopBadge('success', '刷入完成');
			} else {
				setMessage('尚未检查更新。', false, 'neutral', '点击“检查更新”获取仓库中的最新固件。');
				setTopBadge('neutral', '未检查');
			}

			if (st.log_tail) {
				logEl.classList.remove('zwu-log-empty');
				logEl.textContent = st.log_tail;
			} else {
				logEl.classList.add('zwu-log-empty');
				logEl.textContent = '暂无运行日志。';
			}
		}

		async function doCheck() {
			if (checkPending || upgradePending) return;
			confirmOpen = false;
			checkPending = true;
			syncActions();
			updateFirmwareTabDot({ state: 'checking' });
			setMessage('正在检查 GitHub Releases…', false, 'info');
			setTopBadge('info', '检查中');
			try {
				const res = await callCheck();
				if (res && res.error) {
					checkPending = false;
					setMessage('检查失败：' + errorText(res.error), true, 'error');
					setTopBadge('error', '检查失败');
					updateFirmwareTabDot({ state: 'failed' });
					syncActions();
					return;
				}
				const next = await callStatus();
				checkPending = false;
				paint(next);
			} catch (e) {
				checkPending = false;
				setMessage('检查失败：' + (e.message || e), true, 'error');
				setTopBadge('error', '检查失败');
				updateFirmwareTabDot({ state: 'failed' });
				syncActions();
			} finally {
				checkPending = false;
				syncActions();
			}
		}

		async function doUpgrade() {
			if (!st.tag || upgradePending || checkPending) return;
			const tag = st.tag;
			confirmOpen = false;
			upgradePending = true;
			lastKeepConfig = confirmKeep.checked ? '1' : '0';
			syncActions();
			updateFirmwareTabDot({ state: 'downloading' });
			setMessage('正在启动下载任务…', false, 'info');
			setTopBadge('info', '准备下载');
			try {
				const res = await callUpgrade(tag, lastKeepConfig);
				if (res && res.error) {
					upgradePending = false;
					setMessage('刷入失败：' + errorText(res.error), true, 'error');
					setTopBadge('error', '刷入失败');
					updateFirmwareTabDot({ state: 'failed' });
					syncActions();
					return;
				}
				const next = await callStatus();
				upgradePending = false;
				paint(next);
			} catch (e) {
				upgradePending = false;
				setMessage('刷入失败：' + (e.message || e), true, 'error');
				setTopBadge('error', '刷入失败');
				updateFirmwareTabDot({ state: 'failed' });
				syncActions();
			} finally {
				upgradePending = false;
				syncActions();
			}
		}

		async function doRetryDownload() {
			if (!st.tag) return;
			retryDownloadBtn.disabled = true;
			try {
				const res = await callUpgrade(st.tag, lastKeepConfig || '1');
				if (res && res.error) {
					setMessage('重试下载失败：' + errorText(res.error), true, 'error');
					setTopBadge('error', '下载失败');
					return;
				}
				paint(await callStatus());
			} catch (e) {
				setMessage('重试下载失败：' + (e.message || e), true, 'error');
				setTopBadge('error', '下载失败');
			} finally {
				retryDownloadBtn.disabled = false;
			}
		}

		const configNoteIcon = E('span', { 'class': 'zwu-config-note-icon', 'aria-hidden': 'true' });
		configNoteIcon.innerHTML = iconInfo;
		const configCard = card(iconGear, '更新源设置', 'Update Source',
			'自定义 GitHub 仓库与 API / 下载地址，并与 Lusion 主题更新共享只读 Token。', [
				E('div', { 'class': 'zwu-form-grid' }, [
					field('仓库', '*', repoInput, [ '格式为 ', E('strong', {}, [ 'owner/repo' ]), '，例如 ', E('code', {}, [ 'your-name/ZWRT-Build' ]), '。' ], true),
					field('API 地址', '可选', apiInput, [ '留空恢复默认 GitHub API 地址。' ]),
					field('下载地址', '可选', downloadInput, [ '留空恢复默认 GitHub 下载地址。' ]),
					E('div', { 'class': 'zwu-field zwu-full' }, [
						E('label', { 'class': 'zwu-field-label', 'for': tokenInput.id }, [ 'GitHub Token ', E('span', { 'class': 'zwu-opt' }, [ '可选' ]) ]),
						tokenInput,
						E('div', { 'class': 'zwu-token-row' }, [ tokenStatus, tokenClearBtn ]),
						E('p', { 'class': 'zwu-field-hint' }, [
							'只读 Fine-grained Token（仅需 GitHub 公共仓库读取权限）即可提升 API 额度；留空保持当前配置不变，Token 不会发送给镜像站。'
						])
					])
				]),
				E('div', { 'class': 'zwu-form-actions' }, [
					saveCfgBtn,
					E('span', { 'class': 'zwu-save-hint' }, [ '保存后点击“检查更新”使用新仓库' ])
				]),
				cfgMsg,
				E('div', { 'class': 'zwu-config-note' }, [
					configNoteIcon,
					E('span', {}, [
						'仓库与 API 设置保存在 ',
						E('code', {}, [ '/etc/config/zwrt_update' ]),
						'；GitHub Token 共享保存在 ',
						E('code', {}, [ '/etc/config/github' ]),
						'（权限 600），Lusion 主题更新也会复用，保留配置升级不会丢失。'
					])
				])
			]);

		const statusCard = card(iconDevice, '固件状态', 'Firmware Status', '当前设备版本、最新 Release 与可刷入固件；下载和刷入进度会在本标签下方显示。', [
			banner,
			E('div', { 'class': 'zwu-info-grid' }, [
				infoItem('当前设备', deviceEl),
				infoItem('当前固件', currentEl),
				infoItem('最新 Release', latestEl),
				infoItem('最新固件时间', latestTimeEl, 'zwu-highlight'),
				infoItem('仓库', repoEl),
				infoItem('检查时间', checkedEl),
				infoItem('固件文件', assetEl, 'zwu-wide'),
				infoItem('当前固件描述', currentDescEl, 'zwu-wide')
			]),
			statusActions,
			lockHint,
			confirmBox
		]);

		const faultCard = card(iconGear, '下载源与容错', 'Download Fallback',
			'默认优先 GitHub 官方；超时自动重试，仍失败时按顺序回退加速镜像。', [
				E('div', { 'class': 'zwu-setting-row' }, [
					E('div', { 'class': 'zwu-setting-main' }, [
						E('div', { 'class': 'zwu-setting-name' }, [ '自动重试与镜像回退' ]),
						E('div', { 'class': 'zwu-setting-desc' }, [ '直连失败后自动重试，重试仍失败再切换下方启用的加速镜像。' ])
					]),
					autoRetrySwitch
				]),
				E('div', { 'class': 'zwu-form-grid zwu-fault-grid' }, [
					field('直连重试次数', '可选', retrySelect, '直连失败后额外重试的次数。'),
					field('连接超时', '可选', timeoutSelect, '每次连接 GitHub 或镜像的超时时间。')
				]),
				E('div', { 'class': 'zwu-fault-columns' }, [
					E('div', { 'class': 'zwu-fault-col' }, [
						E('div', { 'class': 'zwu-subhead' }, [
							E('span', {}, [ '加速镜像' ]),
							E('small', {}, [ '按顺序回退，仅直连失败时启用' ])
						]),
						mirrorRows,
						addMirrorBtn
					]),
					E('div', { 'class': 'zwu-fault-col' }, [
						E('div', { 'class': 'zwu-subhead' }, [
							E('span', {}, [ '校验文件来源' ]),
							E('small', {}, [ '校验值不跟随镜像' ])
						]),
						E('div', { 'class': 'zwu-radio-list', 'role': 'radiogroup', 'aria-label': '校验文件来源' }, [
							checksumOfficialCard,
							checksumFollowCard
						])
					])
				]),
				E('div', { 'class': 'zwu-form-actions' }, [ saveFaultBtn, resetFaultBtn ]),
				faultMsg
			]);

		const logCard = card(iconLog, '运行日志', 'Execution Log', '最近一次检查或刷入任务的运行输出，保留最近 30 行。', [ logEl ]);

		const tip = E('div', { 'class': 'zwu-tip' }, [
			E('span', { 'class': 'zwu-tip-icon', 'aria-hidden': 'true' }, [ '!' ]),
			E('div', {}, [
				E('strong', {}, [ '提示：' ]),
				'刷入会重启设备；若机型只提供 initramfs.itb，本插件不会自动刷写，请使用 U-Boot/原厂工具。'
			])
		]);

		function tabButton(name, label, iconHtml, active) {
			const btn = E('button', {
				'id': 'zwu-tab-' + name,
				'class': 'zwu-tab' + (active ? ' zwu-active' : ''),
				'type': 'button',
				'role': 'tab',
				'aria-selected': active ? 'true' : 'false',
				'aria-controls': 'zwu-panel-' + name,
				'data-tab': name,
				'tabindex': active ? '0' : '-1'
			});
			const icon = E('span', { 'class': 'zwu-tab-icon', 'aria-hidden': 'true' });
			icon.innerHTML = iconHtml;
			btn.appendChild(icon);
			btn.appendChild(E('span', { 'class': 'zwu-tab-label' }, [ label ]));
			return btn;
		}

		const tabFirmware = tabButton('firmware', '固件更新', iconDevice, true);
		const firmwareTabDot = E('span', { 'class': 'zwu-tab-dot', 'aria-hidden': 'true' });
		tabFirmware.appendChild(firmwareTabDot);

		const tabDownload = tabButton('download', '下载与校验', iconShield, false);
		tabDownload.appendChild(E('span', { 'class': 'zwu-tab-dirty', 'title': '有未保存的修改', 'aria-label': '有未保存的修改' }));

		const tabSource = tabButton('source', '更新源', iconGear, false);
		tabSource.appendChild(E('span', { 'class': 'zwu-tab-dirty', 'title': '有未保存的修改', 'aria-label': '有未保存的修改' }));

		const tabLog = tabButton('log', '运行日志', iconLog, false);
		const tabButtons = [ tabFirmware, tabDownload, tabSource, tabLog ];

		const tabPanels = {
			firmware: E('section', {
				'id': 'zwu-panel-firmware',
				'class': 'zwu-tab-panel',
				'role': 'tabpanel',
				'aria-labelledby': 'zwu-tab-firmware',
				'data-panel': 'firmware'
			}, [ statusCard, progressCard, tip ]),
			download: E('section', {
				'id': 'zwu-panel-download',
				'class': 'zwu-tab-panel',
				'role': 'tabpanel',
				'aria-labelledby': 'zwu-tab-download',
				'data-panel': 'download',
				'style': 'display:none;'
			}, [ faultCard ]),
			source: E('section', {
				'id': 'zwu-panel-source',
				'class': 'zwu-tab-panel',
				'role': 'tabpanel',
				'aria-labelledby': 'zwu-tab-source',
				'data-panel': 'source',
				'style': 'display:none;'
			}, [ configCard ]),
			log: E('section', {
				'id': 'zwu-panel-log',
				'class': 'zwu-tab-panel',
				'role': 'tabpanel',
				'aria-labelledby': 'zwu-tab-log',
				'data-panel': 'log',
				'style': 'display:none;'
			}, [ logCard ])
		};

		const tabBar = E('nav', {
			'class': 'zwu-tabs',
			'role': 'tablist',
			'aria-label': '固件更新功能'
		}, tabButtons);

		const root = E('div', { 'class': 'zwu-wrap' }, [
			E('style', {}, [ styles ]),
			E('div', { 'class': 'zwu-page-head' }, [
				E('div', { 'class': 'zwu-title-wrap' }, [
					E('div', { 'class': 'zwu-eyebrow' }, [ 'SYSTEM · FIRMWARE' ]),
					E('h1', { 'class': 'zwu-page-title' }, [ 'ZWRT 固件更新' ]),
					E('p', { 'class': 'zwu-subtitle' }, [ '从 GitHub Releases 检查当前机型的 ZWRT 固件，校验 SHA-256 与镜像兼容性后刷入，可选是否保留当前配置。' ])
				]),
				topBadge
			]),
			tabBar,
			tabPanels.firmware,
			tabPanels.download,
			tabPanels.source,
			tabPanels.log
		]);

		function switchTab(name) {
			const panel = tabPanels[name];
			if (!panel) return;
			tabButtons.forEach(function(tab) {
				const on = tab.getAttribute('data-tab') === name;
				tab.classList.toggle('zwu-active', on);
				tab.setAttribute('aria-selected', String(on));
				tab.setAttribute('tabindex', on ? '0' : '-1');
			});
			Object.keys(tabPanels).forEach(function(key) {
				tabPanels[key].style.display = key === name ? '' : 'none';
			});
		}

		function markDownloadDirty() {
			tabDownload.classList.add('zwu-dirty');
		}

		function markSourceDirty() {
			tabSource.classList.add('zwu-dirty');
		}

		function clearSettingsDirty() {
			tabDownload.classList.remove('zwu-dirty');
			tabSource.classList.remove('zwu-dirty');
		}

		tabButtons.forEach(function(tab, index) {
			tab.addEventListener('click', function() {
				switchTab(tab.getAttribute('data-tab'));
			});
			tab.addEventListener('keydown', function(ev) {
				if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft' && ev.key !== 'Home' && ev.key !== 'End') return;
				ev.preventDefault();
				let next = index;
				if (ev.key === 'ArrowRight') next = (index + 1) % tabButtons.length;
				else if (ev.key === 'ArrowLeft') next = (index - 1 + tabButtons.length) % tabButtons.length;
				else if (ev.key === 'Home') next = 0;
				else if (ev.key === 'End') next = tabButtons.length - 1;
				tabButtons[next].focus();
				switchTab(tabButtons[next].getAttribute('data-tab'));
			});
		});

		configCard.addEventListener('input', markSourceDirty);
		configCard.addEventListener('change', markSourceDirty);
		faultCard.addEventListener('input', markDownloadDirty);
		faultCard.addEventListener('change', markDownloadDirty);
		faultCard.addEventListener('click', function(ev) {
			const target = ev.target.closest ? ev.target.closest('button, .zwu-radio-card') : null;
			if (target) markDownloadDirty();
		});

		fillConfig(cfg);
		updateConfirm();
		switchTab('firmware');
		paint(st);

		poll.add(async function() {
			try {
				const next = await callStatus();
				paint(next);
			} catch (e) {
				// Keep the last state visible while the device reboots.
			}
		}, 2);

		return root;
	}
});