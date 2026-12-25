#!/bin/sh
# One-click installer/updater for luci-app-zwrt-update (OpenWrt / ZWRT).
# Usage:
#   sh -c "$(curl -fsSL https://raw.githubusercontent.com/cheneylaw/luci-app-zwrt-update/main/install.sh)"
# or:
#   wget -qO- https://raw.githubusercontent.com/cheneylaw/luci-app-zwrt-update/main/install.sh | sh

set -e

REPO="cheneylaw/luci-app-zwrt-update"
TARBALL_URL="${ZWRT_UPDATE_TARBALL_URL:-}"
TMP_DIR="/tmp/luci-app-zwrt-update-install.$$"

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
		curl -fsSL --connect-timeout 8 --max-time 120 "$1" -o "$2"
	elif command -v wget >/dev/null 2>&1; then
		wget -q -T 10 -O "$2" "$1"
	else
		echo "未找到 curl 或 wget，无法下载安装包。" >&2
		return 1
	fi
}

mkdir -p "$TMP_DIR"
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
CONFIG_BACKUP=""
if [ -f /etc/config/zwrt_update ]; then
	CONFIG_BACKUP="$TMP_DIR/zwrt_update.config"
	cp -a /etc/config/zwrt_update "$CONFIG_BACKUP"
fi

echo "正在安装插件文件..."
cp -a "$ROOT_DIR/." /

if [ -n "$CONFIG_BACKUP" ]; then
	cp -a "$CONFIG_BACKUP" /etc/config/zwrt_update
fi

chmod 755 /usr/libexec/rpcd/luci.zwrt_update
chmod 644 \
	/www/luci-static/resources/view/system/zwrt-update.js \
	/usr/share/luci/menu.d/luci-app-zwrt-update.json \
	/usr/share/rpcd/acl.d/luci-app-zwrt-update.json \
	/lib/upgrade/keep.d/luci-app-zwrt-update
[ -f /etc/config/zwrt_update ] && chmod 644 /etc/config/zwrt_update

echo "正在重启 rpcd 并清理 LuCI 缓存..."
/etc/init.d/rpcd restart
rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache
sync

echo "luci-app-zwrt-update 安装完成。请刷新 LuCI，在「系统 → ZWRT 固件更新」打开页面。"