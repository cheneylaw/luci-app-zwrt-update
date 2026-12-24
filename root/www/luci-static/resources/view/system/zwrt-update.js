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
	params: [ 'tag' ],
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
	state: '无法创建更新临时目录。'
};

const busyStates = [ 'checking', 'downloading', 'verifying', 'flashing' ];

function errorText(code) {
	if (!code) return '';
	return errors[code] || String(code);
}

function formatSize(bytes) {
	const n = Number(bytes);
	if (!n || n <= 0) return '';
	return (n / 1048576).toFixed(1) + ' MB';
}

return view.extend({
	load: function() {
		return callStatus();
	},

	render: function(data) {
		let st = data || {};
		let confirmOpen = false;

		const msg = E('p', { 'class': 'cbi-section-descr', 'role': 'status', 'aria-live': 'polite' });
		const currentEl = E('span', {}, '-');
		const latestEl = E('span', {}, '-');
		const deviceEl = E('span', {}, '-');
		const assetEl = E('span', {}, '-');
		const repoEl = E('span', {}, '-');
		const checkedEl = E('span', {}, '-');

		const checkBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'type': 'button',
			'click': function() { doCheck(); }
		}, [ '检查更新' ]);

		const upgradeBtn = E('button', {
			'class': 'cbi-button cbi-button-negative',
			'type': 'button',
			'click': function() { confirmOpen = true; paint(st); }
		}, [ '下载并刷入' ]);

		const releaseLink = E('a', {
			'class': 'cbi-button cbi-button-link',
			'target': '_blank',
			'rel': 'noopener noreferrer'
		}, [ '查看 Release' ]);

		const confirmText = E('p', {}, [ '将下载固件并执行 sysupgrade，默认保留当前配置。刷入期间不要断电，也不要关闭页面。' ]);
		const confirmBtn = E('button', {
			'class': 'cbi-button cbi-button-negative',
			'type': 'button',
			'click': function() { doUpgrade(); }
		}, [ '确认下载并刷入' ]);
		const cancelBtn = E('button', {
			'class': 'cbi-button cbi-button-reset',
			'type': 'button',
			'click': function() { confirmOpen = false; paint(st); }
		}, [ '取消' ]);
		const confirmBox = E('div', {
			'class': 'alert-message warning',
			'style': 'display:none;margin-top:12px;'
		}, [
			confirmText,
			E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left;' }, [ confirmBtn, ' ', cancelBtn ])
		]);

		const logEl = E('pre', {
			'style': 'max-height:260px;overflow:auto;white-space:pre-wrap;word-break:break-all;margin:0;'
		}, '');
		const logDetails = E('details', { 'style': 'display:none;margin-top:12px;' }, [
			E('summary', {}, [ '运行日志' ]),
			E('div', { 'style': 'margin-top:8px;' }, [ logEl ])
		]);

		function row(label, value) {
			return E('div', { 'class': 'cbi-value' }, [
				E('label', { 'class': 'cbi-value-title' }, [ label ]),
				E('div', { 'class': 'cbi-value-field' }, [ value ])
			]);
		}

		function setMessage(text, isError) {
			msg.textContent = text;
			msg.style.color = isError ? '#d9534f' : '';
			msg.style.fontWeight = isError ? '600' : '';
		}

		function paint(next) {
			st = next || {};
			const busy = busyStates.indexOf(st.state) >= 0;
			const available = st.state === 'available' && !!st.tag;

			checkBtn.disabled = busy;
			upgradeBtn.disabled = !available || busy;
			upgradeBtn.style.display = available ? '' : 'none';
			releaseLink.style.display = st.url ? '' : 'none';
			if (st.url) releaseLink.href = st.url;
			confirmBox.style.display = (confirmOpen && available && !busy) ? '' : 'none';
			if (!available || busy) confirmOpen = false;

			deviceEl.textContent = (st.model || '-') + (st.device ? ' (' + st.device + ')' : '');
			currentEl.textContent = st.current_desc || st.current || '-';
			latestEl.textContent = st.tag || st.latest || '-';
			assetEl.textContent = st.asset ? st.asset + (st.size ? ' · ' + formatSize(st.size) : '') : '-';
			repoEl.textContent = st.repository || '-';
			checkedEl.textContent = st.checked_at || '-';

			if (st.state === 'failed') {
				setMessage('更新失败：' + errorText(st.error), true);
			} else if (st.state === 'available') {
				setMessage('发现新固件：' + (st.tag || st.latest), false);
			} else if (st.state === 'up_to_date') {
				setMessage('当前已是最新固件、', false);
			} else if (st.state === 'unsupported') {
				setMessage('该机型没有可在线刷入的 sysupgrade 固件。', true);
			} else if (st.state === 'checking') {
				setMessage('正在检查 GitHub Releases…', false);
			} else if (st.state === 'downloading') {
				setMessage('正在下载固件…', false);
			} else if (st.state === 'verifying') {
				setMessage('正在校验固件…', false);
			} else if (st.state === 'flashing') {
				setMessage('正在刷入固件，设备即将重启，请勿断电…', false);
			} else if (st.state === 'success') {
				setMessage('固件刷入完成，设备正在重启…', false);
			} else {
				setMessage('尚未检查更新、', false);
			}

			logEl.textContent = st.log_tail || '';
			logDetails.style.display = st.log_tail ? '' : 'none';
			if (st.state === 'failed') logDetails.open = true;
		}

		async function doCheck() {
			confirmOpen = false;
			confirmBox.style.display = 'none';
			checkBtn.disabled = true;
			setMessage('正在检查 GitHub Releases…', false);
			try {
				const res = await callCheck();
				if (res && res.error) {
					setMessage('检查失败：' + errorText(res.error), true);
					checkBtn.disabled = false;
					return;
				}
				paint(await callStatus());
			} catch (e) {
				setMessage('检查失败：' + (e.message || e), true);
				checkBtn.disabled = false;
			}
		}

		async function doUpgrade() {
			if (!st.tag) return;
			confirmBtn.disabled = true;
			try {
				const res = await callUpgrade(st.tag);
				if (res && res.error) {
					setMessage('刷入失败：' + errorText(res.error), true);
					return;
				}
				confirmOpen = false;
				paint(await callStatus());
			} catch (e) {
				setMessage('刷入失败：' + (e.message || e), true);
			} finally {
				confirmBtn.disabled = false;
			}
		}

		const root = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, [ 'ZWRT 固件更新' ]),
			E('div', { 'class': 'cbi-map-descr' }, [
				'从 GitHub Releases 检查当前机型的 ZWRT 固件。只下载并刷入同名机型的 squashfs-sysupgrade.bin，刷入前校验 SHA-256 和系统镜像兼容性，默认保留当前配置、'
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'cbi-section-node' }, [
					row('状态', msg),
					row('当前设备', deviceEl),
					row('当前固件', currentEl),
					row('最新 Release', latestEl),
					row('固件文件', assetEl),
					row('仓库', repoEl),
					row('检查时间', checkedEl),
					E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left;padding-top:8px;' }, [
						checkBtn,
						' ',
						upgradeBtn,
						' ',
						releaseLink�				]),
					confirmBox,
					logDetails
				])
			]),
			E('div', { 'class': 'cbi-section' }, [
				E('p', { 'class': 'cbi-section-descr' }, [
					'提示：刷入会重启设备；若机型只提供 initramfs.itb，本插件不会自动刷写，请使用 U-Boot/原厂工具。'
				])
			])
		]);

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
