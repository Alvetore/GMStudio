import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import yt_worker
from yt_worker import (
    extract_cobalt_media_url,
    dynamic_proxies_enabled,
    filter_reachable_proxies,
    get_cobalt_apis,
    get_proxies,
    is_safe_media_url,
)


def test_cobalt_tunnel_url_is_extracted():
    assert extract_cobalt_media_url(
        {"status": "tunnel", "url": "https://example.com/audio.mp3"}
    ) == "https://example.com/audio.mp3"


def test_cobalt_picker_url_is_extracted():
    assert extract_cobalt_media_url(
        {"status": "picker", "picker": [{"url": "https://example.com/audio.m4a"}]}
    ) == "https://example.com/audio.m4a"


def test_cobalt_error_is_raised():
    try:
        extract_cobalt_media_url(
            {"status": "error", "error": {"code": "error.api.youtube.login"}}
        )
    except RuntimeError as exc:
        assert "youtube.login" in str(exc)
    else:
        raise AssertionError("expected RuntimeError")


def test_request_cobalt_reads_http_400_json_error(monkeypatch):
    import io
    import urllib.error

    body = io.BytesIO(b'{"status":"error","error":{"code":"error.api.youtube.login"}}')
    err = urllib.error.HTTPError(
        "https://cobalt.example/", 400, "Bad Request", {}, body
    )

    def raise_http_error(*args, **kwargs):
        raise err

    monkeypatch.setattr(yt_worker.urllib.request, "urlopen", raise_http_error)
    payload = yt_worker.request_cobalt("https://cobalt.example", "https://youtube.com/watch?v=123")
    assert payload["error"]["code"] == "error.api.youtube.login"


def test_unsafe_media_urls_are_rejected():
    assert not is_safe_media_url("file:///C:/Windows/win.ini")
    assert not is_safe_media_url("http://127.0.0.1:8000/api/audio/x.mp3")
    assert is_safe_media_url("https://example.com/audio.mp3")


def test_cobalt_can_be_disabled(monkeypatch):
    monkeypatch.setenv("RPG_COBALT_APIS", "0")
    assert get_cobalt_apis() == []


def test_proxies_can_be_overridden(monkeypatch):
    monkeypatch.setenv("RPG_YTDL_PROXIES", "http://proxy.example:8080")
    assert get_proxies() == ["http://proxy.example:8080"]


def test_proxies_can_be_disabled(monkeypatch):
    monkeypatch.setenv("RPG_YTDL_PROXIES", "0")
    assert get_proxies() == []


def test_dynamic_proxy_discovery_can_be_disabled(monkeypatch):
    monkeypatch.setenv("RPG_YTDL_DYNAMIC_PROXIES", "0")
    assert dynamic_proxies_enabled() is False
    monkeypatch.setenv("RPG_YTDL_DYNAMIC_PROXIES", "1")
    assert dynamic_proxies_enabled() is True


def test_filter_reachable_proxies_keeps_only_alive_in_order(monkeypatch):
    alive = {"10.0.0.1:8080": True, "10.0.0.2:3128": False, "10.0.0.3:80": True}
    monkeypatch.setattr(
        yt_worker, "_proxy_reachable", lambda proxy, timeout=6.0: alive[proxy]
    )
    assert filter_reachable_proxies(list(alive)) == ["10.0.0.1:8080", "10.0.0.3:80"]


def test_filter_reachable_proxies_empty_list():
    assert filter_reachable_proxies([]) == []


def test_proxy_reachable_probes_youtube(monkeypatch):
    class FakeResponse:
        status = 204

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    seen = {}

    class FakeOpener:
        def open(self, url, timeout=None):
            seen["url"] = url
            seen["timeout"] = timeout
            return FakeResponse()

    monkeypatch.setattr(
        yt_worker.urllib.request, "build_opener", lambda handler: FakeOpener()
    )
    assert yt_worker._proxy_reachable("203.0.113.5:8080") is True
    assert seen["url"] == "https://www.youtube.com/generate_204"


def test_dead_proxy_reports_unreachable(monkeypatch):
    class FakeOpener:
        def open(self, url, timeout=None):
            raise OSError("connection refused")

    monkeypatch.setattr(
        yt_worker.urllib.request, "build_opener", lambda handler: FakeOpener()
    )
    assert yt_worker._proxy_reachable("203.0.113.9:8080") is False


def test_socks_proxies_are_not_probed(monkeypatch):
    def unexpected(*args, **kwargs):
        raise AssertionError("SOCKS proxies must not be probed via urllib")

    monkeypatch.setattr(yt_worker.urllib.request, "build_opener", unexpected)
    assert yt_worker._proxy_reachable("socks5://203.0.113.10:1080") is True
