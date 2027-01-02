# luci-app-zwrt-update

为 `cheneylaw/ZWRT-Build` 固件提供的 LuCI 在线更新插件：读取 GitHub Releases，按当前机型匹配最新固件，校验 `sha256sums.txt` 和 `sysupgrade -T` 后，调用 `sysupgrade` 刷入（默认保留配置，可在更新前取消勾选“保留配置更新”）。

## 功能

- 自动识别当前设备型号和固件时间戳
- 按 `机型号-YYMMDD-HHMM` 标签匹配当前机型的 Release
- 只选择 `*-squashfs-sysupgrade.bin`
- 下载完成后、刷入前校验 SHA-256，并用 `sysupgrade -T` 检查镜像
- 默认保留配置；刷入前可取消勾选“保留配置更新”，此时以 `sysupgrade -n` 清空配置刷入；刷入时设备会重启
- 兼容新版 OpenWrt / ZWRT 的 `sysupgrade` 交接机制：`procd` 被 `/sbin/upgraded` 替换后即使命令返回非零，也不会误判失败或删除待刷写镜像
- 升级日志持久化到 `/etc/zwrt-update/update.log`，重启后仍可查看；最近一次升级日志会备份到 `/etc/zwrt-update/last-upgrade.log`，系统日志同步保存到 `/etc/zwrt-update/update-syslog.log`
- 下载进度卡片：后台下载时显示百分比、已下载 / 总大小、下载速度、预计剩余时间，以及“下载固件 → 校验镜像 → 刷入并重启”阶段条；离开页面后返回会自动恢复最新进度，顶部状态徽章同步显示进度
- 下载容错与自动回退：默认开启自动重试与加速镜像回退；GitHub 直连失败后按配置次数重试（默认额外重试 3 次，等待 2 / 5 / 10 秒；连接超时默认 15 秒），仍失败时按顺序尝试已启用的 GitHub 加速镜像（默认启用 `ghproxy.net` 和 `gh-proxy.com`）
- 校验值来源优先使用 GitHub 官方：优先读取 `api.github.com` Release asset 的 `sha256` digest，取不到时再直连下载 `sha256sums.txt`；加速镜像默认只用于传输固件，下载完成后仍强制校验 SHA-256，校验不一致不会刷写
- 全部下载通道都失败时，进度卡会列出每个通道的结果，并提供“重试下载”和“手动上传固件”入口
- 保留配置升级前会自动确保 `system.@system[0].zte_onu_net_init=1` 已写入，避免新固件首启脚本 `99-zte-onu-network` 把自定义 LAN IP 重置为 `192.168.1.1`；若标记写入失败会中止刷入并报错
- 页面分为「固件更新 / 下载与校验 / 更新源 / 运行日志」四个标签页，固件状态与进度、下载容错配置、更新源配置和日志分区展示；标签圆点提示新固件、任务进行中、失败以及未保存的设置修改
- 防误点刷入流程：点击“下载并刷入”后主操作按钮保留原位并统一置灰禁用，确认框展开在按钮下方并标明即将刷入的 Release 标签与当前固件；默认聚焦“取消”，支持 Esc 取消，每次打开确认框都会重置为保留配置；检查更新、下载或刷入期间按钮保持置灰不可重复点击，取消或任务结束后恢复原样
- 通过 `/lib/upgrade/keep.d/luci-app-zwrt-update` 把插件自身以及 `/etc/config/network`、`/etc/config/system`、`/etc/config/github` 纳入 sysupgrade 保留清单；保留配置更新后插件页面、后台、ACL、网络配置和已保存的 GitHub Token 不会丢失
- 浅色/深色模式下均优化了辅助文字与标签的对比度
- 可选 GitHub Token：在更新页填写只读 Token 后保存到共享配置 `/etc/config/github`（`github.main.token`），请求 `api.github.com` 时自动附加认证头，避免共享代理出口触发匿名 API 限额；Token 只发送给 `api.github.com`，不会发送给镜像站或普通固件下载地址；留空时保持匿名访问
- Lusion 主题在线更新会读取同一个 `/etc/config/github` 配置，配置一次即可同时提升固件更新和主题更新检查的 GitHub API 额度；未配置 Token 时两个插件都继续匿名工作
- 支持在 LuCI 页面自定义 GitHub 仓库（`owner/repo`）以及 API/下载地址，默认使用 `cheneylaw/ZWRT-Build`
- 不自动刷 `initramfs.itb`（仅 U-Boot/原厂工具使用）

## 一键安装 / 更新

在已刷入 ZWRT 固件的光猫上通过 SSH 执行（需要能访问 GitHub）：

```sh
sh -c "$(curl -fsSL https://raw.githubusercontent.com/cheneylaw/luci-app-zwrt-update/main/install.sh)"
```

如果系统只有 `wget`，也可以用：

```sh
wget -qO- https://raw.githubusercontent.com/cheneylaw/luci-app-zwrt-update/main/install.sh | sh
```

脚本在支持 `apk` 的固件（如 ZWRT 25.12）上会优先下载并安装正式 APK，安装/升级后软件包列表中的版本号与实际文件保持一致，并保留已有的 `/etc/config/zwrt_update` 自定义配置；如果 APK 下载或安装失败，或者设备没有 `apk`，则回退到通用 `tar.gz` 安装包覆盖插件文件。安装完成后会重启 rpcd 并清理服务端 LuCI 缓存，请强制刷新浏览器页面（`Ctrl+F5` 或清除站点缓存），再进入「系统 → ZWRT 固件更新」打开页面。

如果当前网络无法直连 GitHub Release 下载地址，脚本会自动回退到仓库内置的同版本安装包（`dist/luci-app-zwrt-update.tar.gz`）。通过 `tar.gz` 回退安装时，插件文件会更新，但软件包数据库中的版本号可能仍显示为旧版本。

如需指定镜像地址，可设置环境变量：

```sh
ZWRT_UPDATE_TARBALL_URL='https://example.com/luci-app-zwrt-update.tar.gz' sh install.sh
```

也可以单独指定 APK 镜像地址（仅 `apk` 系统生效）：

```sh
ZWRT_UPDATE_APK_URL='https://example.com/luci-app-zwrt-update.apk' sh install.sh
```

## APK 安装 / 更新

Release 页面同时提供 OpenWrt 25.12（apk）包，GitHub Actions 会在发布 Release 时自动构建并上传：

- `luci-app-zwrt-update-<version>-r1.apk`：版本化安装包
- `luci-app-zwrt-update.apk`：稳定文件名安装包

适用于使用 `apk` 包管理器的 ZWRT / ImmortalWrt 25.12 固件（包本身为全架构 LuCI 包）。在光猫上执行：

```sh
wget -O /tmp/luci-app-zwrt-update.apk \
  https://github.com/cheneylaw/luci-app-zwrt-update/releases/latest/download/luci-app-zwrt-update.apk
apk add --allow-untrusted /tmp/luci-app-zwrt-update.apk
```

APK 安装/升级会保留已有的 `/etc/config/zwrt_update` 配置，也不会改动共享的 `/etc/config/github`，安装后会自动清理 LuCI 缓存并重载 rpcd。安装完成后请强制刷新浏览器页面（`Ctrl+F5` 或清除站点缓存），再进入「系统 → ZWRT 固件更新」打开页面。

## 安装

### 从源码手动安装到已有固件

把 `root/` 下的文件复制到光猫根目录，然后重启 rpcd：

```sh
# 在电脑上上传到光猫 /tmp/luci-app-zwrt-update 后，在光猫上执行：
cp -a /tmp/luci-app-zwrt-update/root/. /
chmod 755 /usr/libexec/rpcd/luci.zwrt_update
/etc/init.d/rpcd restart
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
```

然后刷新 LuCI，在「系统 → ZWRT 固件更新」打开页面。

### 后续作为 OpenWrt 软件包编译

本仓库根目录的 `Makefile` 可以作为一个标准 OpenWrt package 使用。以后把这个仓库加入 `feeds.extra.conf` 或 `package/` 后，在 `plugins.conf` 中加入 `luci-app-zwrt-update` 即可编译进固件。

## 自定义更新源与容错策略

可以在「系统 → ZWRT 固件更新 → 更新源」标签里填写自己的 GitHub 仓库（`owner/repo`）以及兼容 GitHub API 的地址；在「下载与校验」标签里配置自动重试开关、直连重试次数（1–5 次，默认 3 次）、连接超时（8 / 15 / 30 秒，默认 15 秒）、加速镜像列表（可拖动排序、增删、单独启停）和校验文件来源（默认 GitHub 官方）。设置保存在 `/etc/config/zwrt_update`，sysupgrade 保留配置时不会丢失。

也可以直接通过 UCI 修改：

```sh
uci set zwrt_update.main=update
uci set zwrt_update.main.repository='your-name/your-repo'
uci set zwrt_update.main.api_base='https://api.github.com'
uci set zwrt_update.main.download_base='https://github.com'
uci set zwrt_update.main.auto_retry='1'
uci set zwrt_update.main.retry_count='3'
uci set zwrt_update.main.connect_timeout='15'
uci set zwrt_update.main.checksum_mode='official'
uci set zwrt_update.main.mirrors_custom='1'
uci -q delete zwrt_update.main.mirror
uci add_list zwrt_update.main.mirror='1|https://ghproxy.net/https://github.com'
uci add_list zwrt_update.main.mirror='1|https://gh-proxy.com/https://github.com'
uci commit zwrt_update
```

对应配置文件内容：

```sh
config update 'main'
	option repository 'your-name/your-repo'
	option api_base 'https://api.github.com'
	option download_base 'https://github.com'
	option auto_retry '1'
	option retry_count '3'
	option connect_timeout '15'
	option checksum_mode 'official'
	option mirrors_custom '1'
	list mirror '1|https://ghproxy.net/https://github.com'
	list mirror '1|https://gh-proxy.com/https://github.com'
```

- `mirror` 列表每项格式为 `启用状态|镜像地址`，`1` 表示启用、`0` 表示停用；回退时只尝试启用的镜像，并按列表顺序依次尝试。
- `checksum_mode` 为 `official` 时校验值优先来自 GitHub API 的 Release digest，其次直连下载 `sha256sums.txt`；设为 `follow` 时校验文件和固件使用同一组下载通道。
- `auto_retry=0` 时仅尝试 GitHub 直连一次，不重试也不回退镜像。
- `api_base` / `download_base` 默认都是 GitHub 官方地址；`download_base` 可指向自定义反代，仓库需按本插件的 Release 命名规则发布 `机型号-YYMMDD-HHMM` 标签和对应的 `*-squashfs-sysupgrade.bin`。

## GitHub Token（可选）

如果路由器通过共享代理出口访问 GitHub，匿名 API 很容易遇到 `403 rate limit exceeded`。可以在「系统 → ZWRT 固件更新 → 更新源」标签的 **GitHub Token** 输入框填写一个只读 Token（密码输入框，保存后不会回显），点击“保存仓库设置”即可。也可以直接通过 UCI 配置：

```sh
uci set github.main=github
uci set github.main.token='github_pat_xxx'
uci commit github
chmod 600 /etc/config/github
```

- 配置文件 `/etc/config/github` 由固件更新插件和 Lusion 主题在线更新共用，读取方式为 `uci -q get github.main.token`。
- 页面只显示“已配置 / 未配置”，不会把已保存的 Token 返回给浏览器；留空保存会保留原 Token，点击“清除 Token”即可删除。
- Token 只在请求 `https://api.github.com` 时通过 `Authorization: Bearer ...` 发送，不会发送给加速镜像、下载地址或普通代理流量。
- 未配置 Token 时保持匿名访问，不影响其他用户使用；匿名访问每个出口 IP 每小时约 60 次，配置 Token 后额度提升到每小时 5000 次（按 Token 计算）。
- `/etc/config/github` 已加入 sysupgrade 保留清单，系统默认的 `/etc/config/` 备份也会包含它；如果介意 Token 明文进入备份压缩包，请使用只读、可随时撤销的 Fine-grained Token。

## 说明

- GitHub API 未登录时单个公网 IP 每小时约 60 次请求；配置只读 Token 后为每小时 5000 次，适合共享代理或多设备共用出口的环境。
- 更新页只负责“检查 → 下载 → 校验 → 刷入”，不会在后台自动刷机。
- 如果机型只有 `initramfs.itb`（没有 sysupgrade 镜像），页面会提示不支持在线刷入。