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
- 保留配置升级前会自动确保 `system.@system[0].zte_onu_net_init=1` 已写入，避免新固件首启脚本 `99-zte-onu-network` 把自定义 LAN IP 重置为 `192.168.1.1`；若标记写入失败会中止刷入并报错
- 通过 `/lib/upgrade/keep.d/luci-app-zwrt-update` 把插件自身以及 `/etc/config/network`、`/etc/config/system` 纳入 sysupgrade 保留清单；保留配置更新后插件页面、后台、ACL 和网络配置不会丢失
- 浅色/深色模式下均优化了辅助文字与标签的对比度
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

脚本会从本仓库最新 Release 下载安装包，安装/覆盖插件文件并保留已有的 `/etc/config/zwrt_update` 自定义配置，自动重启 rpcd 并清理 LuCI 缓存。安装完成后刷新 LuCI，在「系统 → ZWRT 固件更新」打开页面。

如果当前网络无法直连 GitHub Release 下载地址，脚本会自动回退到仓库内置的同版本安装包（`dist/luci-app-zwrt-update.tar.gz`）。

如需指定镜像地址，可设置环境变量：

```sh
ZWRT_UPDATE_TARBALL_URL='https://example.com/luci-app-zwrt-update.tar.gz' sh install.sh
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

APK 安装/升级会保留已有的 `/etc/config/zwrt_update` 配置，安装后会自动清理 LuCI 缓存并重载 rpcd。安装完成后刷新 LuCI，在「系统 → ZWRT 固件更新」打开页面。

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

## 自定义更新源

可以在「系统 → ZWRT 固件更新 → 更新源设置」里填写自己的 GitHub 仓库（`owner/repo`）以及兼容 GitHub API 的地址；留空则恢复默认值。设置保存在 `/etc/config/zwrt_update`，sysupgrade 保留配置时不会丢失。

也可以直接通过 UCI 修改：

```sh
uci set zwrt_update.main=update
uci set zwrt_update.main.repository='your-name/your-repo'
uci set zwrt_update.main.api_base='https://api.github.com'
uci set zwrt_update.main.download_base='https://github.com'
uci commit zwrt_update
```

对应配置文件内容：

```sh
config update 'main'
	option repository 'your-name/your-repo'
	option api_base 'https://api.github.com'
	option download_base 'https://github.com'
```

`api_base` / `download_base` 仅用于测试或反代镜像；默认都是 GitHub 官方地址。仓库需按本插件的 Release 命名规则发布 `机型号-YYMMDD-HHMM` 标签和对应的 `*-squashfs-sysupgrade.bin`。

## 说明

- GitHub API 未登录时单个公网 IP 每小时约 60 次请求；手动检查一般够用。
- 更新页只负责“检查 → 下载 → 校验 → 刷入”，不会在后台自动刷机。
- 如果机型只有 `initramfs.itb`（没有 sysupgrade 镜像），页面会提示不支持在线刷入。