#!/bin/sh
# One-click installer/updater for luci-app-zwrt-update (OpenWrt / ZWRT).
# Usage:
#   sh -c "$(curl -fsSL https://raw.githubusercontent.com/cheneylaw/luci-app-zwrt-update/main/install.sh)"
# or:
#   wget -qO- https://raw.githubusercontent.com/cheneylaw/luci-app-zwrt-update/main/install.sh | sh

set -e

REPO="cheneylaw/luci-app-zwrt-update"
TARBALL_URL="${ZWRT_UPDATE_TARBALL_URL:-}"
APK_URL="${ZWRT_UPDATE_APK_URL:-}"
TMP_DIR="/tmp/luci-app-zwrt-update-install.$$"
CONFIG_BACKUP=""

cleanup() {
	rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

[ "$(id -u)" = "0" ] || {
	echo "请使用 root 身份运行此脚本。" >&2
	exit 1
}

fetch() {
	if command -v curl >/dev/null 2>&1; then
		curl -fsSL --connect-timeout 8 --max-time 120 --retry 2 "$1" -o "$2"
	elif command -v wget >/dev/null 2>&1; then
		wget -q -T 10 -O "$2" "$1"
	else
		echo "未找到 curl 或 wget，无法下载安装包。" >&2
		return 1
	fi
}

backup_config() {
	CONFIG_BACKUP=""
	if [ -f /etc/config/zwrt_update ]; then
		CONFIG_BACKUP="$TMP_DIR/zwrt_update.config"
		cp -a /etc/config/zwrt_update "$CONFIG_BACKUP"
	fi
}

restore_config() {
	if [ -n "$CONFIG_BACKUP" ] && [ -f "$CONFIG_BACKUP" ]; then
		cp -a "$CONFIG_BACKUP" /etc/config/zwrt_update
	fi
	[ -f /etc/config/zwrt_update ] && chmod 644 /etc/config/zwrt_update
	rm -f /etc/config/zwrt_update.apk-new
}

refresh_luci() {
	echo "正在重启 rpcd 并清理 LuCI 缓存..."
	/etc/init.d/rpcd restart
	rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
	sync
}

mkdir -p "$TMP_DIR"

# 支持 apk 的固件优先安装正式 APK，保证软件包数据库中的版本号同步更新。
if [ -z "$TARBALL_URL" ] && command -v apk >/dev/null 2>&1; then
	[ -n "$APK_URL" ] || APK_URL="https://github.com/$REPO/releases/latest/download/luci-app-zwrt-update.apk"
	APK_FILE="$TMP_DIR/luci-app-zwrt-update.apk"
	echo "正在下载 luci-app-zwrt-update 最新 APK 安装包..."
	echo "尝试 GitHub Release：$APK_URL"
	if fetch "$APK_URL" "$APK_FILE"; then
		backup_config
		echo "正在通过 apk 安装/升级插件..."
		if apk add --allow-untrusted --force-reinstall "$APK_FILE"; then
			restore_config
			refresh_luci
			INSTALLED_PKG="$(apk list -I luci-app-zwrt-update 2>/dev/null | head -n 1 | awk '{print $1}')"
			echo "luci-app-zwrt-update 安装完成${INSTALLED_PKG:+（$INSTALLED_PKG）}。"
			echo "请强制刷新 LuCI 页面（Ctrl+F5 或清除站点缓存）后，再进入「系统 → ZWRT 固件更新」。"
			exit 0
		fi
		restore_config
		rm -f "$APK_FILE"
		echo "APK 安装失败，改用通用 tar.gz 安装包..." >&2
	else
		rm -f "$APK_FILE"
		echo "APK 下载失败，改用通用 tar.gz 安装包..." >&2
	fi
fi

TARBALL="$TMP_DIR/luci-app-zwrt-update.tar.gz"
echo "正在下载 luci-app-zwrt-update 最新安装包..."
download_ok=0
if [ -n "$TARBALL_URL" ]; then
	echo "使用指定地址：$TARBALL_URL"
	if fetch "$TARBALL_URL" "$TARBALL"; then
		download_ok=1
	fi
else
	GITHUB_URL="https://github.com/$REPO/releases/latest/download/luci-app-zwrt-update.tar.gz"
	FALLBACK_URL="https://raw.githubusercontent.com/$REPO/main/dist/luci-app-zwrt-update.tar.gz"
	echo "尝试 GitHub Release：$GITHUB_URL"
	if fetch "$GITHUB_URL" "$TARBALL"; then
		download_ok=1
	else
		rm -f "$TARBALL"
		echo "GitHub Release 直连失败，改用仓库内置安装包：$FALLBACK_URL"
		if fetch "$FALLBACK_URL" "$TARBALL"; then
			download_ok=1
		fi
	fi
fi

if [ "$download_ok" != "1" ]; then
	echo "下载失败。" >&2
	[ -n "$TARBALL_URL" ] || echo "已尝试：$GITHUB_URL 和 $FALLBACK_URL" >&2
	echo "请检查网络，或设置 ZWRT_UPDATE_TARBALL_URL 指定镜像地址后重试。" >&2
	exit 1
fi

tar -xzf "$TARBALL" -C "$TMP_DIR" || {
	echo "安装包解压失败。" >&2
	exit 1
}

ROOT_DIR="$TMP_DIR/root"
if [ ! -d "$ROOT_DIR" ]; then
	ROOT_DIR="$(find "$TMP_DIR" -type d -name root 2>/dev/null | head -n 1)"
fi
if [ -z "$ROOT_DIR" ] || [ ! -f "$ROOT_DIR/usr/libexec/rpcd/luci.zwrt_update" ]; then
	echo "安装包内容不完整：未找到 root/usr/libexec/rpcd/luci.zwrt_update" >&2
	exit 1
fi

# 保留用户已有的自定义更新源配置
backup_config

echo "正在安装插件文件..."
cp -a "$ROOT_DIR/." /

restore_config

chmod 755 /usr/libexec/rpcd/luci.zwrt_update
chmod 644 \
	/www/luci-static/resources/view/system/zwrt-update.js \
	/usr/share/luci/menu.d/luci-app-zwrt-update.json \
	/usr/share/rpcd/acl.d/luci-app-zwrt-update.json \
	/lib/upgrade/keep.d/luci-app-zwrt-update

refresh_luci

echo "luci-app-zwrt-update 安装完成。"
if command -v apk >/dev/null 2>&1; then
	echo "注意：本次通过 tar.gz 覆盖安装，apk 软件包列表中的版本号可能仍显示旧版本；插件实际文件已更新。"
fi
echo "请强制刷新 LuCI 页面（Ctrl+F5 或清除站点缓存）后，再进入「系统 → ZWRT 固件更新」。"
