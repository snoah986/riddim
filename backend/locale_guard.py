"""Keep ytmusicapi's translation lookup from failing inside the packaged backend.

``ytmusicapi.YTMusic.__init__`` calls::

    gettext.translation("base", localedir=<ytmusicapi>/locales, languages=[language])

with no fallback. When the bundled backend is built without ytmusicapi's
``locales`` folder, that call raises ``FileNotFoundError: [Errno 2] No
translation file found for domain: 'base'``. Every client construction then
fails, so sign-in fails and every signed-in route returns no data.

The proper fix is to ship the folder with the bundle (PyInstaller:
``--collect-data ytmusicapi``). This guard is the safety net: if the folder is
still missing, the "base" domain gets a NullTranslations, which hands back the
English message ids. That is exactly ytmusicapi's default language ("en"), so
parsing stays correct. The missing folder is logged once, never shown to the
user.
"""
from __future__ import annotations

import gettext
import locale
import logging
import os

_LOG = logging.getLogger("ytm-player.locale")
_INSTALLED = False
_WARNED = False


def _guarded_translation(original):
    def translation(domain, localedir=None, languages=None, class_=None,
                    fallback=False, *args, **kwargs):
        if domain != "base" or fallback:
            return original(domain, localedir, languages, class_, fallback, *args, **kwargs)
        try:
            return original(domain, localedir, languages, class_, False, *args, **kwargs)
        except FileNotFoundError as exc:
            global _WARNED
            if not _WARNED:
                _WARNED = True
                _LOG.warning(
                    "ytmusicapi translation files are missing from this build; using English. "
                    "Bundle them with --collect-data ytmusicapi. Cause: %s (localedir=%s)",
                    exc, localedir,
                )
            return gettext.NullTranslations()
    translation.__wrapped__ = original
    return translation


def install() -> None:
    """Set a default locale and guard the 'base' translation domain. Idempotent."""
    global _INSTALLED
    if _INSTALLED:
        return
    _INSTALLED = True
    # A frozen Windows process can start with no usable locale at all.
    os.environ.setdefault("LANG", "en_GB.UTF-8")
    for name in ("", "en_GB.UTF-8", "en_US.UTF-8", "C.UTF-8"):
        try:
            locale.setlocale(locale.LC_ALL, name)
            break
        except locale.Error:
            continue
    gettext.translation = _guarded_translation(gettext.translation)
