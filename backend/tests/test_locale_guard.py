"""The packaged backend must never fail with 'No translation file found for domain: base'."""
from __future__ import annotations

import gettext
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import locale_guard  # noqa: E402


def test_missing_base_translations_fall_back_to_english(tmp_path):
    locale_guard.install()
    missing = tmp_path / "no-locales-here"
    lang = gettext.translation("base", localedir=missing, languages=["en"])
    assert isinstance(lang, gettext.NullTranslations)
    assert lang.gettext("album") == "album"


def test_other_domains_still_raise(tmp_path):
    locale_guard.install()
    try:
        gettext.translation("something-else", localedir=tmp_path, languages=["en"])
    except FileNotFoundError:
        return
    raise AssertionError("only the ytmusicapi 'base' domain should be guarded")


def test_sign_in_error_text_is_plain():
    import chrome_login
    for message in (chrome_login.REJECTED_MESSAGE, chrome_login.STOPPED_MESSAGE):
        assert "Errno" not in message and "(" not in message
