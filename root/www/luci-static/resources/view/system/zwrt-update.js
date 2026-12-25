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
	params: [ 'repository', 'api_base', 'download_base' ],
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
	config: '保存仓库设置失败。',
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
	transition: transform .08s ease, box-shadow .15s ease, background-color .15s ease, border-color .15s ease;
}

.zwu-wrap .zwu-btn svg { display: block; width: 15px; height: 15px; flex-shrink: 0; }
.zwu-wrap .zwu-btn:active { transform: translateY(1px); }

.zwu-wrap .zwu-btn:disabled,
.zwu-wrap .zwu-btn[disabled] {
	opacity: .5;
	cursor: not-allowed;
	transform: none;
	box-shadow: none;
}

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

.zwu-save-hint { color: var(--zwu-text-faint); font-size: 12px; }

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

@media (max-width: 640px) {
	.zwu-page-head { flex-direction: column; align-items: flex-start; gap: 10px; margin-bottom: 14px; }
	.zwu-page-title { font-size: 22px; }
	.zwu-subtitle { font-size: 12.5px; }
	.zwu-badge { margin-top: 0; padding: 6px 10px; font-size: 12px; }
	.zwu-card { border-radius: 12px; margin-bottom: 12px; }
	.zwu-card-head { gap: 10px; padding: 14px 14px 12px; }
	.zwu-card-body { padding: 0 14px 16px; }
	.zwu-divider { margin: 0 14px 14px; }
	.zwu-card-title { font-size: 15.5px; }
	.zwu-en { display: none; }
	.zwu-card-sub { font-size: 12px; }
	.zwu-form-grid { grid-template-columns: 1fr; gap: 12px; }
	.zwu-info-grid { grid-template-columns: 1fr; gap: 8px; }
	.zwu-info-item.zwu-wide { grid-column: auto; }
	.zwu-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
	.zwu-actions .zwu-btn { width: 100%; }
	.zwu-actions .zwu-btn-ghost { grid-column: 1 / -1; }
	.zwu-form-actions .zwu-btn { flex: 1 1 auto; }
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

return view.extend({
	load: function() {
		return Promise.all([ callStatus(), callConfig() ]);
	},

	render: function(data) {
		let st = (data && data[0]) || {};
		let cfg = (data && data[1]) || {};
		let confirmOpen = false;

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
		const cfgMsg = E('p', { 'class': 'zwu-hint', 'role': 'status', 'aria-live': 'polite' });
		const saveCfgBtn = button('zwu-btn zwu-btn-primary', '保存仓库设置', iconSave, function() { doSaveConfig(); });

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
			confirmOpen = true;
			confirmKeep.checked = true;
			updateConfirm();
			paint(st);
		});
		const releaseLink = button('zwu-btn zwu-btn-ghost', '查看 Release', iconExternal, null);
		releaseLink.setAttribute('target', '_blank');
		releaseLink.setAttribute('rel', 'noopener noreferrer');

		const confirmBtn = button('zwu-btn zwu-btn-danger', '确认下载并刷入', null, function() { doUpgrade(); });
		const cancelBtn = button('zwu-btn zwu-btn-ghost', '取消', null, function() {
			confirmOpen = false;
			paint(st);
		});
		const confirmBox = E('div', { 'class': 'zwu-confirm-box', 'style': 'display:none;' }, [
			confirmKeepOption,
			confirmText,
			E('div', { 'class': 'zwu-actions zwu-actions-tight' }, [ confirmBtn, cancelBtn ])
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
		}

		async function doSaveConfig() {
			saveCfgBtn.disabled = true;
			setCfgMessage('正在保存仓库设置…', false);
			try {
				const res = await callSaveConfig(repoInput.value.trim(), apiInput.value.trim(), downloadInput.value.trim());
				if (res && res.error) {
					setCfgMessage('保存失败：' + errorText(res.error), true);
					return;
				}
				fillConfig(res);
				paint(await callStatus());
				setCfgMessage('已保存，点击“检查更新”使用新仓库。', false);
			} catch (e) {
				setCfgMessage('保存失败：' + (e.message || e), true);
			} finally {
				saveCfgBtn.disabled = false;
			}
		}

		function updateConfirm() {
			const keep = confirmKeep.checked;
			confirmText.textContent = keep
				? '将下载固件并执行 sysupgrade，刷入后保留当前配置。刷入期间不要断电，也不要关闭页面。'
				: '将下载固件并执行 sysupgrade -n，刷入后不保留当前配置（所有设置恢复默认）。刷入期间不要断电，也不要关闭页面。';
			confirmKeepDesc.textContent = keep
				? '保留当前系统设置与账号密码（推荐）'
				: '清空当前配置，刷入后需重新设置网络和密码';
			confirmBox.classList.toggle('zwu-confirm-reset', !keep);
		}

		function paint(next) {
			st = next || {};
			const busy = busyStates.indexOf(st.state) >= 0;
			const available = st.state === 'available' && !!st.tag;

			checkBtn.disabled = busy;
			upgradeBtn.disabled = !available || busy;
			upgradeBtn.style.display = available ? '' : 'none';
			const releaseUrl = st.url && /^https?:\/\//.test(st.url) ? st.url : '';
			releaseLink.style.display = releaseUrl ? '' : 'none';
			if (releaseUrl) releaseLink.href = releaseUrl;
			else releaseLink.removeAttribute('href');
			confirmBox.style.display = (confirmOpen && available && !busy) ? '' : 'none';
			if (!available || busy) confirmOpen = false;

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

			if (st.state === 'failed') {
				setMessage('更新失败：' + errorText(st.error), true, 'error');
				setTopBadge('error', '更新失败');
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
				setMessage('正在下载固件…', false, 'info');
				setTopBadge('info', '下载中');
			} else if (st.state === 'verifying') {
				setMessage('正在校验固件…', false, 'info');
				setTopBadge('info', '校验中');
			} else if (st.state === 'flashing') {
				setMessage('正在刷入固件，设备即将重启，请勿断电…', false, 'info');
				setTopBadge('info', '刷入中');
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
			confirmOpen = false;
			confirmBox.style.display = 'none';
			checkBtn.disabled = true;
			setMessage('正在检查 GitHub Releases…', false, 'info');
			setTopBadge('info', '检查中');
			try {
				const res = await callCheck();
				if (res && res.error) {
					setMessage('检查失败：' + errorText(res.error), true, 'error');
					setTopBadge('error', '检查失败');
					checkBtn.disabled = false;
					return;
				}
				paint(await callStatus());
			} catch (e) {
				setMessage('检查失败：' + (e.message || e), true, 'error');
				setTopBadge('error', '检查失败');
				checkBtn.disabled = false;
			}
		}

		async function doUpgrade() {
			if (!st.tag) return;
			confirmBtn.disabled = true;
			try {
				const res = await callUpgrade(st.tag, confirmKeep.checked ? '1' : '0');
				if (res && res.error) {
					setMessage('刷入失败：' + errorText(res.error), true, 'error');
					setTopBadge('error', '刷入失败');
					return;
				}
				confirmOpen = false;
				paint(await callStatus());
			} catch (e) {
				setMessage('刷入失败：' + (e.message || e), true, 'error');
				setTopBadge('error', '刷入失败');
			} finally {
				confirmBtn.disabled = false;
			}
		}

		const configCard = card(iconGear, '更新源设置', 'Update Source',
			E('span', {}, [
				'自定义 GitHub 仓库与 API / 下载地址；配置保存在 ',
				E('code', {}, [ '/etc/config/zwrt_update' ]),
				'，保留配置升级不会丢失。'
			]), [
				E('div', { 'class': 'zwu-form-grid' }, [
					field('仓库', '*', repoInput, [ '格式为 ', E('strong', {}, [ 'owner/repo' ]), '，例如 ', E('code', {}, [ 'your-name/ZWRT-Build' ]), '。' ], true),
					field('API 地址', '可选', apiInput, [ '留空恢复默认 GitHub API 地址。' ]),
					field('下载地址', '可选', downloadInput, [ '留空恢复默认 GitHub 下载地址。' ])
				]),
				E('div', { 'class': 'zwu-form-actions' }, [
					saveCfgBtn,
					E('span', { 'class': 'zwu-save-hint' }, [ '保存后点击“检查更新”使用新仓库' ])
				]),
				cfgMsg
			]);

		const statusCard = card(iconDevice, '固件状态', 'Firmware Status', '当前设备、检查结果与可刷入固件信息。', [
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
			E('div', { 'class': 'zwu-actions' }, [ checkBtn, upgradeBtn, releaseLink ]),
			confirmBox
		]);

		const logCard = card(iconLog, '运行日志', 'Execution Log', '最近一次检查或刷入任务的运行输出。', [ logEl ]);

		const tip = E('div', { 'class': 'zwu-tip' }, [
			E('span', { 'class': 'zwu-tip-icon', 'aria-hidden': 'true' }, [ '!' ]),
			E('div', {}, [
				E('strong', {}, [ '提示：' ]),
				'刷入会重启设备；若机型只提供 initramfs.itb，本插件不会自动刷写，请使用 U-Boot/原厂工具。'
			])
		]);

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
			configCard,
			statusCard,
			logCard,
			tip
		]);

		fillConfig(cfg);
		updateConfirm();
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