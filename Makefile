include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-zwrt-update
PKG_VERSION:=0.2.1
PKG_RELEASE:=1
PKG_LICENSE:=MIT
PKG_MAINTAINER:=cheneylaw

include $(INCLUDE_DIR)/package.mk

define Package/luci-app-zwrt-update
	SECTION:=luci
	CATEGORY:=LuCI
	SUBMENU:=3. Applications
	TITLE:=ZWRT firmware update checker for GitHub Releases
	DEPENDS:=+luci-base +curl +ca-bundle +flock
endef

define Package/luci-app-zwrt-update/description
  LuCI page that checks the ZWRT-Build GitHub Releases for the current
  device, verifies the matching sysupgrade image, and flashes it with
  an option to keep or reset configuration.
endef

define Package/luci-app-zwrt-update/conffiles
/etc/config/zwrt_update
endef

define Package/luci-app-zwrt-update/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	rm -f /tmp/luci-indexcache.*
	rm -rf /tmp/luci-modulecache
	/etc/init.d/rpcd reload 2>/dev/null
	exit 0
}
endef

define Build/Compile
endef

define Package/luci-app-zwrt-update/install
	$(INSTALL_DIR) $(1)/etc/config
	$(INSTALL_CONF) ./root/etc/config/zwrt_update $(1)/etc/config/zwrt_update
	$(INSTALL_DIR) $(1)/usr/libexec/rpcd
	$(INSTALL_BIN) ./root/usr/libexec/rpcd/luci.zwrt_update $(1)/usr/libexec/rpcd/luci.zwrt_update
	$(INSTALL_DIR) $(1)/usr/share/luci/menu.d
	$(INSTALL_DATA) ./root/usr/share/luci/menu.d/luci-app-zwrt-update.json $(1)/usr/share/luci/menu.d/luci-app-zwrt-update.json
	$(INSTALL_DIR) $(1)/usr/share/rpcd/acl.d
	$(INSTALL_DATA) ./root/usr/share/rpcd/acl.d/luci-app-zwrt-update.json $(1)/usr/share/rpcd/acl.d/luci-app-zwrt-update.json
	$(INSTALL_DIR) $(1)/www/luci-static/resources/view/system
	$(INSTALL_DATA) ./root/www/luci-static/resources/view/system/zwrt-update.js $(1)/www/luci-static/resources/view/system/zwrt-update.js
	$(INSTALL_DIR) $(1)/lib/upgrade/keep.d
	$(INSTALL_DATA) ./root/lib/upgrade/keep.d/luci-app-zwrt-update $(1)/lib/upgrade/keep.d/luci-app-zwrt-update
endef

$(eval $(call BuildPackage,luci-app-zwrt-update))
