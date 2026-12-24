# luci-app-zwrt-update

为 `cheneylaw/ZWRT-Build` 固件提供的 LuCI 在线更新插件：读取 GitHub Releases，按当前机型匹配最新固件，校验 `sha256sums.txt` 和 `sysupgrade -T` 后，调用 `sysupgrade` 保留配置刷入。

## 功能

- 自动识别当前设备型号和固件时间戳
- 按 `机型号-YYMMDD-HHMM` 标签匹配当前机型的 Release
- 只选择 `*-squashfs-sysupgrade.bin`
- 下载前/刷入前校验 SHA-256，并用 `sysupgrade -T` 检查镜像
- 默认保留配置；刷入时设备会重启
- 不自动刷 `initramfs.itb`（仅 U-Boot/原厂工具使用）

## 安装

### 手动安装到已有固件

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

## 可选配置

正常情况下不需要创建配置。需要测试镜像或使用 GitHub 镜像时，可以写入 `/etc/config/zwrt_update`：

```sh
config main 'main'
	option repository 'cheneylaw/ZWRT-Build'
	# option api_base 'https://api.github.com'
	# option download_base 'https://github.com'
```

`api_base` / `download_base` 仅用于测试或反代镜像；默认都是 GitHub 官方地址。

## 说明

- GitHub API 未登录时单个公网 IP 每小时约 60 次请求；手动检查一般够用。
- 更新页只负责“检查 → 下载 → 校验 → 刷入”，不会在后台自动刷机。
- 如果机型只有 `initramfs.itb`（没有 sysupgrade 镜像），页面会提示不支持在线刷入。
