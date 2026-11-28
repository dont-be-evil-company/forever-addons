#!/usr/bin/env bash

VERSION=${VERSION:-"0.0.0"}
PKG_LOCATION=${PKG_LOCATION:-"tmp/forever-addons-bin-${VERSION}-1-x86_64.pkg.tar.zst"}

sudo pacman -U --noconfirm "$PKG_LOCATION" || exit 1;
